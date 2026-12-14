import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { z } from "zod";
import { withTransaction } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { requireStaff } from "@/lib/auth";
import { savePrivateImage } from "@/lib/storage";
import { verifyVoucherQr } from "@/lib/crypto";
import { writeAuditLog } from "@/lib/audit";
import { getPaymentGateway } from "@/lib/gateway";
import { enqueueNotification } from "@/lib/notifications";
import { addDaysYmd, computeMaintenanceDays } from "@/domain/maintenance-buffer";
import { getClientIp, okJson, withApiHandler } from "@/lib/http";

const checklistItem = z.enum(["OK", "NOT_OK", "NA"]);

const handoverPayloadSchema = z.object({
  kind: z.enum(["PICKUP", "RETURN"]),
  performed_at: z.string().datetime({ offset: true }),
  location_text: z.string().trim().max(200).optional(),
  odometer_km: z.number().int().min(0).max(999999),
  fuel_level: z.number().int().min(0).max(8),
  checklist: z.object({
    engine: checklistItem,
    brake: checklistItem,
    tire: checklistItem,
    light: checklistItem,
    documents: checklistItem,
    equipment: checklistItem,
    cleanliness: checklistItem,
    note_engine: z.string().max(300).optional(),
    note_brake: z.string().max(300).optional(),
    note_tire: z.string().max(300).optional(),
    note_light: z.string().max(300).optional(),
    note_documents: z.string().max(300).optional(),
    note_equipment: z.string().max(300).optional(),
    note_cleanliness: z.string().max(300).optional(),
  }),
  photos: z
    .array(z.object({ angle: z.enum(["FRONT", "REAR", "LEFT", "RIGHT", "DASHBOARD", "DAMAGE", "OTHER"]) }))
    .min(1)
    .max(20),
  customer_ack: z.boolean(),
  offline_captured: z.boolean().default(false),
  qr_payload: z.string().optional(),
  has_damage: z.boolean().default(false),
  damage_note: z.string().max(2000).optional(),
  notes: z.string().max(2000).optional(),
});

export const POST = withApiHandler(
  async (req: NextRequest, ctx: { params: Promise<{ id: string }> }, requestId) => {
    const staff = await requireStaff(req, ["FIELD_STAFF", "ADMIN_OPS"], requestId);
    const { id: bookingId } = await ctx.params;

    const form = await req.formData();
    const rawPayload = form.get("payload");
    if (typeof rawPayload !== "string") {
      throw new ApiError({ status: 400, code: "VALIDATION_FAILED", message: "Bagian payload JSON wajib ada." });
    }
    const payload = handoverPayloadSchema.parse(JSON.parse(rawPayload));

    // Validate NOT_OK notes (PRD F5: 5-300 chars)
    const keys = ["engine", "brake", "tire", "light", "documents", "equipment", "cleanliness"] as const;
    for (const k of keys) {
      if (payload.checklist[k] === "NOT_OK") {
        const note = payload.checklist[`note_${k}`];
        if (!note || note.trim().length < 5) {
          throw new ApiError({
            status: 422,
            code: "VALIDATION_FAILED",
            message: `Butir ${k} bernilai NOT_OK wajib memiliki catatan minimal 5 karakter.`,
            details: [{ field: `checklist.note_${k}`, issue: "REQUIRED" }],
          });
        }
      }
    }

    if (!payload.customer_ack) {
      throw new ApiError({
        status: 422,
        code: "VALIDATION_FAILED",
        message: "Persetujuan dan tanda tangan penyewa wajib ada untuk menyelesaikan serah terima.",
      });
    }

    const photoFiles = form.getAll("photos").filter((f): f is File => f instanceof File);
    if (photoFiles.length < 1 || photoFiles.length > 20 || photoFiles.length !== payload.photos.length) {
      throw new ApiError({
        status: 422,
        code: "VALIDATION_FAILED",
        message: "Wajib melampirkan minimal 1 dan maksimal 20 foto kondisi kendaraan.",
        details: [{ field: "photos", issue: "MIN_1_MAX_20" }],
      });
    }

    const savedPhotos = await Promise.all(
      photoFiles.map(async (f, idx) => {
        const buf = Buffer.from(await f.arrayBuffer());
        const saved = await savePrivateImage({ folder: "handovers", buffer: buf });
        return { ...saved, angle: payload.photos[idx]!.angle };
      })
    );

    let signatureKey: string | null = null;
    const sigFile = form.get("signature");
    if (sigFile instanceof File) {
      const sigSaved = await savePrivateImage({
        folder: "signatures",
        buffer: Buffer.from(await sigFile.arrayBuffer()),
        maxBytes: 200 * 1024,
      });
      signatureKey = sigSaved.storageKey;
    }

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
        rental_days: number;
        voucher_token: string | null;
        email: string;
      }>(
        `SELECT b.id, b.code, b.status, b.customer_id, b.vehicle_id, v.type AS vehicle_type,
                b.end_date::text, b.rental_days, b.voucher_token, c.email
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

      const expectedStatus = payload.kind === "PICKUP" ? "DIKONFIRMASI" : "BERJALAN";
      if (booking.status !== expectedStatus) {
        throw new ApiError({
          status: 409,
          code: "INVALID_STATE",
          message: `Serah terima ${payload.kind} hanya diizinkan pada status ${expectedStatus}.`,
        });
      }

      if (payload.kind === "PICKUP" && payload.qr_payload) {
        const verified = verifyVoucherQr(payload.qr_payload);
        if (!verified || verified.bookingCode !== booking.code || verified.token !== booking.voucher_token) {
          throw new ApiError({
            status: 409,
            code: "INVALID_STATE",
            message: "QR e-voucher tidak cocok dengan pesanan ini.",
          });
        }
      }

      let handoverId: string;
      try {
        const hIns = await client.query<{ id: string }>(
          `INSERT INTO handovers (
             booking_id, kind, performed_by, performed_at, location_text,
             odometer_km, fuel_level, checklist, customer_ack, signature_key, offline_captured, notes
           ) VALUES ($1, $2, $3, $4::timestamptz, $5, $6, $7, $8::jsonb, $9, $10, $11, $12)
           RETURNING id`,
          [
            booking.id,
            payload.kind,
            staff.id,
            payload.performed_at,
            payload.location_text ?? null,
            payload.odometer_km,
            payload.fuel_level,
            JSON.stringify(payload.checklist),
            payload.customer_ack,
            signatureKey,
            payload.offline_captured,
            payload.notes ?? null,
          ]
        );
        handoverId = hIns.rows[0]!.id;
      } catch (err) {
        if ((err as { code?: string })?.code === "23505") {
          throw new ApiError({
            status: 409,
            code: "ALREADY_RECORDED",
            message: `Formulir ${payload.kind} sudah pernah disimpan.`,
          });
        }
        throw err;
      }

      for (const photo of savedPhotos) {
        await client.query(
          `INSERT INTO handover_photos (handover_id, angle, storage_key, sha256, taken_at)
           VALUES ($1, $2, $3, $4, $5::timestamptz)`,
          [handoverId, photo.angle, photo.storageKey, photo.sha256, payload.performed_at]
        );
      }

      const nextStatus = payload.kind === "PICKUP" ? "BERJALAN" : "SELESAI";
      await client.query(
        `UPDATE bookings
            SET status = $2,
                completed_at = CASE WHEN $2 = 'SELESAI' THEN now() ELSE completed_at END,
                version = version + 1,
                updated_at = now()
          WHERE id = $1`,
        [booking.id, nextStatus]
      );

      if (payload.kind === "RETURN") {
        // Set identity document purge schedule (30 days after SELESAI)
        await client.query(
          `UPDATE identity_documents
              SET purge_after = (CURRENT_DATE + 30)
            WHERE booking_id = $1 AND purged_at IS NULL`,
          [booking.id]
        );

        // Update member tier stats (PRD BR-03)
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

        const failedChecklistSummary = keys
          .filter((k) => payload.checklist[k] === "NOT_OK")
          .map((k) => `${k.toUpperCase()}: ${payload.checklist[`note_${k}`] ?? "Bermasalah"}`)
          .join("; ");
        const effectiveHasDamage = payload.has_damage || failedChecklistSummary.length > 0;
        const effectiveDamageNote =
          [payload.damage_note?.trim(), failedChecklistSummary ? `Temuan Checklist (${failedChecklistSummary})` : ""]
            .filter(Boolean)
            .join(" — ") || "Kerusakan / masalah komponen ditemukan saat pemeriksaan pengembalian";

        if (effectiveHasDamage) {
          // AC-5.2.b: Open DAMAGE case & keep deposit HELD
          await client.query(
            `INSERT INTO cases (booking_id, kind, severity, status, note)
             VALUES ($1, 'DAMAGE', 'HIGH', 'OPEN', $2)`,
            [booking.id, effectiveDamageNote]
          );
        } else {
          // Auto-initiate full deposit return via gateway (BR-17)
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
              reason: "Pengembalian deposit penuh",
            });
            await client.query(
              `INSERT INTO refunds (booking_id, payment_id, kind, amount_idr, status, gateway_refund_id, idempotency_key, completed_at)
               VALUES ($1, $2, 'DEPOSIT_RETURN', $3, $4, $5, $6, CASE WHEN $4 = 'SUCCEEDED' THEN now() ELSE NULL END)`,
              [booking.id, pay.id, Number(dep.amount_idr), ref.status, ref.gatewayRefundId, idemKey]
            );
            await client.query(`UPDATE deposits SET status = 'RETURNED' WHERE id = $1`, [dep.id]);
          }
        }

        // Release this booking's rental block upon RETURN
        await client.query(
          `UPDATE availability_blocks
              SET released_at = now()
            WHERE booking_id = $1::uuid AND released_at IS NULL`,
          [booking.id]
        );

        if (!effectiveHasDamage) {
          // Release pre-scheduled post-return maintenance block if vehicle is returned in good condition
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
          // Schedule 2-day maintenance block when damage is found
          const maintDays = computeMaintenanceDays({
            rentalDays: booking.rental_days,
            vehicleType: booking.vehicle_type,
            hasDamage: true,
          });
          const maintStart = booking.end_date;
          const maintEnd = addDaysYmd(maintStart, maintDays);
          await client.query("SAVEPOINT return_maint_buf");
          try {
            await client.query(
              `INSERT INTO availability_blocks (vehicle_id, kind, period)
               VALUES ($1::uuid, 'MAINTENANCE', daterange($2::date, $3::date, '[)'))`,
              [booking.vehicle_id, maintStart, maintEnd]
            );
            await client.query("RELEASE SAVEPOINT return_maint_buf");
          } catch {
            await client.query("ROLLBACK TO SAVEPOINT return_maint_buf");
          }
        }

        await enqueueNotification(client, {
          bookingId: booking.id,
          channel: "EMAIL",
          template: "rating_request",
          recipient: booking.email,
          payload: { bookingId: booking.id, bookingCode: booking.code },
        });
      }

      await writeAuditLog(
        {
          actorType: "STAFF",
          actorId: staff.id,
          action: `HANDOVER_${payload.kind}`,
          entityType: "booking",
          entityId: booking.id,
          beforeState: { status: booking.status },
          afterState: { status: nextStatus, handover_id: handoverId, has_damage: payload.has_damage },
          ip: getClientIp(req),
          requestId,
        },
        client
      );

      return { handover_id: handoverId, booking_status: nextStatus };
    });

    return okJson(result, requestId, 201);
  }
);
