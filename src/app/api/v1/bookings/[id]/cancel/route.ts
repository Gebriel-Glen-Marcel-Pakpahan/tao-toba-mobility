import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { z } from "zod";
import { withTransaction } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { requireCustomer } from "@/lib/auth";
import { calculateCancellationRefund } from "@/domain/refund";
import { getPaymentGateway } from "@/lib/gateway";
import { loadSystemPolicy } from "@/lib/policy";
import { writeAuditLog } from "@/lib/audit";
import { enqueueNotification } from "@/lib/notifications";
import { checkRateLimit, getClientIp, okJson, withApiHandler } from "@/lib/http";

const cancelSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});

const CANCELLABLE = new Set([
  "DRAFT",
  "MENUNGGU_VERIFIKASI",
  "DOKUMEN_DITOLAK",
  "MENUNGGU_PEMBAYARAN",
  "DIKONFIRMASI",
]);

export const POST = withApiHandler(
  async (req: NextRequest, ctx: { params: Promise<{ id: string }> }, requestId) => {
    const customer = await requireCustomer(req);
    const limited = checkRateLimit({ key: `cancel:${customer.id}`, limit: 5, windowMs: 3_600_000 });
    if (limited) {
      throw new ApiError({ status: 429, code: "RATE_LIMITED", message: "Batas pembatalan terlampaui." });
    }

    const { id: bookingId } = await ctx.params;
    const body = cancelSchema.parse(await req.json().catch(() => ({})));
    const policy = await loadSystemPolicy();
    const gw = getPaymentGateway();

    const result = await withTransaction(async (client) => {
      const bRes = await client.query<{
        id: string;
        code: string;
        status: string;
        start_at: string;
        total_idr: string;
        deposit_idr: string;
        version: number;
        email: string;
      }>(
        `SELECT b.id, b.code, b.status, b.start_at::text, b.total_idr, b.deposit_idr, b.version, c.email
           FROM bookings b
           JOIN customers c ON c.id = b.customer_id
          WHERE b.id = $1::uuid AND b.customer_id = $2
          FOR UPDATE OF b`,
        [bookingId, customer.id]
      );

      const booking = bRes.rows[0];
      if (!booking) {
        throw new ApiError({ status: 404, code: "NOT_FOUND", message: "Pesanan tidak ditemukan." });
      }

      // AC-6.1.c: Already cancelled -> idempotent 200 without second refund
      if (booking.status === "DIBATALKAN" || booking.status === "DIREFUND") {
        return {
          status: booking.status,
          refund: null,
        };
      }

      if (!CANCELLABLE.has(booking.status)) {
        throw new ApiError({
          status: 409,
          code: "INVALID_STATE",
          message: `Pesanan berstatus ${booking.status} tidak dapat dibatalkan sendiri. Hubungi admin.`,
        });
      }

      // Release availability blocks
      await client.query(
        `UPDATE availability_blocks SET released_at = now()
          WHERE booking_id = $1 AND released_at IS NULL`,
        [booking.id]
      );

      // Cancel pending invoices if not yet paid
      if (booking.status !== "DIKONFIRMASI") {
        await client.query(
          `UPDATE payments SET status = 'EXPIRED' WHERE booking_id = $1 AND status = 'PENDING'`,
          [booking.id]
        );
        await client.query(
          `UPDATE bookings
              SET status = 'DIBATALKAN', status_reason = $2, cancelled_at = now(),
                  version = version + 1, updated_at = now()
            WHERE id = $1 AND version = $3`,
          [booking.id, body.reason ?? "Dibatalkan pelanggan", booking.version]
        );
        await writeAuditLog(
          {
            actorType: "CUSTOMER",
            actorId: customer.id,
            action: "BOOKING_CANCELLED",
            entityType: "booking",
            entityId: booking.id,
            beforeState: { status: booking.status },
            afterState: { status: "DIBATALKAN", reason: body.reason ?? null },
            ip: getClientIp(req),
            requestId,
          },
          client
        );
        return { status: "DIBATALKAN", refund: null };
      }

      // Confirmed booking -> compute refund per PRD F6
      const calc = calculateCancellationRefund({
        rentalTotalIdr: Number(booking.total_idr),
        depositIdr: Number(booking.deposit_idr),
        startAt: new Date(booking.start_at),
        cancelledAt: new Date(),
        config: policy.refund,
      });

      const paidPay = await client.query<{ id: string; gateway_invoice_id: string }>(
        `SELECT id, gateway_invoice_id FROM payments
          WHERE booking_id = $1 AND purpose = 'BOOKING' AND status = 'PAID'
          ORDER BY paid_at DESC LIMIT 1`,
        [booking.id]
      );

      let finalStatus = "DIBATALKAN";
      if (paidPay.rows[0] && calc.totalRefundIdr > 0) {
        const idemKey = crypto.randomUUID();
        const refRes = await gw.requestRefund({
          gatewayInvoiceId: paidPay.rows[0].gateway_invoice_id,
          amountIdr: calc.totalRefundIdr,
          idempotencyKey: idemKey,
          reason: body.reason ?? calc.policyLabel,
        });

        await client.query(
          `INSERT INTO refunds (booking_id, payment_id, kind, amount_idr, status, gateway_refund_id, idempotency_key, completed_at)
           VALUES ($1, $2, 'CANCELLATION', $3, $4, $5, $6, CASE WHEN $4 = 'SUCCEEDED' THEN now() ELSE NULL END)`,
          [
            booking.id,
            paidPay.rows[0].id,
            calc.totalRefundIdr,
            refRes.status,
            refRes.gatewayRefundId,
            idemKey,
          ]
        );

        await client.query(
          `UPDATE deposits SET status = 'RETURNED' WHERE booking_id = $1`,
          [booking.id]
        );

        if (refRes.status === "SUCCEEDED") {
          finalStatus = "DIREFUND";
        }

        await enqueueNotification(client, {
          bookingId: booking.id,
          channel: "EMAIL",
          template: "refund_processed",
          recipient: booking.email,
          payload: { bookingCode: booking.code, amountIdr: calc.totalRefundIdr },
        });
      }

      await client.query(
        `UPDATE bookings
            SET status = $2, status_reason = $3, cancelled_at = now(),
                version = version + 1, updated_at = now()
          WHERE id = $1 AND version = $4`,
        [booking.id, finalStatus, body.reason ?? calc.policyLabel, booking.version]
      );

      await writeAuditLog(
        {
          actorType: "CUSTOMER",
          actorId: customer.id,
          action: "BOOKING_CANCELLED_WITH_REFUND",
          entityType: "booking",
          entityId: booking.id,
          beforeState: { status: booking.status },
          afterState: { status: finalStatus, refund: calc },
          ip: getClientIp(req),
          requestId,
        },
        client
      );

      return {
        status: finalStatus,
        refund: {
          rental_idr: calc.rentalRefundIdr,
          deposit_idr: calc.depositRefundIdr,
          total_idr: calc.totalRefundIdr,
          policy: calc.policyLabel,
        },
      };
    });

    return okJson(result, requestId);
  }
);
