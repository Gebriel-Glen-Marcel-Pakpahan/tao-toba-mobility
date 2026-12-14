import { NextRequest } from "next/server";
import { withTransaction } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { requireCustomer } from "@/lib/auth";
import { assertTransition, type BookingStatus } from "@/domain/state-machine";
import { writeAuditLog } from "@/lib/audit";
import { loadSystemPolicy } from "@/lib/policy";
import {
  checkRateLimit,
  formatWibIso,
  getClientIp,
  withApiHandler,
  withIdempotency,
} from "@/lib/http";

export const POST = withApiHandler(
  async (req: NextRequest, ctx: { params: Promise<{ id: string }> }, requestId) => {
    const customer = await requireCustomer(req, { requireVerifiedEmail: true });

    const limited = checkRateLimit({ key: `submit:${customer.id}`, limit: 5, windowMs: 3_600_000 });
    if (limited) {
      throw new ApiError({ status: 429, code: "RATE_LIMITED", message: "Batas pengiriman pesanan terlampaui." });
    }

    const { id: bookingId } = await ctx.params;
    const rawBody = await req.text();
    const policy = await loadSystemPolicy();

    return withIdempotency({
      req,
      scopeId: customer.id,
      rawBody,
      requestId,
      run: async () => {
        const result = await withTransaction(async (client) => {
          const bRes = await client.query<{
            id: string;
            code: string;
            vehicle_id: string;
            vehicle_type: "MOTOR" | "MPV";
            scheme: "LEPAS_KUNCI" | "DENGAN_SOPIR";
            start_date: string;
            end_date: string;
            status: BookingStatus;
            version: number;
          }>(
            `SELECT b.id, b.code, b.vehicle_id, v.type AS vehicle_type, b.scheme,
                    b.start_date::text, b.end_date::text, b.status, b.version
               FROM bookings b
               JOIN vehicles v ON v.id = b.vehicle_id
              WHERE b.id = $1::uuid AND b.customer_id = $2
              FOR UPDATE OF b`,
            [bookingId, customer.id]
          );

          const booking = bRes.rows[0];
          if (!booking) {
            throw new ApiError({ status: 404, code: "NOT_FOUND", message: "Pesanan tidak ditemukan." });
          }

          assertTransition(booking.status, "MENUNGGU_VERIFIKASI");

          // Check active prepaid limit (< 2)
          const activeCount = await client.query<{ cnt: string }>(
            `SELECT COUNT(*)::text AS cnt FROM bookings
              WHERE customer_id = $1
                AND status IN ('MENUNGGU_VERIFIKASI','DOKUMEN_DITOLAK','MENUNGGU_PEMBAYARAN')`,
            [customer.id]
          );
          if (Number(activeCount.rows[0]?.cnt ?? 0) >= policy.maxActivePrepaidBookings) {
            throw new ApiError({
              status: 409,
              code: "DUPLICATE_ACTIVE_BOOKING",
              message: `Maksimum ${policy.maxActivePrepaidBookings} pesanan aktif pra-bayar per akun.`,
            });
          }

          // Check required documents uploaded
          const docs = await client.query<{ doc_type: string }>(
            `SELECT DISTINCT doc_type FROM identity_documents
              WHERE booking_id = $1 AND status IN ('UPLOADED','APPROVED')`,
            [booking.id]
          );
          const types = new Set(docs.rows.map((d) => d.doc_type));
          const needsSim = booking.scheme === "LEPAS_KUNCI";
          if (!types.has("KTP") || (needsSim && !types.has("SIM")) || !types.has("BUKTI_TRANSFER")) {
            throw new ApiError({
              status: 422,
              code: "DOCUMENTS_INCOMPLETE",
              message: !types.has("BUKTI_TRANSFER")
                ? "Bukti transfer QRIS wajib diunggah setelah melakukan pembayaran sebelum mengirim permintaan."
                : needsSim
                  ? "KTP, SIM, dan bukti transfer QRIS wajib diunggah sebelum mengirim pesanan lepas kunci."
                  : "KTP dan bukti transfer QRIS wajib diunggah sebelum mengirim pesanan.",
            });
          }

          // PRD 4.2 rule: Release expired HOLD blocks for this vehicle in the same transaction
          await client.query(
            `UPDATE availability_blocks
                SET released_at = now()
              WHERE vehicle_id = $1 AND kind = 'HOLD' AND released_at IS NULL
                AND expires_at < now() AND period && daterange($2::date, $3::date, '[)')`,
            [booking.vehicle_id, booking.start_date, booking.end_date]
          );

          const holdExpiresAt = new Date(Date.now() + policy.holdVerificationHours * 3_600_000);

          const existingHold = await client.query<{ id: string }>(
            `SELECT id FROM availability_blocks
              WHERE booking_id = $1 AND kind = 'HOLD' AND released_at IS NULL
              LIMIT 1`,
            [booking.id]
          );

          if (existingHold.rows[0]) {
            await client.query(
              `UPDATE availability_blocks SET expires_at = $2::timestamptz WHERE id = $1`,
              [existingHold.rows[0].id, holdExpiresAt.toISOString()]
            );
          } else {
            try {
              await client.query(
                `INSERT INTO availability_blocks (vehicle_id, booking_id, kind, period, expires_at)
                 VALUES ($1, $2, 'HOLD', daterange($3::date, $4::date, '[)'), $5::timestamptz)`,
                [booking.vehicle_id, booking.id, booking.start_date, booking.end_date, holdExpiresAt.toISOString()]
              );
            } catch (err) {
              const pgCode = (err as { code?: string })?.code;
              if (pgCode === "23P01") {
                const alts = await client.query<{ id: string; name: string; daily_rate_idr: string }>(
                  `SELECT v.id, v.name, r.vehicle_daily_idr AS daily_rate_idr
                     FROM vehicles v
                     JOIN LATERAL (
                       SELECT vehicle_daily_idr FROM vehicle_rates vr
                        WHERE vr.vehicle_id = v.id AND vr.valid_during @> $2::date LIMIT 1
                     ) r ON true
                    WHERE v.type = $1 AND v.status = 'ACTIVE' AND v.id <> $4::uuid
                      AND NOT EXISTS (
                        SELECT 1 FROM availability_blocks ab
                         WHERE ab.vehicle_id = v.id AND ab.released_at IS NULL
                           AND (ab.kind <> 'HOLD' OR ab.expires_at > now())
                           AND ab.period && daterange($2::date, $3::date, '[)')
                      )
                    LIMIT 3`,
                  [booking.vehicle_type, booking.start_date, booking.end_date, booking.vehicle_id]
                );
                throw new ApiError({
                  status: 409,
                  code: "VEHICLE_UNAVAILABLE",
                  message: "Kendaraan tidak tersedia pada rentang tanggal tersebut.",
                  details: [{ field: "vehicle_id", issue: "BLOCKED" }],
                  extra: {
                    alternatives: alts.rows.map((a) => ({
                      id: a.id,
                      name: a.name,
                      daily_rate_idr: Number(a.daily_rate_idr),
                    })),
                  },
                });
              }
              throw err;
            }
          }

          await client.query(
            `UPDATE bookings
                SET status = 'MENUNGGU_VERIFIKASI', version = version + 1, updated_at = now()
              WHERE id = $1 AND version = $2`,
            [booking.id, booking.version]
          );

          await writeAuditLog(
            {
              actorType: "CUSTOMER",
              actorId: customer.id,
              action: "BOOKING_SUBMITTED",
              entityType: "booking",
              entityId: booking.id,
              beforeState: { status: booking.status },
              afterState: { status: "MENUNGGU_VERIFIKASI", hold_expires_at: holdExpiresAt.toISOString() },
              ip: getClientIp(req),
              requestId,
            },
            client
          );

          return { id: booking.id, holdExpiresAt };
        });

        return {
          status: 200,
          body: {
            id: result.id,
            status: "MENUNGGU_VERIFIKASI",
            hold_expires_at: formatWibIso(result.holdExpiresAt),
            verification_sla: "Maksimum 2 jam pada jam layanan 07.00-21.00 WIB",
          },
        };
      },
    });
  }
);
