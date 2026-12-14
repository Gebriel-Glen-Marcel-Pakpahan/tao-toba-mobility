import { NextRequest } from "next/server";
import { z } from "zod";
import { query } from "@/lib/db";
import { env } from "@/lib/env";
import { ApiError } from "@/lib/errors";
import { signPayload } from "@/lib/crypto";
import { checkRateLimit, formatWibIso, getClientIp, okJson, withApiHandler } from "@/lib/http";
import {
  MAX_RENTAL_DAYS,
  calculateRentalPrice,
  computeExtraDaysBreakdown,
  diffCalendarDays,
} from "@/domain/pricing";
import { computeMaintenanceDays } from "@/domain/maintenance-buffer";

const quoteSchema = z.object({
  vehicle_id: z.string().uuid(),
  scheme: z.enum(["LEPAS_KUNCI", "DENGAN_SOPIR"]),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  pickup_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  promo_code: z.string().trim().min(4).max(12).optional(),
});

export const POST = withApiHandler(async (req: NextRequest, _ctx, requestId) => {
  const limited = checkRateLimit({ key: `quote:${getClientIp(req)}`, limit: 30, windowMs: 60_000 });
  if (limited) {
    throw new ApiError({ status: 429, code: "RATE_LIMITED", message: "Terlalu banyak permintaan kalkulasi." });
  }

  const body = quoteSchema.parse(await req.json());
  const rentalDays = diffCalendarDays(body.start_date, body.end_date);

  if (rentalDays < 1) {
    throw new ApiError({
      status: 400,
      code: "VALIDATION_FAILED",
      message: "Tanggal kembali harus setelah tanggal pinjam",
      details: [{ field: "end_date", issue: "MUST_BE_AFTER_START_DATE" }],
    });
  }
  if (rentalDays > MAX_RENTAL_DAYS) {
    throw new ApiError({
      status: 400,
      code: "VALIDATION_FAILED",
      message: `Durasi peminjaman maksimal ${MAX_RENTAL_DAYS} hari.`,
      details: [{ field: "end_date", issue: "MAX_5_DAYS" }],
    });
  }

  const todayWib = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
  if (body.start_date < todayWib) {
    throw new ApiError({
      status: 400,
      code: "VALIDATION_FAILED",
      message: "Tanggal pinjam tidak boleh sebelum hari ini.",
      details: [{ field: "start_date", issue: "PAST_DATE" }],
    });
  }

  const startAtWib = new Date(`${body.start_date}T${body.pickup_time}:00+07:00`);

  const maxFutureMs = 180 * 86_400_000;
  if (startAtWib.getTime() > Date.now() + maxFutureMs) {
    throw new ApiError({
      status: 400,
      code: "VALIDATION_FAILED",
      message: "Pemesanan paling jauh 180 hari ke depan.",
      details: [{ field: "start_date", issue: "MAX_180_DAYS_AHEAD" }],
    });
  }

  const vRes = await query<{
    id: string;
    type: "MOTOR" | "MPV";
    name: string;
    status: string;
    vehicle_daily_idr: string;
    driver_daily_idr: string;
    deposit_idr: string;
    is_blocked: boolean;
  }>(
    `SELECT v.id, v.type, v.name, v.status,
            r.vehicle_daily_idr, r.driver_daily_idr, r.deposit_idr,
            EXISTS (
              SELECT 1 FROM availability_blocks ab
               WHERE ab.vehicle_id = v.id
                 AND ab.released_at IS NULL
                 AND (ab.kind <> 'HOLD' OR ab.expires_at > now())
                 AND ab.period && daterange($2::date, $3::date, '[)')
            ) AS is_blocked
       FROM vehicles v
       JOIN LATERAL (
         SELECT vehicle_daily_idr, driver_daily_idr, deposit_idr
           FROM vehicle_rates vr
          WHERE vr.vehicle_id = v.id AND vr.valid_during @> $2::date
          ORDER BY vr.created_at DESC
          LIMIT 1
       ) r ON true
      WHERE v.id = $1::uuid`,
    [body.vehicle_id, body.start_date, body.end_date]
  );

  const vehicle = vRes.rows[0];
  if (!vehicle || vehicle.status !== "ACTIVE") {
    throw new ApiError({ status: 404, code: "NOT_FOUND", message: "Kendaraan tidak ditemukan atau tidak aktif." });
  }

  if (body.scheme === "DENGAN_SOPIR" && vehicle.type !== "MPV") {
    throw new ApiError({
      status: 400,
      code: "VALIDATION_FAILED",
      message: "Skema dengan sopir hanya tersedia untuk kendaraan MPV.",
      details: [{ field: "scheme", issue: "DRIVER_ONLY_FOR_MPV" }],
    });
  }

  if (vehicle.is_blocked) {
    const alts = await query<{ id: string; name: string; daily_rate_idr: string }>(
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
      [vehicle.type, body.start_date, body.end_date, vehicle.id]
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

  const dailyRate = Number(vehicle.vehicle_daily_idr);
  const driverDaily = Number(vehicle.driver_daily_idr);
  const depositIdr = Number(vehicle.deposit_idr);

  const promoKind =
    body.promo_code?.toUpperCase() === "PENGGUNABARU" ? "NEW_USER" : null;

  const pricing = calculateRentalPrice({
    vehicleType: vehicle.type,
    scheme: body.scheme,
    rentalDays,
    vehicleDailyIdr: dailyRate,
    driverDailyIdr: driverDaily,
    depositIdr,
    memberTier: "NONE",
    isFirstBooking: true,
    promoKind,
    enableT2Discounts: Boolean(promoKind),
  });

  const expiresAt = new Date(Date.now() + 15 * 60 * 1000);
  const quoteToken = signPayload(
    {
      v: 1,
      vid: vehicle.id,
      scheme: body.scheme,
      sd: body.start_date,
      ed: body.end_date,
      pt: body.pickup_time,
      days: rentalDays,
      vsub: pricing.vehicleSubtotalIdr,
      dsub: pricing.driverSubtotalIdr,
      discType: pricing.discount?.type ?? null,
      discIdr: pricing.discount?.amountIdr ?? 0,
      tot: pricing.totalIdr,
      dep: pricing.depositIdr,
      daily: dailyRate,
      ddaily: driverDaily,
      promo: body.promo_code?.toUpperCase() ?? null,
    },
    env.quoteTokenSecret(),
    15 * 60,
    "qt"
  );

  const lines: Array<{ code: string; label: string; unit_idr: number; qty: number; amount_idr: number }> = [
    {
      code: "VEHICLE",
      label: `${vehicle.name} x ${rentalDays} hari`,
      unit_idr: dailyRate,
      qty: rentalDays,
      amount_idr: pricing.vehicleSubtotalIdr,
    },
  ];
  if (body.scheme === "DENGAN_SOPIR") {
    lines.push({
      code: "DRIVER",
      label: `Sopir x ${rentalDays} hari`,
      unit_idr: driverDaily,
      qty: rentalDays,
      amount_idr: pricing.driverSubtotalIdr,
    });
  }

  const extraBreakdown = computeExtraDaysBreakdown({
    rentalDays,
    vehicleDailyIdr: dailyRate,
    driverDailyIdr: driverDaily,
    scheme: body.scheme,
  });
  const postReturnMaintenanceDays = computeMaintenanceDays({
    rentalDays,
    vehicleType: vehicle.type,
  });

  return okJson(
    {
      quote_token: quoteToken,
      expires_at: formatWibIso(expiresAt),
      rental_days: rentalDays,
      max_rental_days: MAX_RENTAL_DAYS,
      post_return_maintenance_days: postReturnMaintenanceDays,
      extra_days_breakdown: {
        base_days: extraBreakdown.baseDays,
        base_amount_idr: extraBreakdown.baseAmountIdr,
        extra_days_over_2: extraBreakdown.extraDaysOver2,
        extra_amount_over_2_idr: extraBreakdown.extraAmountOver2Idr,
        per_day_idr: extraBreakdown.perDayIdr,
      },
      lines,
      discount: pricing.discount
        ? {
            type: pricing.discount.type,
            percent: pricing.discount.percent,
            base_idr: pricing.discount.baseIdr,
            amount_idr: pricing.discount.amountIdr,
          }
        : null,
      total_idr: pricing.totalIdr,
      deposit_idr: pricing.depositIdr,
      payable_idr: pricing.payableIdr,
    },
    requestId
  );
});
