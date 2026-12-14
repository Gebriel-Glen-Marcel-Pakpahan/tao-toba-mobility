// Pure deterministic pricing & discount engine (PRD BR-01 s.d. BR-06, F1, F8)

export const MAX_RENTAL_DAYS = 5;
export const BASE_DURATION_DAYS = 2;

export type VehicleType = "MOTOR" | "MPV";
export type RentalScheme = "LEPAS_KUNCI" | "DENGAN_SOPIR";
export type MemberTier = "NONE" | "SILVER" | "GOLD";
export type DiscountType =
  | "WEEKLY"
  | "NEW_USER"
  | "REFERRAL_FRIEND"
  | "REFERRAL_GIVER"
  | "GOLD"
  | "SILVER"
  | "LOW_SEASON";

export interface PricingInput {
  vehicleType: VehicleType;
  scheme: RentalScheme;
  rentalDays: number;
  vehicleDailyIdr: number;
  driverDailyIdr: number;
  depositIdr: number;
  memberTier: MemberTier;
  isFirstBooking: boolean;
  promoKind?: "NEW_USER" | "REFERRAL_FRIEND" | "REFERRAL_GIVER" | null;
  isLowSeason?: boolean;
  enableT2Discounts?: boolean;
}

export interface DiscountApplied {
  type: DiscountType;
  percent: number | null;
  baseIdr: number;
  amountIdr: number;
}

export interface PricingResult {
  rentalDays: number;
  vehicleSubtotalIdr: number;
  driverSubtotalIdr: number;
  discount: DiscountApplied | null;
  totalIdr: number;
  depositIdr: number;
  payableIdr: number;
  promoWarning?: "PROMO_NOT_ELIGIBLE";
}

// Tie-break priority from PRD AC-8.1.b
const PRIORITY: Record<DiscountType, number> = {
  WEEKLY: 1,
  NEW_USER: 2,
  REFERRAL_FRIEND: 2,
  REFERRAL_GIVER: 2,
  GOLD: 3,
  SILVER: 4,
  LOW_SEASON: 5,
};

export function diffCalendarDays(startYmd: string, endYmd: string): number {
  const start = Date.parse(`${startYmd}T00:00:00Z`);
  const end = Date.parse(`${endYmd}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end)) return 0;
  return Math.round((end - start) / 86_400_000);
}

export function calculateRentalPrice(input: PricingInput): PricingResult {
  const vehicleSubtotalIdr = input.rentalDays * input.vehicleDailyIdr;
  const driverSubtotalIdr =
    input.scheme === "DENGAN_SOPIR" ? input.rentalDays * input.driverDailyIdr : 0;

  let promoWarning: "PROMO_NOT_ELIGIBLE" | undefined;
  const candidates: DiscountApplied[] = [];

  if (input.enableT2Discounts !== false) {
    // Weekly package: every 7 full days pays 6 (vehicle rate only)
    const freeDays = Math.floor(input.rentalDays / 7);
    if (freeDays > 0) {
      candidates.push({
        type: "WEEKLY",
        percent: null,
        baseIdr: vehicleSubtotalIdr,
        amountIdr: freeDays * input.vehicleDailyIdr,
      });
    }

    if (input.promoKind === "NEW_USER") {
      if (input.isFirstBooking && input.rentalDays >= 2) {
        candidates.push({
          type: "NEW_USER",
          percent: 10,
          baseIdr: vehicleSubtotalIdr,
          amountIdr: Math.round(vehicleSubtotalIdr * 0.1),
        });
      } else {
        promoWarning = "PROMO_NOT_ELIGIBLE";
      }
    } else if (input.promoKind === "REFERRAL_FRIEND") {
      candidates.push({
        type: "REFERRAL_FRIEND",
        percent: 10,
        baseIdr: vehicleSubtotalIdr,
        amountIdr: Math.round(vehicleSubtotalIdr * 0.1),
      });
    } else if (input.promoKind === "REFERRAL_GIVER") {
      candidates.push({
        type: "REFERRAL_GIVER",
        percent: 5,
        baseIdr: vehicleSubtotalIdr,
        amountIdr: Math.round(vehicleSubtotalIdr * 0.05),
      });
    }

    if (input.memberTier === "GOLD") {
      candidates.push({
        type: "GOLD",
        percent: 10,
        baseIdr: vehicleSubtotalIdr,
        amountIdr: Math.round(vehicleSubtotalIdr * 0.1),
      });
    } else if (input.memberTier === "SILVER") {
      candidates.push({
        type: "SILVER",
        percent: 5,
        baseIdr: vehicleSubtotalIdr,
        amountIdr: Math.round(vehicleSubtotalIdr * 0.05),
      });
    }

    if (input.isLowSeason && input.rentalDays > 3) {
      candidates.push({
        type: "LOW_SEASON",
        percent: 10,
        baseIdr: vehicleSubtotalIdr,
        amountIdr: Math.round(vehicleSubtotalIdr * 0.1),
      });
    }
  }

  candidates.sort((a, b) => {
    if (b.amountIdr !== a.amountIdr) return b.amountIdr - a.amountIdr;
    return PRIORITY[a.type] - PRIORITY[b.type];
  });

  const best = candidates[0] ?? null;
  const discountIdr = best ? best.amountIdr : 0;
  const totalIdr = vehicleSubtotalIdr + driverSubtotalIdr - discountIdr;

  return {
    rentalDays: input.rentalDays,
    vehicleSubtotalIdr,
    driverSubtotalIdr,
    discount: best,
    totalIdr,
    depositIdr: input.depositIdr,
    payableIdr: totalIdr + input.depositIdr,
    ...(promoWarning ? { promoWarning } : {}),
  };
}

export interface ExtraDaysBreakdown {
  rentalDays: number;
  maxRentalDays: number;
  perDayIdr: number;
  baseDays: number;
  baseAmountIdr: number;
  extraDaysOver2: number;
  extraAmountOver2Idr: number;
  totalBeforeDiscountIdr: number;
}

export function computeExtraDaysBreakdown(opts: {
  rentalDays: number;
  vehicleDailyIdr: number;
  driverDailyIdr: number;
  scheme: RentalScheme;
}): ExtraDaysBreakdown {
  const days = Math.max(0, Math.trunc(opts.rentalDays));
  const perDayIdr =
    opts.vehicleDailyIdr + (opts.scheme === "DENGAN_SOPIR" ? opts.driverDailyIdr : 0);
  const baseDays = Math.min(days, BASE_DURATION_DAYS);
  const extraDaysOver2 = Math.max(0, days - BASE_DURATION_DAYS);
  return {
    rentalDays: days,
    maxRentalDays: MAX_RENTAL_DAYS,
    perDayIdr,
    baseDays,
    baseAmountIdr: baseDays * perDayIdr,
    extraDaysOver2,
    extraAmountOver2Idr: extraDaysOver2 * perDayIdr,
    totalBeforeDiscountIdr: days * perDayIdr,
  };
}

export interface ReturnPenaltySummary {
  status: "ON_TIME" | "DUE_TODAY" | "LATE";
  remainingMs: number;
  lateMinutes: number;
  billableLateHours: number;
  lateFeeIdr: number;
}

export function calculateReturnPenalty(opts: {
  endAtIso: string;
  nowMs?: number;
  dailyRateIdr: number;
  toleranceMinutes?: number;
}): ReturnPenaltySummary {
  const nowMs = opts.nowMs ?? Date.now();
  const endMs = Date.parse(opts.endAtIso);
  const toleranceMinutes = opts.toleranceMinutes ?? 60;

  if (Number.isNaN(endMs)) {
    return { status: "ON_TIME", remainingMs: 0, lateMinutes: 0, billableLateHours: 0, lateFeeIdr: 0 };
  }

  const diffMs = endMs - nowMs;
  if (diffMs >= 0) {
    const status = diffMs <= 24 * 3_600_000 ? "DUE_TODAY" : "ON_TIME";
    return { status, remainingMs: diffMs, lateMinutes: 0, billableLateHours: 0, lateFeeIdr: 0 };
  }

  const lateMinutes = Math.ceil(Math.abs(diffMs) / 60_000);
  const overToleranceMin = Math.max(0, lateMinutes - toleranceMinutes);
  if (overToleranceMin === 0) {
    return { status: "DUE_TODAY", remainingMs: 0, lateMinutes, billableLateHours: 0, lateFeeIdr: 0 };
  }

  const billableLateHours = Math.ceil(overToleranceMin / 60);
  const fullLateDays = Math.floor(billableLateHours / 24);
  const remHours = billableLateHours % 24;
  const hourlyRate = Math.round(opts.dailyRateIdr * 0.1);
  const remFee = Math.min(opts.dailyRateIdr, remHours * hourlyRate);
  const lateFeeIdr = fullLateDays * opts.dailyRateIdr + remFee;

  return {
    status: "LATE",
    remainingMs: 0,
    lateMinutes,
    billableLateHours,
    lateFeeIdr,
  };
}
