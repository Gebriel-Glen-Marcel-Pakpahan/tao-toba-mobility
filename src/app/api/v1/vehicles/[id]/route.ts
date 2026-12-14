import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { checkRateLimit, getClientIp, okJson, withApiHandler } from "@/lib/http";
import { ApiError } from "@/lib/errors";
import { computeNextAvailableSlot } from "@/domain/maintenance-buffer";

export const GET = withApiHandler(
  async (req: NextRequest, ctx: { params: Promise<{ id: string }> }, requestId) => {
    const limited = checkRateLimit({ key: `pub:${getClientIp(req)}`, limit: 120, windowMs: 60_000 });
    if (limited) {
      throw new ApiError({ status: 429, code: "RATE_LIMITED", message: "Terlalu banyak permintaan." });
    }

    const { id } = await ctx.params;
    const res = await query<{
      id: string;
      type: "MOTOR" | "MPV";
      name: string;
      seats: number;
      engine_cc: number | null;
      transmission: string | null;
      photo_keys: string[];
      status: string;
      partner_name: string;
      daily_rate_idr: string;
      driver_daily_idr: string;
      deposit_idr: string;
    }>(
      `SELECT v.id, v.type, v.name, v.seats, v.engine_cc, v.transmission, v.photo_keys, v.status,
              p.name AS partner_name,
              r.vehicle_daily_idr AS daily_rate_idr, r.driver_daily_idr, r.deposit_idr
         FROM vehicles v
         JOIN partners p ON p.id = v.partner_id
         LEFT JOIN LATERAL (
           SELECT vehicle_daily_idr, driver_daily_idr, deposit_idr
             FROM vehicle_rates vr
            WHERE vr.vehicle_id = v.id AND vr.valid_during @> CURRENT_DATE
            LIMIT 1
         ) r ON true
        WHERE v.id = $1::uuid`,
      [id]
    );

    const row = res.rows[0];
    if (!row) {
      throw new ApiError({ status: 404, code: "NOT_FOUND", message: "Kendaraan tidak ditemukan." });
    }

    const [blocksRes, ratingRes] = await Promise.all([
      query<{
        id: string;
        kind: "HOLD" | "CONFIRMED" | "MAINTENANCE";
        start_date: string;
        end_date: string;
      }>(
        `SELECT id, kind, lower(period)::text AS start_date, upper(period)::text AS end_date
           FROM availability_blocks
          WHERE vehicle_id = $1::uuid
            AND released_at IS NULL
            AND (kind <> 'HOLD' OR expires_at > now())
            AND upper(period) >= CURRENT_DATE
          ORDER BY lower(period) ASC
          LIMIT 20`,
        [row.id]
      ),
      query<{ avg_score: string | null; total_reviews: string }>(
        `SELECT ROUND(AVG(r.vehicle_score)::numeric, 1)::text AS avg_score,
                COUNT(*)::text AS total_reviews
           FROM ratings r
           JOIN bookings b ON b.id = r.booking_id
          WHERE b.vehicle_id = $1::uuid AND r.moderation_status = 'APPROVED'`,
        [row.id]
      ),
    ]);

    const facilities =
      row.type === "MOTOR"
        ? ["2 Helm SNI", "Jas Hujan", "Kotak P3K", "Kunci Ganda", "STNK Aktif"]
        : ["AC Double Blower", "Audio & Charger USB", "Kotak P3K", "Bagasi Keluarga", "STNK Aktif"];

    const routeNote =
      row.type === "MOTOR"
        ? (row.engine_cc ?? 110) >= 125
          ? "Bertenaga untuk keliling Samosir, tanjakan Pangururan, hingga Menara Pandang Tele."
          : "Irit dan lincah untuk jalur Parapat, Ajibata, Tomok, dan Tuktuk Siadong."
        : "Nyaman untuk rombongan keluarga lintas Parapat, Balige, Bukit Holbung, dan Tele (lepas kunci atau dengan sopir lokal).";

    const ratingRow = ratingRes.rows[0];
    const nowWib = new Date(Date.now() + 7 * 3_600_000);
    const tomorrowYmd = new Date(nowWib.getTime() + 86_400_000).toISOString().slice(0, 10);
    const reqStartParam = req.nextUrl.searchParams.get("start_date");
    const reqStart = reqStartParam && /^\d{4}-\d{2}-\d{2}$/.test(reqStartParam) ? reqStartParam : tomorrowYmd;
    const reqDays = Math.min(30, Math.max(1, Number(req.nextUrl.searchParams.get("days") ?? 1)));

    const nextAvailable = computeNextAvailableSlot({
      requestedStart: reqStart,
      requestedDays: reqDays,
      vehicleType: row.type,
      blocks: blocksRes.rows,
    });
    const reqEnd = new Date(Date.parse(`${reqStart}T00:00:00Z`) + reqDays * 86_400_000)
      .toISOString()
      .slice(0, 10);
    const availableForRequested = !blocksRes.rows.some(
      (b) => b.start_date < reqEnd && b.end_date > reqStart
    );

    return okJson(
      {
        id: row.id,
        type: row.type,
        name: row.name,
        seats: row.seats,
        engine_cc: row.engine_cc,
        transmission: row.transmission,
        partner_name: row.partner_name,
        status: row.status,
        photos: row.photo_keys,
        daily_rate_idr: Number(row.daily_rate_idr ?? 0),
        driver_daily_idr: Number(row.driver_daily_idr ?? 0),
        deposit_idr: Number(row.deposit_idr ?? 0),
        required_sim: row.type === "MOTOR" ? "SIM C" : "SIM A",
        fuel_policy: "BBM ditanggung penyewa, dikembalikan minimal setara level awal",
        route_recommendation: routeNote,
        facilities,
        rating_avg: ratingRow?.avg_score ? Number(ratingRow.avg_score) : null,
        rating_count: Number(ratingRow?.total_reviews ?? 0),
        available_for_requested: availableForRequested,
        upcoming_blocks: blocksRes.rows,
        next_available: nextAvailable,
      },
      requestId
    );
  }
);
