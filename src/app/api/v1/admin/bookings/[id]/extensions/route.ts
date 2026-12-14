import { NextRequest } from "next/server";
import { z } from "zod";
import { withTransaction } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { requireStaff } from "@/lib/auth";
import { getPaymentGateway } from "@/lib/gateway";
import { loadSystemPolicy } from "@/lib/policy";
import { writeAuditLog } from "@/lib/audit";
import { MAX_RENTAL_DAYS } from "@/domain/pricing";
import { formatWibIso, getClientIp, okJson, withApiHandler } from "@/lib/http";

const extSchema = z.object({
  extra_days: z.number().int().min(1).max(MAX_RENTAL_DAYS - 1),
});

export const POST = withApiHandler(
  async (req: NextRequest, ctx: { params: Promise<{ id: string }> }, requestId) => {
    const staff = await requireStaff(req, ["ADMIN_OPS"], requestId);
    const { id: bookingId } = await ctx.params;
    const { extra_days } = extSchema.parse(await req.json());
    const policy = await loadSystemPolicy();
    const gw = getPaymentGateway();

    const result = await withTransaction(async (client) => {
      const bRes = await client.query<{
        id: string;
        code: string;
        vehicle_id: string;
        scheme: "LEPAS_KUNCI" | "DENGAN_SOPIR";
        status: string;
        rental_days: number;
        end_date: string;
        end_at: string;
        email: string;
      }>(
        `SELECT b.id, b.code, b.vehicle_id, b.scheme, b.status, b.rental_days,
                b.end_date::text, b.end_at::text, c.email
           FROM bookings b
           JOIN customers c ON c.id = b.customer_id
          WHERE b.id = $1::uuid
          FOR UPDATE OF b`,
        [bookingId]
      );
      const booking = bRes.rows[0];
      if (!booking) {
        throw new ApiError({ status: 404, code: "NOT_FOUND", message: "Pesanan tidak ditemukan." });
      }
      if (booking.status !== "BERJALAN") {
        throw new ApiError({
          status: 409,
          code: "INVALID_STATE",
          message: "Perpanjangan hanya untuk pesanan berstatus BERJALAN.",
        });
      }
      if (booking.rental_days + extra_days > MAX_RENTAL_DAYS) {
        throw new ApiError({
          status: 422,
          code: "VALIDATION_FAILED",
          message: `Total durasi sewa setelah perpanjangan tidak boleh melebihi ${MAX_RENTAL_DAYS} hari.`,
          details: [{ field: "extra_days", issue: "MAX_TOTAL_5_DAYS" }],
        });
      }

      const rateRes = await client.query<{ vehicle_daily_idr: string; driver_daily_idr: string }>(
        `SELECT vehicle_daily_idr, driver_daily_idr FROM vehicle_rates
          WHERE vehicle_id = $1 AND valid_during @> $2::date LIMIT 1`,
        [booking.vehicle_id, booking.end_date]
      );
      const daily = Number(rateRes.rows[0]?.vehicle_daily_idr ?? 0);
      const driver = booking.scheme === "DENGAN_SOPIR" ? Number(rateRes.rows[0]?.driver_daily_idr ?? 0) : 0;
      const amountIdr = extra_days * (daily + driver);

      const newEndAt = new Date(Date.parse(booking.end_at) + extra_days * 86_400_000);
      const expiresAt = new Date(Date.now() + policy.paymentTtlMinutes * 60_000);

      // Lock extra days as HOLD
      try {
        await client.query(
          `INSERT INTO availability_blocks (vehicle_id, booking_id, kind, period, expires_at)
           VALUES ($1, $2, 'HOLD', daterange($3::date, ($3::date + $4::int), '[)'), $5::timestamptz)`,
          [booking.vehicle_id, booking.id, booking.end_date, extra_days, expiresAt.toISOString()]
        );
      } catch (err) {
        if ((err as { code?: string })?.code === "23P01") {
          throw new ApiError({
            status: 409,
            code: "EXTENSION_UNAVAILABLE",
            message: "Kendaraan sudah dipesan pelanggan lain pada hari tambahan tersebut.",
          });
        }
        throw err;
      }

      let extId: string;
      try {
        const ins = await client.query<{ id: string }>(
          `INSERT INTO booking_extensions (booking_id, extra_days, new_end_at, amount_idr, status)
           VALUES ($1, $2, $3::timestamptz, $4, 'PENDING')
           RETURNING id`,
          [booking.id, extra_days, newEndAt.toISOString(), amountIdr]
        );
        extId = ins.rows[0]!.id;
      } catch (err) {
        if ((err as { code?: string })?.code === "23505") {
          throw new ApiError({
            status: 409,
            code: "EXTENSION_IN_PROGRESS",
            message: "Sudah ada tagihan perpanjangan yang sedang menunggu pembayaran.",
          });
        }
        throw err;
      }

      const externalId = `${booking.code}-EXT-${extId.slice(0, 6).toUpperCase()}`;
      const gwRes = await gw.createInvoice({
        externalId,
        amountIdr,
        description: `Perpanjangan ${extra_days} hari (${booking.code})`,
        expiresAt,
        customerEmail: booking.email,
      });

      await client.query(
        `INSERT INTO payments (
           booking_id, extension_id, purpose, rental_idr, deposit_idr, amount_idr,
           gateway_invoice_id, external_id, status, expires_at
         ) VALUES ($1, $2, 'EXTENSION', $3, 0, $3, $4, $5, 'PENDING', $6::timestamptz)`,
        [booking.id, extId, amountIdr, gwRes.gatewayInvoiceId, externalId, expiresAt.toISOString()]
      );

      await writeAuditLog(
        {
          actorType: "STAFF",
          actorId: staff.id,
          action: "BOOKING_EXTENSION_CREATED",
          entityType: "booking",
          entityId: booking.id,
          afterState: { extension_id: extId, extra_days, amount_idr: amountIdr },
          ip: getClientIp(req),
          requestId,
        },
        client
      );

      return {
        extension_id: extId,
        extra_days,
        new_end_at: formatWibIso(newEndAt),
        amount_idr: amountIdr,
        payment_url: gwRes.paymentUrl,
      };
    });

    return okJson(result, requestId, 201);
  }
);
