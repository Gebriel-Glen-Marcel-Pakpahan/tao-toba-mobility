import { NextRequest } from "next/server";
import { z } from "zod";
import { query } from "@/lib/db";
import { checkRateLimit, getClientIp, pagedJson, withApiHandler } from "@/lib/http";
import { ApiError } from "@/lib/errors";

const querySchema = z.object({
  type: z.enum(["MOTOR", "MPV"]).optional(),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  scheme: z.enum(["LEPAS_KUNCI", "DENGAN_SOPIR"]).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

function defaultTomorrowRange(): { start: string; end: string } {
  const now = new Date();
  const wibMs = now.getTime() + 7 * 3_600_000;
  const tomorrow = new Date(wibMs + 86_400_000);
  const dayAfter = new Date(wibMs + 2 * 86_400_000);
  return {
    start: tomorrow.toISOString().slice(0, 10),
    end: dayAfter.toISOString().slice(0, 10),
  };
}

export const GET = withApiHandler(async (req: NextRequest, _ctx, requestId) => {
  const limited = checkRateLimit({ key: `pub:${getClientIp(req)}`, limit: 120, windowMs: 60_000 });
  if (limited) {
    throw new ApiError({ status: 429, code: "RATE_LIMITED", message: "Terlalu banyak permintaan." });
  }

  const raw = Object.fromEntries(req.nextUrl.searchParams.entries());
  const parsed = querySchema.parse(raw);

  const fallback = defaultTomorrowRange();
  const startDate = parsed.start_date ?? fallback.start;
  const endDate = parsed.end_date ?? fallback.end;

  if (endDate <= startDate) {
    throw new ApiError({
      status: 400,
      code: "VALIDATION_FAILED",
      message: "Tanggal kembali harus setelah tanggal pinjam",
      details: [{ field: "end_date", issue: "MUST_BE_AFTER_START_DATE" }],
    });
  }

  const effectiveType = parsed.scheme === "DENGAN_SOPIR" ? "MPV" : parsed.type;

  const res = await query<{
    id: string;
    type: "MOTOR" | "MPV";
    name: string;
    plate_no: string;
    seats: number;
    engine_cc: number | null;
    transmission: string | null;
    photo_keys: string[];
    daily_rate_idr: string;
    driver_daily_idr: string;
    deposit_idr: string;
    partner_name: string;
    available: boolean;
  }>(
    `SELECT
        v.id, v.type, v.name, v.plate_no, v.seats, v.engine_cc, v.transmission, v.photo_keys,
        r.vehicle_daily_idr AS daily_rate_idr,
        r.driver_daily_idr,
        r.deposit_idr,
        p.name AS partner_name,
        NOT EXISTS (
          SELECT 1 FROM availability_blocks ab
           WHERE ab.vehicle_id = v.id
             AND ab.released_at IS NULL
             AND (ab.kind <> 'HOLD' OR ab.expires_at > now())
             AND ab.period && daterange($1::date, $2::date, '[)')
        ) AS available
       FROM vehicles v
       JOIN partners p ON p.id = v.partner_id
       JOIN LATERAL (
         SELECT vehicle_daily_idr, driver_daily_idr, deposit_idr
           FROM vehicle_rates vr
          WHERE vr.vehicle_id = v.id AND vr.valid_during @> $1::date
          ORDER BY vr.created_at DESC
          LIMIT 1
       ) r ON true
      WHERE v.status = 'ACTIVE'
        AND ($3::text IS NULL OR v.type = $3)
      ORDER BY v.type ASC, v.name ASC
      LIMIT $4`,
    [startDate, endDate, effectiveType ?? null, parsed.limit]
  );

  const items = res.rows.map((row) => ({
    id: row.id,
    type: row.type,
    name: row.name,
    seats: row.seats,
    engine_cc: row.engine_cc,
    transmission: row.transmission,
    partner_name: row.partner_name,
    photos: row.photo_keys,
    available: row.available,
    daily_rate_idr: Number(row.daily_rate_idr),
    driver_daily_idr: Number(row.driver_daily_idr),
    deposit_idr: Number(row.deposit_idr),
  }));

  return pagedJson(items, requestId, { limit: parsed.limit, next_cursor: null });
});
