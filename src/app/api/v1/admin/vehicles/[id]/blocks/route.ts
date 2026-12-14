import { NextRequest } from "next/server";
import { z } from "zod";
import { query, withTransaction } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { getClientIp, okJson, withApiHandler } from "@/lib/http";

const blockSchema = z.object({
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export const POST = withApiHandler(
  async (req: NextRequest, ctx: { params: Promise<{ id: string }> }, requestId) => {
    const staff = await requireStaff(req, ["ADMIN_OPS"], requestId);
    const { id: vehicleId } = await ctx.params;
    const body = blockSchema.parse(await req.json());

    const ins = await query<{ id: string }>(
      `INSERT INTO availability_blocks (vehicle_id, kind, period)
       VALUES ($1::uuid, 'MAINTENANCE', daterange($2::date, $3::date, '[)'))
       RETURNING id`,
      [vehicleId, body.start_date, body.end_date]
    );

    await writeAuditLog({
      actorType: "STAFF",
      actorId: staff.id,
      action: "MAINTENANCE_BLOCK_CREATED",
      entityType: "vehicle",
      entityId: vehicleId,
      afterState: body,
      ip: getClientIp(req),
      requestId,
    });

    return okJson({ id: ins.rows[0]!.id, kind: "MAINTENANCE" }, requestId, 201);
  }
);

/**
 * DELETE /api/v1/admin/vehicles/[id]/blocks
 * Releases either a single availability block (?block_id=...) or all active blocks for this vehicle
 * so the vehicle immediately becomes "Tersedia Kembali" in the public catalog.
 */
export const DELETE = withApiHandler(
  async (req: NextRequest, ctx: { params: Promise<{ id: string }> }, requestId) => {
    const staff = await requireStaff(req, ["ADMIN_OPS", "FIELD_STAFF"], requestId);
    const { id: vehicleId } = await ctx.params;
    const blockId = req.nextUrl.searchParams.get("block_id")?.trim() || null;

    const result = await withTransaction(async (client) => {
      if (blockId) {
        const rel = await client.query<{ id: string; booking_id: string | null; kind: string }>(
          `UPDATE availability_blocks
              SET released_at = now()
            WHERE id = $1::uuid AND vehicle_id = $2::uuid AND released_at IS NULL
            RETURNING id, booking_id, kind`,
          [blockId, vehicleId]
        );
        const row = rel.rows[0];
        if (row?.booking_id) {
          await client.query(
            `UPDATE bookings
                SET status = CASE
                  WHEN status IN ('DIKONFIRMASI', 'BERJALAN') THEN 'SELESAI'
                  WHEN status IN ('MENUNGGU_VERIFIKASI', 'DOKUMEN_DITOLAK', 'MENUNGGU_PEMBAYARAN') THEN 'DIBATALKAN'
                  ELSE status
                END,
                completed_at = CASE WHEN status IN ('DIKONFIRMASI', 'BERJALAN') THEN now() ELSE completed_at END,
                updated_at = now()
              WHERE id = $1::uuid`,
            [row.booking_id]
          );
        }
        await writeAuditLog(
          {
            actorType: "STAFF",
            actorId: staff.id,
            action: "AVAILABILITY_BLOCK_RELEASED",
            entityType: "vehicle",
            entityId: vehicleId,
            afterState: { block_id: blockId, released_count: rel.rowCount ?? 0 },
            ip: getClientIp(req),
            requestId,
          },
          client
        );
        return { released_count: rel.rowCount ?? 0 };
      }

      // Release all active blocks on this vehicle so it immediately becomes "Tersedia"
      const relAll = await client.query<{ id: string; booking_id: string | null }>(
        `UPDATE availability_blocks
            SET released_at = now()
          WHERE vehicle_id = $1::uuid AND released_at IS NULL
          RETURNING id, booking_id`,
        [vehicleId]
      );
      const bookingIds = relAll.rows
        .map((r) => r.booking_id)
        .filter((id): id is string => Boolean(id));
      if (bookingIds.length > 0) {
        await client.query(
          `UPDATE bookings
              SET status = CASE
                WHEN status IN ('DIKONFIRMASI', 'BERJALAN') THEN 'SELESAI'
                WHEN status IN ('MENUNGGU_VERIFIKASI', 'DOKUMEN_DITOLAK', 'MENUNGGU_PEMBAYARAN') THEN 'DIBATALKAN'
                ELSE status
              END,
              completed_at = CASE WHEN status IN ('DIKONFIRMASI', 'BERJALAN') THEN now() ELSE completed_at END,
              updated_at = now()
            WHERE id = ANY($1::uuid[])`,
          [bookingIds]
        );
      }

      await writeAuditLog(
        {
          actorType: "STAFF",
          actorId: staff.id,
          action: "VEHICLE_MADE_AVAILABLE",
          entityType: "vehicle",
          entityId: vehicleId,
          afterState: { released_count: relAll.rowCount ?? 0 },
          ip: getClientIp(req),
          requestId,
        },
        client
      );
      return { released_count: relAll.rowCount ?? 0 };
    });

    return okJson(
      {
        vehicle_id: vehicleId,
        released_count: result.released_count,
        message: "Blok jadwal berhasil dilepas. Kendaraan kini berstatus Tersedia Kembali di katalog.",
      },
      requestId
    );
  }
);
