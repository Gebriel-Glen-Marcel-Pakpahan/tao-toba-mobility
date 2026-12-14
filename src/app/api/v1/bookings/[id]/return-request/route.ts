import { NextRequest } from "next/server";
import { z } from "zod";
import { withTransaction } from "@/lib/db";
import { env } from "@/lib/env";
import { ApiError } from "@/lib/errors";
import { requireCustomer } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { enqueueNotification } from "@/lib/notifications";
import { calculateReturnPenalty } from "@/domain/pricing";
import { computeMaintenanceDays } from "@/domain/maintenance-buffer";
import { formatWibIso, getClientIp, okJson, withApiHandler } from "@/lib/http";

const returnReqSchema = z.object({
  return_location: z.string().trim().max(200).optional(),
  odometer_km: z.number().int().min(0).max(999999).optional(),
  note: z.string().trim().max(500).optional(),
});

export const POST = withApiHandler(
  async (req: NextRequest, ctx: { params: Promise<{ id: string }> }, requestId) => {
    const customer = await requireCustomer(req);
    const { id: bookingId } = await ctx.params;
    const raw = await req.text();
    const body = returnReqSchema.parse(raw ? JSON.parse(raw) : {});

    const result = await withTransaction(async (client) => {
      const bRes = await client.query<{
        id: string;
        code: string;
        status: string;
        customer_id: string;
        pickup_point: string;
        end_at: string;
        rental_days: number;
        total_idr: string;
        vehicle_name: string;
        vehicle_type: "MOTOR" | "MPV";
        customer_name: string;
      }>(
        `SELECT b.id, b.code, b.status, b.customer_id, b.pickup_point, b.end_at::text,
                b.rental_days, b.total_idr, v.name AS vehicle_name, v.type AS vehicle_type,
                c.full_name AS customer_name
           FROM bookings b
           JOIN vehicles v ON v.id = b.vehicle_id
           JOIN customers c ON c.id = b.customer_id
          WHERE b.id = $1::uuid
          FOR UPDATE OF b`,
        [bookingId]
      );

      const booking = bRes.rows[0];
      if (!booking || booking.customer_id !== customer.id) {
        throw new ApiError({ status: 404, code: "NOT_FOUND", message: "Pesanan tidak ditemukan." });
      }
      if (booking.status !== "DIKONFIRMASI" && booking.status !== "BERJALAN") {
        throw new ApiError({
          status: 409,
          code: "INVALID_STATE",
          message: "Konfirmasi pengembalian hanya tersedia untuk pesanan aktif (DIKONFIRMASI atau BERJALAN).",
        });
      }

      const dailyRateIdr = Math.max(
        1,
        Math.round(Number(booking.total_idr) / Math.max(1, booking.rental_days))
      );
      const penalty = calculateReturnPenalty({
        endAtIso: booking.end_at,
        dailyRateIdr,
      });
      const maintenanceDays = computeMaintenanceDays({
        rentalDays: booking.rental_days,
        vehicleType: booking.vehicle_type,
      });

      const returnLocation = body.return_location || booking.pickup_point;
      const requestedAt = formatWibIso(new Date());

      await enqueueNotification(client, {
        bookingId: booking.id,
        channel: "WHATSAPP",
        template: "return_requested",
        recipient: `+${env.waAdminNumber()}`,
        payload: {
          bookingCode: booking.code,
          customerName: booking.customer_name,
          vehicleName: booking.vehicle_name,
          returnLocation,
          note: body.note || (penalty.lateFeeIdr > 0 ? `Terlambat ${penalty.billableLateHours} jam` : "Tepat waktu"),
        },
        manualTask: true,
      });

      await writeAuditLog(
        {
          actorType: "CUSTOMER",
          actorId: customer.id,
          action: "CUSTOMER_RETURN_REQUESTED",
          entityType: "booking",
          entityId: booking.id,
          afterState: {
            return_location: returnLocation,
            odometer_km: body.odometer_km ?? null,
            note: body.note ?? null,
            penalty,
          },
          ip: getClientIp(req),
          requestId,
        },
        client
      );

      return {
        booking_code: booking.code,
        requested_at: requestedAt,
        return_location: returnLocation,
        due_at: formatWibIso(new Date(booking.end_at)),
        return_status: penalty.status,
        late_minutes: penalty.lateMinutes,
        estimated_late_fee_idr: penalty.lateFeeIdr,
        maintenance_days_after_return: maintenanceDays,
        message: "Konfirmasi pengembalian dikirim ke admin. Petugas akan mengecek kondisi unit dan memproses pengembalian deposit.",
      };
    });

    return okJson(result, requestId, 200);
  }
);
