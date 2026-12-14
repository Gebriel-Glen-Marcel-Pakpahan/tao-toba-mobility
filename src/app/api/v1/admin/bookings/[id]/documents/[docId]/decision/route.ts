import { NextRequest } from "next/server";
import { z } from "zod";
import { withTransaction } from "@/lib/db";
import { env } from "@/lib/env";
import { ApiError } from "@/lib/errors";
import { requireStaff } from "@/lib/auth";
import { generateVoucherToken } from "@/lib/crypto";
import { writeAuditLog } from "@/lib/audit";
import { getPaymentGateway } from "@/lib/gateway";
import { enqueueNotification } from "@/lib/notifications";
import { loadSystemPolicy } from "@/lib/policy";
import { REJECT_REASON_CODES } from "@/lib/reject-reasons";
import { addDaysYmd, computeMaintenanceDays } from "@/domain/maintenance-buffer";
import { getClientIp, okJson, withApiHandler } from "@/lib/http";

const decisionSchema = z
  .discriminatedUnion("decision", [
    z.object({ decision: z.literal("APPROVE") }),
    z.object({
      decision: z.literal("REJECT"),
      reason_code: z.enum(REJECT_REASON_CODES),
      note: z.string().trim().max(300).optional(),
    }),
  ])
  .refine(
    (v) => v.decision !== "REJECT" || v.reason_code !== "OTHER" || (v.note && v.note.length >= 5),
    { message: "Alasan OTHER wajib disertai catatan minimal 5 karakter.", path: ["note"] }
  );

export const POST = withApiHandler(
  async (
    req: NextRequest,
    ctx: { params: Promise<{ id: string; docId: string }> },
    requestId
  ) => {
    const staff = await requireStaff(req, ["ADMIN_OPS"], requestId);
    const { id: bookingId, docId } = await ctx.params;
    const body = decisionSchema.parse(await req.json());
    const policy = await loadSystemPolicy();
    const gw = getPaymentGateway();

    const result = await withTransaction(async (client) => {
      const bRes = await client.query<{
        id: string;
        code: string;
        status: string;
        scheme: "LEPAS_KUNCI" | "DENGAN_SOPIR";
        vehicle_id: string;
        vehicle_type: "MOTOR" | "MPV";
        rental_days: number;
        end_date: string;
        total_idr: string;
        deposit_idr: string;
        version: number;
        email: string;
        full_name: string;
        phone: string;
      }>(
        `SELECT b.id, b.code, b.status, b.scheme, b.vehicle_id, v.type AS vehicle_type,
                b.rental_days, b.end_date::text, b.total_idr, b.deposit_idr, b.version,
                c.email, c.full_name, c.phone
           FROM bookings b
           JOIN customers c ON c.id = b.customer_id
           JOIN vehicles v ON v.id = b.vehicle_id
          WHERE b.id = $1::uuid
          FOR UPDATE OF b`,
        [bookingId]
      );
      const booking = bRes.rows[0];
      if (!booking) {
        throw new ApiError({ status: 404, code: "NOT_FOUND", message: "Pesanan tidak ditemukan." });
      }
      if (booking.status !== "MENUNGGU_VERIFIKASI") {
        throw new ApiError({
          status: 409,
          code: "INVALID_STATE",
          message: `Dokumen hanya dapat diputus pada status MENUNGGU_VERIFIKASI.`,
        });
      }

      const dRes = await client.query<{
        id: string;
        doc_type: string;
        attempt_no: number;
        status: string;
      }>(
        `SELECT id, doc_type, attempt_no, status
           FROM identity_documents
          WHERE id = $1::uuid AND booking_id = $2
          FOR UPDATE`,
        [docId, booking.id]
      );
      const doc = dRes.rows[0];
      if (!doc) {
        throw new ApiError({ status: 404, code: "NOT_FOUND", message: "Dokumen tidak ditemukan." });
      }

      if (body.decision === "REJECT") {
        await client.query(
          `UPDATE identity_documents
              SET status = 'REJECTED', reject_reason_code = $2, reject_note = $3,
                  reviewed_by = $4, reviewed_at = now()
            WHERE id = $1`,
          [doc.id, body.reason_code, body.note ?? null, staff.id]
        );

        const attemptsLeft = Math.max(0, 3 - doc.attempt_no);
        // AC-2.2.c: 3rd rejection cancels booking & releases HOLD
        const nextStatus = attemptsLeft === 0 ? "DIBATALKAN" : "DOKUMEN_DITOLAK";

        await client.query(
          `UPDATE bookings
              SET status = $2, status_reason = $3,
                  cancelled_at = CASE WHEN $2 = 'DIBATALKAN' THEN now() ELSE cancelled_at END,
                  version = version + 1, updated_at = now()
            WHERE id = $1`,
          [booking.id, nextStatus, body.reason_code]
        );

        if (nextStatus === "DIBATALKAN") {
          await client.query(
            `UPDATE availability_blocks SET released_at = now()
              WHERE booking_id = $1 AND released_at IS NULL`,
            [booking.id]
          );
        }

        await enqueueNotification(client, {
          bookingId: booking.id,
          channel: "EMAIL",
          template: "doc_rejected",
          recipient: booking.email,
          payload: {
            bookingId: booking.id,
            bookingCode: booking.code,
            customerName: booking.full_name,
            reasonCode: body.reason_code,
            note: body.note ?? "",
          },
        });

        await writeAuditLog(
          {
            actorType: "STAFF",
            actorId: staff.id,
            action: "IDENTITY_DOC_REJECTED",
            entityType: "identity_document",
            entityId: doc.id,
            beforeState: { status: doc.status, booking_status: booking.status },
            afterState: {
              status: "REJECTED",
              booking_status: nextStatus,
              reason_code: body.reason_code,
              attempts_left: attemptsLeft,
            },
            ip: getClientIp(req),
            requestId,
          },
          client
        );

        return {
          booking_status: nextStatus,
          document_status: "REJECTED",
          attempts_left: attemptsLeft,
        };
      }

      // APPROVE
      await client.query(
        `UPDATE identity_documents
            SET status = 'APPROVED', reviewed_by = $2, reviewed_at = now()
          WHERE id = $1`,
        [doc.id, staff.id]
      );

      // Check if all required documents (including BUKTI_TRANSFER when uploaded) are approved
      const allDocsRes = await client.query<{ doc_type: string; status: string }>(
        `SELECT doc_type, status FROM identity_documents
          WHERE booking_id = $1`,
        [booking.id]
      );
      const hasUploadedProof = allDocsRes.rows.some(
        (r) => r.doc_type === "BUKTI_TRANSFER" && r.status !== "PURGED"
      );
      const approvedSet = new Set(
        allDocsRes.rows.filter((r) => r.status === "APPROVED").map((r) => r.doc_type)
      );
      const allReady =
        approvedSet.has("KTP") &&
        (booking.scheme === "DENGAN_SOPIR" || approvedSet.has("SIM")) &&
        (!hasUploadedProof || approvedSet.has("BUKTI_TRANSFER"));

      if (!allReady) {
        await writeAuditLog(
          {
            actorType: "STAFF",
            actorId: staff.id,
            action: "IDENTITY_DOC_APPROVED_PARTIAL",
            entityType: "identity_document",
            entityId: doc.id,
            afterState: { doc_type: doc.doc_type },
            ip: getClientIp(req),
            requestId,
          },
          client
        );
        return {
          booking_status: "MENUNGGU_VERIFIKASI",
          document_status: "APPROVED",
          payment_url: null,
          voucher_url: null,
        };
      }

      const rentalIdr = Number(booking.total_idr);
      const depositIdr = Number(booking.deposit_idr);
      const amountIdr = rentalIdr + depositIdr;

      // Pay-first QRIS flow: when BUKTI_TRANSFER is verified & approved -> confirm immediately & issue E-Voucher
      if (approvedSet.has("BUKTI_TRANSFER")) {
        const externalId = `${booking.code}-QRIS1`;
        const voucherToken = generateVoucherToken();
        const voucherExpiresAt = new Date(Date.parse(`${booking.end_date}T23:59:59+07:00`) + 7 * 86_400_000);
        const voucherUrl = `${env.appBaseUrl()}/voucher/${voucherToken}`;

        await client.query(
          `INSERT INTO payments (
             booking_id, purpose, rental_idr, deposit_idr, amount_idr,
             gateway_invoice_id, external_id, method, status, paid_at, expires_at
           ) VALUES ($1, 'BOOKING', $2, $3, $4, $5, $6, 'QRIS', 'PAID', now(), now())
           ON CONFLICT (external_id) DO UPDATE
             SET status = 'PAID', method = 'QRIS', paid_at = now()`,
          [booking.id, rentalIdr, depositIdr, amountIdr, `qris_${booking.code}`, externalId]
        );

        await client.query(
          `INSERT INTO deposits (booking_id, amount_idr, status)
           VALUES ($1, $2, 'HELD')
           ON CONFLICT (booking_id) DO NOTHING`,
          [booking.id, depositIdr]
        );

        await client.query(
          `UPDATE availability_blocks
              SET kind = 'CONFIRMED', expires_at = NULL
            WHERE booking_id = $1 AND released_at IS NULL`,
          [booking.id]
        );

        // Schedule automatic 1-2 day post-return MAINTENANCE buffer based on usage
        const maintDays = computeMaintenanceDays({
          rentalDays: booking.rental_days,
          vehicleType: booking.vehicle_type,
        });
        const maintEnd = addDaysYmd(booking.end_date, maintDays);
        await client.query("SAVEPOINT maint_buf");
        try {
          await client.query(
            `INSERT INTO availability_blocks (vehicle_id, kind, period)
             VALUES ($1::uuid, 'MAINTENANCE', daterange($2::date, $3::date, '[)'))`,
            [booking.vehicle_id, booking.end_date, maintEnd]
          );
          await client.query("RELEASE SAVEPOINT maint_buf");
        } catch {
          await client.query("ROLLBACK TO SAVEPOINT maint_buf");
        }

        await client.query(
          `UPDATE bookings
              SET status = 'DIKONFIRMASI',
                  status_reason = NULL,
                  voucher_token = $2,
                  voucher_expires_at = $3::timestamptz,
                  paid_at = now(),
                  confirmed_at = now(),
                  version = version + 1,
                  updated_at = now()
            WHERE id = $1`,
          [booking.id, voucherToken, voucherExpiresAt.toISOString()]
        );

        const notifPayload = {
          bookingId: booking.id,
          bookingCode: booking.code,
          customerName: booking.full_name,
          amountIdr,
          voucherUrl,
        };
        await enqueueNotification(client, {
          bookingId: booking.id,
          channel: "EMAIL",
          template: "booking_confirmed",
          recipient: booking.email,
          payload: notifPayload,
        });
        await enqueueNotification(client, {
          bookingId: booking.id,
          channel: "WHATSAPP",
          template: "booking_confirmed",
          recipient: booking.phone,
          payload: notifPayload,
          manualTask: true,
        });

        await writeAuditLog(
          {
            actorType: "STAFF",
            actorId: staff.id,
            action: "BOOKING_CONFIRMED_QRIS",
            entityType: "booking",
            entityId: booking.id,
            beforeState: { status: booking.status },
            afterState: { status: "DIKONFIRMASI", method: "QRIS", voucher_token: voucherToken },
            ip: getClientIp(req),
            requestId,
          },
          client
        );

        return {
          booking_status: "DIKONFIRMASI",
          document_status: "APPROVED",
          payment_url: null,
          voucher_url: voucherUrl,
        };
      }

      // Legacy fallback: docs approved without upfront QRIS proof -> MENUNGGU_PEMBAYARAN + gateway invoice
      const externalId = `${booking.code}-P1`;
      const expiresAt = new Date(Date.now() + policy.paymentTtlMinutes * 60_000);

      const gwRes = await gw.createInvoice({
        externalId,
        amountIdr,
        description: `Sewa & deposit ${booking.code}`,
        expiresAt,
        customerEmail: booking.email,
      });

      await client.query(
        `INSERT INTO payments (
           booking_id, purpose, rental_idr, deposit_idr, amount_idr,
           gateway_invoice_id, external_id, status, expires_at
         ) VALUES ($1, 'BOOKING', $2, $3, $4, $5, $6, 'PENDING', $7::timestamptz)`,
        [
          booking.id,
          rentalIdr,
          depositIdr,
          amountIdr,
          gwRes.gatewayInvoiceId,
          externalId,
          expiresAt.toISOString(),
        ]
      );

      await client.query(
        `UPDATE availability_blocks
            SET expires_at = $2::timestamptz
          WHERE booking_id = $1 AND kind = 'HOLD' AND released_at IS NULL`,
        [booking.id, expiresAt.toISOString()]
      );

      await client.query(
        `UPDATE bookings
            SET status = 'MENUNGGU_PEMBAYARAN', version = version + 1, updated_at = now()
          WHERE id = $1`,
        [booking.id]
      );

      const notifPayload = {
        bookingId: booking.id,
        bookingCode: booking.code,
        customerName: booking.full_name,
        amountIdr,
        paymentUrl: gwRes.paymentUrl,
      };
      await enqueueNotification(client, {
        bookingId: booking.id,
        channel: "EMAIL",
        template: "payment_link",
        recipient: booking.email,
        payload: notifPayload,
      });
      await enqueueNotification(client, {
        bookingId: booking.id,
        channel: "WHATSAPP",
        template: "payment_link",
        recipient: booking.phone,
        payload: notifPayload,
        manualTask: true,
      });

      await writeAuditLog(
        {
          actorType: "STAFF",
          actorId: staff.id,
          action: "IDENTITY_DOC_APPROVED",
          entityType: "booking",
          entityId: booking.id,
          beforeState: { status: booking.status },
          afterState: { status: "MENUNGGU_PEMBAYARAN", external_id: externalId },
          ip: getClientIp(req),
          requestId,
        },
        client
      );

      return {
        booking_status: "MENUNGGU_PEMBAYARAN",
        document_status: "APPROVED",
        payment_url: gwRes.paymentUrl,
      };
    });

    return okJson(result, requestId);
  }
);
