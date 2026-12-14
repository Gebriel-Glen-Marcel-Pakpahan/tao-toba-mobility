import { describe, expect, it } from "vitest";
import {
  MAX_RENTAL_DAYS,
  calculateRentalPrice,
  calculateReturnPenalty,
  computeExtraDaysBreakdown,
  diffCalendarDays,
} from "./pricing";
import { computeNextAvailableSlot } from "./maintenance-buffer";

describe("PRD F1 & F8 Pricing Engine", () => {
  it("AC-1.2.a: MPV dengan sopir 3 hari menghasilkan Rp1.950.000 (kendaraan 1.200.000 + sopir 750.000)", () => {
    const days = diffCalendarDays("2026-12-24", "2026-12-27");
    expect(days).toBe(3);

    const res = calculateRentalPrice({
      vehicleType: "MPV",
      scheme: "DENGAN_SOPIR",
      rentalDays: days,
      vehicleDailyIdr: 400_000,
      driverDailyIdr: 250_000,
      depositIdr: 1_000_000,
      memberTier: "NONE",
      isFirstBooking: false,
    });

    expect(res.vehicleSubtotalIdr).toBe(1_200_000);
    expect(res.driverSubtotalIdr).toBe(750_000);
    expect(res.totalIdr).toBe(1_950_000);
    expect(res.payableIdr).toBe(2_950_000);
  });

  it("Vektor 1: Motor 3 hari tanpa kode tanpa member = Rp300.000", () => {
    const res = calculateRentalPrice({
      vehicleType: "MOTOR",
      scheme: "LEPAS_KUNCI",
      rentalDays: 3,
      vehicleDailyIdr: 100_000,
      driverDailyIdr: 0,
      depositIdr: 300_000,
      memberTier: "NONE",
      isFirstBooking: false,
    });
    expect(res.totalIdr).toBe(300_000);
    expect(res.discount).toBeNull();
  });

  it("Vektor 2: Motor 3 hari member Silver (5%) = Rp285.000", () => {
    const res = calculateRentalPrice({
      vehicleType: "MOTOR",
      scheme: "LEPAS_KUNCI",
      rentalDays: 3,
      vehicleDailyIdr: 100_000,
      driverDailyIdr: 0,
      depositIdr: 300_000,
      memberTier: "SILVER",
      isFirstBooking: false,
    });
    expect(res.discount?.type).toBe("SILVER");
    expect(res.discount?.amountIdr).toBe(15_000);
    expect(res.totalIdr).toBe(285_000);
  });

  it("Vektor 3: Motor 3 hari member Gold (10%) = Rp270.000", () => {
    const res = calculateRentalPrice({
      vehicleType: "MOTOR",
      scheme: "LEPAS_KUNCI",
      rentalDays: 3,
      vehicleDailyIdr: 100_000,
      driverDailyIdr: 0,
      depositIdr: 300_000,
      memberTier: "GOLD",
      isFirstBooking: false,
    });
    expect(res.discount?.type).toBe("GOLD");
    expect(res.totalIdr).toBe(270_000);
  });

  it("Vektor 4: Motor 2 hari kode pengguna baru = Rp180.000", () => {
    const res = calculateRentalPrice({
      vehicleType: "MOTOR",
      scheme: "LEPAS_KUNCI",
      rentalDays: 2,
      vehicleDailyIdr: 100_000,
      driverDailyIdr: 0,
      depositIdr: 300_000,
      memberTier: "NONE",
      isFirstBooking: true,
      promoKind: "NEW_USER",
    });
    expect(res.discount?.type).toBe("NEW_USER");
    expect(res.totalIdr).toBe(180_000);
  });

  it("Vektor 5: MPV dengan sopir 3 hari kode pengguna baru = Rp1.830.000 (sopir tidak didiskon)", () => {
    const res = calculateRentalPrice({
      vehicleType: "MPV",
      scheme: "DENGAN_SOPIR",
      rentalDays: 3,
      vehicleDailyIdr: 400_000,
      driverDailyIdr: 250_000,
      depositIdr: 1_000_000,
      memberTier: "NONE",
      isFirstBooking: true,
      promoKind: "NEW_USER",
    });
    expect(res.discount?.amountIdr).toBe(120_000);
    expect(res.totalIdr).toBe(1_830_000);
  });

  it("Vektor 6: Motor 7 hari Gold musim sepi memilih paket mingguan Rp100.000 = Rp600.000", () => {
    const res = calculateRentalPrice({
      vehicleType: "MOTOR",
      scheme: "LEPAS_KUNCI",
      rentalDays: 7,
      vehicleDailyIdr: 100_000,
      driverDailyIdr: 0,
      depositIdr: 300_000,
      memberTier: "GOLD",
      isFirstBooking: false,
      isLowSeason: true,
    });
    expect(res.discount?.type).toBe("WEEKLY");
    expect(res.discount?.amountIdr).toBe(100_000);
    expect(res.totalIdr).toBe(600_000);
  });

  it("Vektor 7: MPV dengan sopir 7 hari paket mingguan = Rp4.150.000", () => {
    const res = calculateRentalPrice({
      vehicleType: "MPV",
      scheme: "DENGAN_SOPIR",
      rentalDays: 7,
      vehicleDailyIdr: 400_000,
      driverDailyIdr: 250_000,
      depositIdr: 1_000_000,
      memberTier: "NONE",
      isFirstBooking: false,
    });
    expect(res.discount?.type).toBe("WEEKLY");
    expect(res.discount?.amountIdr).toBe(400_000);
    expect(res.totalIdr).toBe(4_150_000);
  });

  it("Vektor 8: Motor 1 hari kode pengguna baru -> PROMO_NOT_ELIGIBLE, total Rp100.000", () => {
    const res = calculateRentalPrice({
      vehicleType: "MOTOR",
      scheme: "LEPAS_KUNCI",
      rentalDays: 1,
      vehicleDailyIdr: 100_000,
      driverDailyIdr: 0,
      depositIdr: 300_000,
      memberTier: "NONE",
      isFirstBooking: true,
      promoKind: "NEW_USER",
    });
    expect(res.promoWarning).toBe("PROMO_NOT_ELIGIBLE");
    expect(res.totalIdr).toBe(100_000);
  });

  it("AC-8.1.b: Tie-break Gold 10% vs Low Season 10% memilih Gold", () => {
    const res = calculateRentalPrice({
      vehicleType: "MOTOR",
      scheme: "LEPAS_KUNCI",
      rentalDays: 4,
      vehicleDailyIdr: 100_000,
      driverDailyIdr: 0,
      depositIdr: 300_000,
      memberTier: "GOLD",
      isFirstBooking: false,
      isLowSeason: true,
    });
    expect(res.discount?.type).toBe("GOLD");
  });

  it("enforces MAX_RENTAL_DAYS = 5 and computes extra-day additions beyond 2 days", () => {
    expect(MAX_RENTAL_DAYS).toBe(5);

    const motor2 = computeExtraDaysBreakdown({
      rentalDays: 2,
      vehicleDailyIdr: 100_000,
      driverDailyIdr: 0,
      scheme: "LEPAS_KUNCI",
    });
    expect(motor2.extraDaysOver2).toBe(0);
    expect(motor2.extraAmountOver2Idr).toBe(0);
    expect(motor2.totalBeforeDiscountIdr).toBe(200_000);

    const motor5 = computeExtraDaysBreakdown({
      rentalDays: 5,
      vehicleDailyIdr: 100_000,
      driverDailyIdr: 0,
      scheme: "LEPAS_KUNCI",
    });
    expect(motor5.baseDays).toBe(2);
    expect(motor5.baseAmountIdr).toBe(200_000);
    expect(motor5.extraDaysOver2).toBe(3);
    expect(motor5.extraAmountOver2Idr).toBe(300_000);
    expect(motor5.totalBeforeDiscountIdr).toBe(500_000);

    const mpvSopir4 = computeExtraDaysBreakdown({
      rentalDays: 4,
      vehicleDailyIdr: 400_000,
      driverDailyIdr: 250_000,
      scheme: "DENGAN_SOPIR",
    });
    expect(mpvSopir4.perDayIdr).toBe(650_000);
    expect(mpvSopir4.extraDaysOver2).toBe(2);
    expect(mpvSopir4.extraAmountOver2Idr).toBe(1_300_000);
    expect(mpvSopir4.totalBeforeDiscountIdr).toBe(2_600_000);
  });

  it("calculates return status and late penalty with 60-minute tolerance", () => {
    const endAt = "2026-11-25T09:00:00+07:00";
    const endMs = Date.parse(endAt);

    expect(
      calculateReturnPenalty({ endAtIso: endAt, nowMs: endMs - 30 * 60_000, dailyRateIdr: 100_000 })
    ).toMatchObject({ status: "DUE_TODAY", lateFeeIdr: 0 });

    // 45 minutes late -> still within 60-min grace period
    expect(
      calculateReturnPenalty({ endAtIso: endAt, nowMs: endMs + 45 * 60_000, dailyRateIdr: 100_000 })
    ).toMatchObject({ status: "DUE_TODAY", lateMinutes: 45, lateFeeIdr: 0 });

    // 2 hours 10 min late -> 70 min over grace -> 2 billable hours = 20% daily rate
    expect(
      calculateReturnPenalty({ endAtIso: endAt, nowMs: endMs + 130 * 60_000, dailyRateIdr: 100_000 })
    ).toMatchObject({ status: "LATE", billableLateHours: 2, lateFeeIdr: 20_000 });

    // 14 hours late -> 13 billable hours capped at 100% of 1 daily rate
    expect(
      calculateReturnPenalty({ endAtIso: endAt, nowMs: endMs + 14 * 3_600_000, dailyRateIdr: 400_000 })
    ).toMatchObject({ status: "LATE", billableLateHours: 13, lateFeeIdr: 400_000 });
  });

  it("computes exact next available slot after usage and maintenance without double-counting explicit MAINTENANCE blocks", () => {
    const slot = computeNextAvailableSlot({
      requestedStart: "2026-11-23",
      requestedDays: 2,
      vehicleType: "MOTOR",
      blocks: [
        { kind: "CONFIRMED", start_date: "2026-11-23", end_date: "2026-11-25" },
        { kind: "CONFIRMED", start_date: "2026-11-25", end_date: "2026-11-27" },
        { kind: "MAINTENANCE", start_date: "2026-11-27", end_date: "2026-11-28" },
      ],
    });
    expect(slot.next_start_date).toBe("2026-11-28");
    expect(slot.next_end_date).toBe("2026-11-30");
    expect(slot.maintenance_window?.start_date).toBe("2026-11-27");
    expect(slot.maintenance_window?.end_date).toBe("2026-11-28");
  });
});
