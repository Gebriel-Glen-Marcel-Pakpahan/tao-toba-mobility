import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { env } from "@/lib/env";
import { verifySignedPayload } from "@/lib/crypto";
import { okJson, withApiHandler } from "@/lib/http";

function resolveMonthWindow(monthParam: string | null): {
  month: string;
  monthStart: string;
  monthEndExclusive: string;
  daysInMonth: number;
} {
  const nowWib = new Date(Date.now() + 7 * 3_600_000);
  const fallback = nowWib.toISOString().slice(0, 7);
  const month = monthParam && /^\d{4}-\d{2}$/.test(monthParam) ? monthParam : fallback;
  const [yStr, mStr] = month.split("-");
  const year = Number(yStr);
  const m = Number(mStr);
  const daysInMonth = new Date(Date.UTC(year, m, 0)).getUTCDate();
  const nextYear = m === 12 ? year + 1 : year;
  const nextMonth = m === 12 ? 1 : m + 1;
  return {
    month,
    monthStart: `${year}-${String(m).padStart(2, "0")}-01`,
    monthEndExclusive: `${nextYear}-${String(nextMonth).padStart(2, "0")}-01`,
    daysInMonth,
  };
}

export const GET = withApiHandler(async (req: NextRequest, _ctx, requestId) => {
  const sp = req.nextUrl.searchParams;
  const typeParam = sp.get("type")?.toUpperCase();
  const typeFilter = typeParam === "MOTOR" || typeParam === "MPV" ? typeParam : null;
  const win = resolveMonthWindow(sp.get("month"));

  // Include operational booking metadata only when caller passes a valid staff Bearer token
  let isStaff = false;
  const authHeader = req.headers.get("authorization");
  if (sp.get("scope") === "admin" && authHeader?.startsWith("Bearer ")) {
    const verified = verifySignedPayload(authHeader.slice(7).trim(), env.staffTokenSecret(), "st");
    if (verified.ok) isStaff = true;
  }

  const vehiclesRes = await query<{
    id: string;
    type: "MOTOR" | "MPV";
    name: string;
    plate_no: string;
    seats: number;
    engine_cc: number | null;
    partner_name: string;
    daily_rate_idr: string;
  }>(
    `SELECT v.id, v.type, v.name, v.plate_no, v.seats, v.engine_cc, p.name AS partner_name,
            r.vehicle_daily_idr AS daily_rate_idr
       FROM vehicles v
       JOIN partners p ON p.id = v.partner_id
       JOIN LATERAL (
         SELECT vehicle_daily_idr
           FROM vehicle_rates vr
          WHERE vr.vehicle_id = v.id
          ORDER BY vr.created_at DESC
          LIMIT 1
       ) r ON true
      WHERE v.status = 'ACTIVE'
        AND ($1::text IS NULL OR v.type = $1)
      ORDER BY v.type ASC, v.name ASC`,
    [typeFilter]
  );

  const blocksRes = await query<{
    id: string;
    vehicle_id: string;
    kind: "HOLD" | "CONFIRMED" | "MAINTENANCE";
    start_date: string;
    end_date: string;
    expires_at: string | null;
    booking_code: string | null;
    booking_status: string | null;
    customer_name: string | null;
    pickup_point: string | null;
    scheme: string | null;
  }>(
    `SELECT ab.id, ab.vehicle_id, ab.kind,
            lower(ab.period)::text AS start_date,
            upper(ab.period)::text AS end_date,
            ab.expires_at::text,
            b.code AS booking_code,
            b.status AS booking_status,
            c.full_name AS customer_name,
            b.pickup_point,
            b.scheme
       FROM availability_blocks ab
       LEFT JOIN bookings b ON b.id = ab.booking_id
       LEFT JOIN customers c ON c.id = b.customer_id
      WHERE ab.released_at IS NULL
        AND (ab.kind <> 'HOLD' OR ab.expires_at > now())
        AND ab.period && daterange($1::date, $2::date, '[)')
      ORDER BY lower(ab.period) ASC`,
    [win.monthStart, win.monthEndExclusive]
  );

  const blocksByVehicle = new Map<string, Array<Record<string, unknown>>>();
  for (const row of blocksRes.rows) {
    const list = blocksByVehicle.get(row.vehicle_id) ?? [];
    list.push({
      id: row.id,
      kind: row.kind,
      start_date: row.start_date,
      end_date: row.end_date,
      ...(isStaff
        ? {
            booking_code: row.booking_code,
            booking_status: row.booking_status,
            customer_name: row.customer_name,
            pickup_point: row.pickup_point,
            scheme: row.scheme,
          }
        : {}),
    });
    blocksByVehicle.set(row.vehicle_id, list);
  }

  return okJson(
    {
      month: win.month,
      month_start: win.monthStart,
      month_end_exclusive: win.monthEndExclusive,
      days_in_month: win.daysInMonth,
      vehicles: vehiclesRes.rows.map((v) => ({
        id: v.id,
        type: v.type,
        name: v.name,
        plate_no: isStaff ? v.plate_no : undefined,
        seats: v.seats,
        engine_cc: v.engine_cc,
        partner_name: v.partner_name,
        daily_rate_idr: Number(v.daily_rate_idr),
        blocks: blocksByVehicle.get(v.id) ?? [],
      })),
    },
    requestId
  );
});
