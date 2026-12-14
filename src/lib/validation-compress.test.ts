import { describe, expect, it } from "vitest";
import {
  normalizePhoneId,
  validateLoginInput,
  validateRegisterInput,
  validateRenterInput,
  extractApiErrors,
} from "./validation";
import {
  compressText,
  decompressText,
  encryptAesGcm,
  decryptAesGcm,
  encryptBufferAesGcm,
  decryptBufferAesGcm,
} from "./crypto";
import { packBuffer, unpackBuffer } from "./storage";
import { formatAccBadge, formatDocType, formatRejectReason, REJECT_REASON_CODES } from "./reject-reasons";
import { computeTimelineSegment, diffDaysYmd, formatShortDateId, shiftMonth } from "./schedule-utils";
import { computeMaintenanceDays, computeNextAvailableSlot } from "@/domain/maintenance-buffer";
import { canTransition } from "@/domain/state-machine";

describe("Customer input validation & Indonesian warnings", () => {
  it("normalizes Indonesian WhatsApp numbers", () => {
    expect(normalizePhoneId("0812-3456-7890")).toBe("+6281234567890");
    expect(normalizePhoneId("6281234567890")).toBe("+6281234567890");
    expect(normalizePhoneId("+6281234567890")).toBe("+6281234567890");
  });

  it("flags every invalid registration field clearly", () => {
    const errs = validateRegisterInput({
      full_name: "Budi123",
      email: "bukan-email",
      phone: "12345",
      birth_date: "2015-01-01",
      password: "short",
      confirmPassword: "other",
    });
    expect(errs.full_name).toBeDefined();
    expect(errs.email).toBeDefined();
    expect(errs.phone).toBeDefined();
    expect(errs.birth_date).toBeDefined();
    expect(errs.password).toBeDefined();
    expect(errs.confirmPassword).toBeDefined();
  });

  it("passes valid registration and renter data", () => {
    const reg = validateRegisterInput({
      full_name: "Budi Santoso",
      email: "budi@example.com",
      phone: "081234567890",
      birth_date: "1995-04-10",
      password: "PasswordToba2026!",
      confirmPassword: "PasswordToba2026!",
    });
    expect(Object.keys(reg)).toHaveLength(0);

    const renter = validateRenterInput({
      full_name: "Budi Santoso",
      phone: "081234567890",
      nik: "1206010101950001",
      birth_date: "1995-04-10",
    });
    expect(Object.keys(renter)).toHaveLength(0);
  });

  it("validates login and TOTP 6-digit requirement", () => {
    const errs = validateLoginInput({
      email: "admin@taotoba.id",
      password: "TobaAdmin2026!",
      requireTotp: true,
      totpCode: "123",
    });
    expect(errs.totp_code).toBeDefined();
  });

  it("maps API error details into human-readable summary & fieldErrors", () => {
    const mapped = extractApiErrors(
      {
        error: {
          message: "Data masukan tidak valid.",
          details: [{ field: "email", issue: "ALREADY_EXISTS" }],
        },
      },
      "Fallback"
    );
    expect(mapped.fieldErrors.email).toContain("sudah terdaftar");
    expect(mapped.summary).toContain("sudah terdaftar");
  });
});

describe("Customer data compression + binary AES-256-GCM storage", () => {
  it("compresses customer payload smaller than raw and legacy base64 encryption and round-trips losslessly", () => {
    // Simulated PNG-like payload with compressible header/scanlines
    const raw = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.alloc(32 * 1024, 0x42),
    ]);

    const legacyEncrypted = encryptBufferAesGcm(Buffer.from(raw.toString("base64"), "utf8"));
    const packedEncrypted = encryptBufferAesGcm(packBuffer(raw));

    expect(packedEncrypted.length).toBeLessThan(raw.length);
    expect(packedEncrypted.length).toBeLessThan(legacyEncrypted.length);

    const restored = unpackBuffer(decryptBufferAesGcm(packedEncrypted), true);
    expect(restored.equals(raw)).toBe(true);

    // Legacy backwards-compatibility check
    const legacyRestored = unpackBuffer(decryptBufferAesGcm(legacyEncrypted), true);
    expect(legacyRestored.equals(raw)).toBe(true);
  });
});

describe("QRIS pay-first workflow & rejection reason formatting", () => {
  it("supports direct confirmation from MENUNGGU_VERIFIKASI and formats payment rejection reasons", () => {
    expect(canTransition("MENUNGGU_VERIFIKASI", "DIKONFIRMASI")).toBe(true);
    expect(REJECT_REASON_CODES).toContain("PAYMENT_NOT_RECEIVED");
    expect(REJECT_REASON_CODES).toContain("AMOUNT_MISMATCH");
    expect(formatRejectReason("PAYMENT_NOT_RECEIVED")).toContain("Uang belum masuk");
    expect(formatDocType("BUKTI_TRANSFER")).toBe("Bukti Transfer QRIS");
    expect(formatAccBadge("DIKONFIRMASI").tone).toBe("ok");
    expect(formatAccBadge("MENUNGGU_VERIFIKASI").tone).toBe("warn");
    expect(formatAccBadge("DOKUMEN_DITOLAK").tone).toBe("bad");
  });
});

describe("Text/JSON Brotli compression before AES-256-GCM & rental schedule math", () => {
  it("compresses long text smaller than raw UTF-8 before encrypting and decrypts losslessly", () => {
    const longText = JSON.stringify({
      notes: "Kondisi motor matic prima, bodi mulus tanpa lecet, helm SNI 2 buah, jas hujan lengkap. ".repeat(12),
      route: "Parapat - Ajibata - Tomok - Tuktuk - Pangururan - Tele",
    });
    const compressed = compressText(longText);
    expect(compressed.length).toBeLessThan(Buffer.byteLength(longText, "utf8") / 3);
    expect(decompressText(compressed)).toBe(longText);

    const encrypted = encryptAesGcm(longText);
    expect(encrypted.length).toBeLessThan(Buffer.byteLength(longText, "utf8") / 2);
    expect(decryptAesGcm(encrypted)).toBe(longText);

    // Short text round-trips without overhead
    const shortNik = "1206010101940001";
    expect(decryptAesGcm(encryptAesGcm(shortNik))).toBe(shortNik);
  });

  it("computes schedule timeline segments and clamps cross-month rental ranges", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(formatShortDateId("2026-12-10")).toBe("10 Des 2026");
    expect(diffDaysYmd("2026-12-10", "2026-12-12")).toBe(2);

    const seg = computeTimelineSegment({
      startDate: "2026-12-10",
      endDate: "2026-12-12",
      monthStart: "2026-12-01",
      monthEndExclusive: "2027-01-01",
      daysInMonth: 31,
    });
    expect(seg).toEqual({ leftPct: 29.03, widthPct: 6.45 });

    // Range spanning Nov 29 -> Dec 3 clamped into Dec 1..3
    const clamped = computeTimelineSegment({
      startDate: "2026-11-29",
      endDate: "2026-12-03",
      monthStart: "2026-12-01",
      monthEndExclusive: "2027-01-01",
      daysInMonth: 31,
    });
    expect(clamped).toEqual({ leftPct: 0, widthPct: 6.45 });
  });

  it("applies 1-2 day post-return maintenance buffer depending on usage and finds next bookable slot", () => {
    expect(computeMaintenanceDays({ rentalDays: 2, vehicleType: "MOTOR" })).toBe(1);
    expect(computeMaintenanceDays({ rentalDays: 4, vehicleType: "MOTOR" })).toBe(2);
    expect(computeMaintenanceDays({ rentalDays: 3, vehicleType: "MPV" })).toBe(2);
    expect(computeMaintenanceDays({ rentalDays: 1, vehicleType: "MOTOR", hasDamage: true })).toBe(2);

    // 2-day motor rental (20 Nov - 22 Nov) -> 1-day maintenance (22 Nov - 23 Nov) -> next slot starts 23 Nov
    const shortSlot = computeNextAvailableSlot({
      requestedStart: "2026-11-20",
      requestedDays: 2,
      vehicleType: "MOTOR",
      blocks: [{ kind: "CONFIRMED", start_date: "2026-11-20", end_date: "2026-11-22" }],
    });
    expect(shortSlot.maintenance_window?.days).toBe(1);
    expect(shortSlot.maintenance_window?.start_date).toBe("2026-11-22");
    expect(shortSlot.maintenance_window?.end_date).toBe("2026-11-23");
    expect(shortSlot.next_start_date).toBe("2026-11-23");
    expect(shortSlot.next_end_date).toBe("2026-11-25");

    // 5-day motor rental (20 Nov - 25 Nov) -> 2-day maintenance (25 Nov - 27 Nov) -> next slot starts 27 Nov
    const longSlot = computeNextAvailableSlot({
      requestedStart: "2026-11-20",
      requestedDays: 2,
      vehicleType: "MOTOR",
      blocks: [{ kind: "CONFIRMED", start_date: "2026-11-20", end_date: "2026-11-25" }],
    });
    expect(longSlot.maintenance_window?.days).toBe(2);
    expect(longSlot.next_start_date).toBe("2026-11-27");
    expect(longSlot.next_end_date).toBe("2026-11-29");
  });
});
