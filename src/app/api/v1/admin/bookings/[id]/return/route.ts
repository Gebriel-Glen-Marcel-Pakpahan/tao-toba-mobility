import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { z } from "zod";
import { withTransaction } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { requireStaff } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { getPaymentGateway } from "@/lib/gateway";
import { enqueueNotification } from "@/lib/notifications";
import { calculateReturnPenalty } from "@/domain/pricing";
import { addDaysYmd, computeMaintenanceDays } from "@/domain/maintenance-buffer";
import { formatWibIso, getClientIp, okJson, withApiHandler } from "@/lib/http";

const returnActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("start_rental"),
    notes: z.string().trim().max(500).optional(),
  }),
  z.object({
    action: z.literal("complete_return"),
    returned_at: z.string().datetime({ offset: true }).optional(),
    odometer_km: z.number().int().min(0).max(999999).default(0),
    fuel_level: z.number().int().min(0).max(8).default(6),
    has_damage: z.boolean().default(false),
    make_available_now: z.boolean().default(true),
    damage_note: z.string().trim().max(1000).optional(),
    notes: z.string().trim().max(1000).optional(),
  }),
]);

export const POST = withApiHandler(
  async (req: NextRequest, ctx: { params: Promise<{ id: string }> }, requestId) => {
    const staff = await requireStaff(req, ["ADMIN_OPS", "FIELD_STAFF"], requestId);
    const { id: bookingId } = await ctx.params;
    const body = returnActionSchema.parse(await req.json());
    const gw = getPaymentGateway();

    const result = await withTransaction(async (client) => {
      const bRes = await client.query<{
        id: string;
        code: string;
        status: string;
        customer_id: string;
        vehicle_id: string;
        vehicle_type: "MOTOR" | "MPV";
        end_date: string;
        end_at: string;
        rental_days: number;
        total_idr: string;
        deposit_idr: string;
        email: string;
        phone: string;
        full_name: string;
      }>(
        `SELECT b.id, b.code, b.status, b.customer_id, b.vehicle_id, v.type AS vehicle_type,
                b.end_date::text, b.end_at::text, b.rental_days, b.total_idr, b.deposit_idr,
                c.email, c.phone, c.full_name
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

      if (body.action === "start_rental") {
        if (booking.status !== "DIKONFIRMASI") {
          throw new ApiError({
            status: 409,
            code: "INVALID_STATE",
            message: "Unit hanya dapat diserahkan pada pesanan berstatus DIKONFIRMASI.",
          });
        }

        await client.query(
          `UPDATE bookings SET status = 'BERJALAN', version = version + 1, updated_at = now() WHERE id = $1`,
          [booking.id]
        );

        await writeAuditLog(
          {
            actorType: "STAFF",
            actorId: staff.id,
            action: "ADMIN_RENTAL_STARTED",
            entityType: "booking",
            entityId: booking.id,
            beforeState: { status: booking.status },
            afterState: { status: "BERJALAN", notes: body.notes ?? null },
            ip: getClientIp(req),
            requestId,
          },
          client
        );

        return {
          booking_id: booking.id,
          booking_code: booking.code,
          booking_status: "BERJALAN",
          message: `Unit pesanan ${booking.code} diserahkan. Masa sewa aktif hingga ${formatWibIso(new Date(booking.end_at))}.`,
        };
      }

      if (booking.status !== "DIKONFIRMASI" && booking.status !== "BERJALAN") {
        throw new ApiError({
          status: 409,
          code: "INVALID_STATE",
          message: "Pengembalian hanya dapat diproses untuk pesanan DIKONFIRMASI atau BERJALAN.",
        });
      }

      const returnedDate = body.returned_at ? new Date(body.returned_at) : new Date();
      const dailyRateIdr = Math.max(
        1,
        Math.round(Number(booking.total_idr) / Math.max(1, booking.rental_days))
      );
      const penalty = calculateReturnPenalty({
        endAtIso: booking.end_at,
        nowMs: returnedDate.getTime(),
        dailyRateIdr,
      });

      await client.query(
        `UPDATE bookings
            SET status = 'SELESAI',
                completed_at = $2::timestamptz,
                version = version + 1,
                updated_at = now()
          WHERE id = $1`,
        [booking.id, returnedDate.toISOString()]
      );

      await client.query(
        `UPDATE identity_documents
            SET purge_after = (CURRENT_DATE + 30)
          WHERE booking_id = $1 AND purged_at IS NULL`,
        [booking.id]
      );

      await client.query(
        `UPDATE customers
            SET completed_bookings = completed_bookings + 1,
                completed_days = completed_days + $2,
                member_tier = CASE
                  WHEN completed_bookings + 1 >= 3 OR completed_days + $2 >= 7 THEN 'GOLD'
                  WHEN completed_bookings + 1 >= 1 THEN 'SILVER'
                  ELSE member_tier
                END,
                updated_at = now()
          WHERE id = $1`,
        [booking.customer_id, booking.rental_days]
      );

      let depositStatus = "RETURNED";
      if (body.has_damage) {
        depositStatus = "HELD_DAMAGE";
        await client.query(
          `INSERT INTO cases (booking_id, kind, severity, status, note)
           VALUES ($1, 'DAMAGE', 'HIGH', 'OPEN', $2)`,
          [booking.id, body.damage_note || "Kerusakan tercatat saat pengembalian kendaraan"]
        );
      } else if (penalty.lateFeeIdr > 0) {
        depositStatus = "HELD_LATE_FEE";
        await client.query(
          `INSERT INTO cases (booking_id, kind, severity, status, amount_idr, note)
           VALUES ($1, 'LATE_RETURN', 'MEDIUM', 'OPEN', $2, $3)`,
          [
            booking.id,
            penalty.lateFeeIdr,
            `Terlambat ${penalty.billableLateHours} jam (denda Rp${penalty.lateFeeIdr}). ${body.notes ?? ""}`.trim(),
          ]
        );
      } else {
        const depRes = await client.query<{ id: string; amount_idr: string; status: string }>(
          `SELECT id, amount_idr, status FROM deposits WHERE booking_id = $1 FOR UPDATE`,
          [booking.id]
        );
        const payRes = await client.query<{ id: string; gateway_invoice_id: string }>(
          `SELECT id, gateway_invoice_id FROM payments
            WHERE booking_id = $1 AND purpose = 'BOOKING' AND status = 'PAID'
            LIMIT 1`,
          [booking.id]
        );
        const dep = depRes.rows[0];
        const pay = payRes.rows[0];
        if (dep && dep.status === "HELD" && Number(dep.amount_idr) > 0 && pay) {
          const idemKey = crypto.randomUUID();
          const ref = await gw.requestRefund({
            gatewayInvoiceId: pay.gateway_invoice_id,
            amountIdr: Number(dep.amount_idr),
            idempotencyKey: idemKey,
            reason: "Pengembalian deposit penuh (tepat waktu & kondisi baik)",
          });
          await client.query(
            `INSERT INTO refunds (booking_id, payment_id, kind, amount_idr, status, gateway_refund_id, idempotency_key, completed_at)
             VALUES ($1, $2, 'DEPOSIT_RETURN', $3, $4, $5, $6, CASE WHEN $4 = 'SUCCEEDED' THEN now() ELSE NULL END)`,
            [booking.id, pay.id, Number(dep.amount_idr), ref.status, ref.gatewayRefundId, idemKey]
          );
          await client.query(`UPDATE deposits SET status = 'RETURNED' WHERE id = $1`, [dep.id]);
        }
      }

      const maintDays =
        body.make_available_now && !body.has_damage
          ? 0
          : computeMaintenanceDays({
              rentalDays: booking.rental_days,
              vehicleType: booking.vehicle_type,
              hasDamage: body.has_damage,
            });

      // Release this booking's active rental block so the vehicle is no longer locked as CONFIRMED/HOLD
      await client.query(
        `UPDATE availability_blocks
            SET released_at = now()
          WHERE booking_id = $1::uuid AND released_at IS NULL`,
        [booking.id]
      );

      const returnedYmdWib = new Date(returnedDate.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);
      const maintStart = returnedYmdWib > booking.end_date ? returnedYmdWib : booking.end_date;
      const maintEnd = addDaysYmd(maintStart, maintDays);

      if (maintDays === 0) {
        // Also release any pre-scheduled post-return maintenance block for this booking window
        await client.query(
          `UPDATE availability_blocks
              SET released_at = now()
            WHERE vehicle_id = $1::uuid
              AND kind = 'MAINTENANCE'
              AND released_at IS NULL
              AND lower(period) = $2::date`,
          [booking.vehicle_id, booking.end_date]
        );
      } else {
        await client.query("SAVEPOINT quick_return_maint");
        try {
          await client.query(
            `INSERT INTO availability_blocks (vehicle_id, kind, period)
             VALUES ($1::uuid, 'MAINTENANCE', daterange($2::date, $3::date, '[)'))`,
            [booking.vehicle_id, maintStart, maintEnd]
          );
          await client.query("RELEASE SAVEPOINT quick_return_maint");
        } catch {
          await client.query("ROLLBACK TO SAVEPOINT quick_return_maint");
        }
      }

      await enqueueNotification(client, {
        bookingId: booking.id,
        channel: "WHATSAPP",
        template: "return_completed",
        recipient: booking.phone,
        payload: {
          bookingCode: booking.code,
          customerName: booking.full_name,
          depositStatus:
            depositStatus === "RETURNED"
              ? "Dikembalikan penuh"
              : depositStatus === "HELD_DAMAGE"
                ? "Ditahan (cek kerusakan)"
                : `Ditahan (denda terlambat Rp${penalty.lateFeeIdr})`,
          maintenanceDays: maintDays,
        },
        manualTask: true,
      });

      await writeAuditLog(
        {
          actorType: "STAFF",
          actorId: staff.id,
          action: "ADMIN_RETURN_COMPLETED",
          entityType: "booking",
          entityId: booking.id,
          beforeState: { status: booking.status },
          afterState: {
            status: "SELESAI",
            returned_at: returnedDate.toISOString(),
            odometer_km: body.odometer_km,
            fuel_level: body.fuel_level,
            has_damage: body.has_damage,
            late_minutes: penalty.lateMinutes,
            late_fee_idr: penalty.lateFeeIdr,
            deposit_status: depositStatus,
            maintenance_start: maintStart,
            maintenance_end: maintEnd,
            maintenance_days: maintDays,
          },
          ip: getClientIp(req),
          requestId,
        },
        client
      );

      return {
        booking_id: booking.id,
        booking_code: booking.code,
        booking_status: "SELESAI",
        returned_at: formatWibIso(returnedDate),
        late_minutes: penalty.lateMinutes,
        billable_late_hours: penalty.billableLateHours,
        late_fee_idr: penalty.lateFeeIdr,
        deposit_status: depositStatus,
        maintenance_days: maintDays,
        maintenance_window: { start_date: maintStart, end_date: maintEnd },
        message: `Pengembalian ${booking.code} selesai. Perawatan otomatis dijadwalkan ${maintDays} hari (${maintStart} s.d. ${maintEnd}).`,
      };
    });

    return okJson(result, requestId, 200);
  }
);
