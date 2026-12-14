import { describe, expect, it } from "vitest";
import {
  buildOtpAuthUri,
  decryptAesGcm,
  encryptAesGcm,
  generateBookingCode,
  generateTotpCode,
  generateTotpSecret,
  hashPassword,
  maskNik,
  signPayload,
  signVoucherQr,
  verifyPassword,
  verifySignedPayload,
  verifyTotpCode,
  verifyVoucherQr,
} from "./crypto";
import { FakeGateway } from "./gateway";

describe("Security, Crypto & Gateway Verification", () => {
  it("argon2id password hash & verify works natively on Node 26", () => {
    const hashed = hashPassword("TobaSecure2026!");
    expect(hashed.startsWith("argon2id$")).toBe(true);
    expect(verifyPassword("TobaSecure2026!", hashed)).toBe(true);
    expect(verifyPassword("wrong-pass", hashed)).toBe(false);
  });

  it("AES-256-GCM encrypts & decrypts NIK and masks to ************1234", () => {
    const nik = "1206010101901234";
    const enc = encryptAesGcm(nik);
    expect(enc.toString("utf8")).not.toContain(nik);
    expect(decryptAesGcm(enc)).toBe(nik);
    expect(maskNik(nik)).toBe("************1234");
  });

  it("signed token rejects tampered or expired payloads", () => {
    const tk = signPayload({ vid: "v1" }, "secret-key", 60, "qt");
    const ok = verifySignedPayload<{ vid: string }>(tk, "secret-key", "qt");
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.data.vid).toBe("v1");

    const tampered = tk.slice(0, -2) + "xx";
    expect(verifySignedPayload(tampered, "secret-key", "qt").ok).toBe(false);

    const expired = signPayload({ vid: "v1" }, "secret-key", -10, "qt");
    const expRes = verifySignedPayload(expired, "secret-key", "qt");
    expect(expRes.ok).toBe(false);
    if (!expRes.ok) expect(expRes.reason).toBe("EXPIRED");
  });

  it("booking code follows TTM-YYMMDD-XXXX and QR HMAC validates integrity", () => {
    const code = generateBookingCode("2026-12-24");
    expect(code).toMatch(/^TTM-261224-[0-9A-HJKMNP-TV-Z]{4}$/);
    const qr = signVoucherQr(code, "deadbeef1234");
    expect(verifyVoucherQr(qr)).toEqual({ bookingCode: code, token: "deadbeef1234" });
    expect(verifyVoucherQr(qr + "0")).toBeNull();
  });

  it("RFC 6238 TOTP verifies generated 6-digit code and builds otpauth URI", () => {
    const secret = generateTotpSecret();
    const code = generateTotpCode(secret);
    expect(code).toMatch(/^\d{6}$/);
    expect(verifyTotpCode(secret, code)).toBe(true);
    expect(verifyTotpCode(secret, "000000")).toBe(code === "000000");

    const uri = buildOtpAuthUri("superadmin@taotoba.id", secret);
    expect(uri).toContain("otpauth://totp/Tao%20Toba%20Mobility:superadmin%40taotoba.id?");
    expect(uri).toContain(`secret=${secret}`);
    expect(uri).toContain("issuer=Tao+Toba+Mobility");
  });

  it("FakeGateway verifies HMAC webhook signature and rejects stale timestamps (> 5m)", () => {
    const gw = new FakeGateway();
    const body = JSON.stringify({ event_id: "evt_1", type: "payment.paid" });
    const now = Math.floor(Date.now() / 1000);
    const sig = gw.signWebhookForTest(body, now);
    expect(gw.verifyWebhookSignature(body, sig, String(now))).toBe(true);

    const stale = now - 600;
    const staleSig = gw.signWebhookForTest(body, stale);
    expect(gw.verifyWebhookSignature(body, staleSig, String(stale))).toBe(false);
  });
});
