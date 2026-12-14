import { describe, expect, it } from "vitest";
import { calculateCancellationRefund } from "./refund";
import { calculateOrderReconciliation, serializePayoutCsv } from "./reconciliation";
import { assertTransition, canTransition, type BookingStatus } from "./state-machine";
import { ApiError } from "@/lib/errors";

describe("PRD F6 Refund Policy", () => {
  const pickup = new Date("2026-12-24T09:00:00+07:00");

  it("AC-6.1.a: Batal >= 48 jam (73 jam) mengembalikan 100% sewa + 100% deposit", () => {
    const res = calculateCancellationRefund({
      rentalTotalIdr: 1_830_000,
      depositIdr: 1_000_000,
      startAt: pickup,
      cancelledAt: new Date("2026-12-21T08:00:00+07:00"),
    });
    expect(res.rentalRefundIdr).toBe(1_830_000);
    expect(res.depositRefundIdr).toBe(1_000_000);
    expect(res.totalRefundIdr).toBe(2_830_000);
  });

  it("AC-6.1.b: Batal 36 jam sebelum ambil -> refund sewa Rp915.000 + deposit Rp1.000.000 = Rp1.915.000", () => {
    const res = calculateCancellationRefund({
      rentalTotalIdr: 1_830_000,
      depositIdr: 1_000_000,
      startAt: pickup,
      cancelledAt: new Date(pickup.getTime() - 36 * 3_600_000),
    });
    expect(res.rentalRefundIdr).toBe(915_000);
    expect(res.depositRefundIdr).toBe(1_000_000);
    expect(res.totalRefundIdr).toBe(1_915_000);
    expect(res.policyLabel).toBe("50_PERCENT_24_TO_48H");
  });

  it("Batal < 24 jam mengembalikan 0% sewa + 100% deposit", () => {
    const res = calculateCancellationRefund({
      rentalTotalIdr: 300_000,
      depositIdr: 300_000,
      startAt: pickup,
      cancelledAt: new Date(pickup.getTime() - 10 * 3_600_000),
    });
    expect(res.rentalRefundIdr).toBe(0);
    expect(res.depositRefundIdr).toBe(300_000);
    expect(res.totalRefundIdr).toBe(300_000);
  });
});

describe("PRD F10 Monthly Reconciliation", () => {
  it("Contoh PRD F10: MPV sopir 3 hari pengguna baru (360k + 750k + 683.4k + 36.6k = 1.830.000)", () => {
    const r = calculateOrderReconciliation({
      vehicleNormalSubtotalIdr: 1_200_000,
      driverSubtotalIdr: 750_000,
      discountIdr: 120_000,
      partnerSharePct: 30,
      referralRewardPct: 10,
      hasReferralPartner: false,
      gatewayFeeIdr: 36_600,
    });

    expect(r.partnerShareIdr).toBe(360_000);
    expect(r.driverWageIdr).toBe(750_000);
    expect(r.grossBusinessCommissionIdr).toBe(840_000);
    expect(r.businessCommissionAfterDiscountIdr).toBe(720_000);
    expect(r.netBusinessCommissionIdr).toBe(683_400);
    expect(
      r.partnerShareIdr + r.driverWageIdr + r.netBusinessCommissionIdr + r.gatewayFeeIdr
    ).toBe(1_830_000);
  });

  it("CSV ekspor memakai urutan kolom persis PRD 4.5", () => {
    const csv = serializePayoutCsv([
      {
        booking_code: "TTM-261224-7K3Q",
        period: "2027-01",
        recipient_type: "PARTNER",
        recipient_name: "Toba Trans",
        line_kind: "PARTNER_SHARE",
        base_idr: 1_200_000,
        percent: 30,
        amount_idr: 360_000,
        gateway_fee_idr: 36_600,
        status: "PENDING",
      },
    ]);
    const [header, row] = csv.trim().split("\n");
    expect(header).toBe(
      "booking_code,period,recipient_type,recipient_name,line_kind,base_idr,percent,amount_idr,gateway_fee_idr,status"
    );
    expect(row).toContain("TTM-261224-7K3Q,2027-01,PARTNER,Toba Trans,PARTNER_SHARE,1200000,30,360000,36600,PENDING");
  });
});

describe("PRD 4.4 Booking State Machine", () => {
  const validPairs: Array<[BookingStatus, BookingStatus]> = [
    ["DRAFT", "MENUNGGU_VERIFIKASI"],
    ["DRAFT", "KEDALUWARSA"],
    ["MENUNGGU_VERIFIKASI", "MENUNGGU_PEMBAYARAN"],
    ["MENUNGGU_VERIFIKASI", "DOKUMEN_DITOLAK"],
    ["MENUNGGU_VERIFIKASI", "KEDALUWARSA"],
    ["DOKUMEN_DITOLAK", "MENUNGGU_VERIFIKASI"],
    ["DOKUMEN_DITOLAK", "DIBATALKAN"],
    ["MENUNGGU_PEMBAYARAN", "DIBAYAR"],
    ["MENUNGGU_PEMBAYARAN", "KEDALUWARSA"],
    ["MENUNGGU_PEMBAYARAN", "DIBATALKAN"],
    ["DIBAYAR", "DIKONFIRMASI"],
    ["DIKONFIRMASI", "BERJALAN"],
    ["DIKONFIRMASI", "DIBATALKAN"],
    ["BERJALAN", "BERJALAN"],
    ["BERJALAN", "SELESAI"],
    ["DIBATALKAN", "DIREFUND"],
  ];

  it("mengizinkan setiap transisi sah pada tabel PRD 4.4", () => {
    for (const [from, to] of validPairs) {
      expect(canTransition(from, to)).toBe(true);
    }
  });

  it("menolak transisi ilegal (DRAFT -> DIKONFIRMASI, SELESAI -> DIBATALKAN) dengan 409 INVALID_STATE", () => {
    expect(() => assertTransition("DRAFT", "DIKONFIRMASI")).toThrowError(ApiError);
    try {
      assertTransition("SELESAI", "DIBATALKAN");
    } catch (e) {
      expect(e).toBeInstanceOf(ApiError);
      expect((e as ApiError).status).toBe(409);
      expect((e as ApiError).code).toBe("INVALID_STATE");
    }
  });
});
