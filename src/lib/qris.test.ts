import { describe, expect, it } from "vitest";
import {
  MUG1III_MERCHANT_INFO,
  MUG1III_STATIC_QRIS,
  buildDynamicQrisPayload,
  crc16CcittFalse,
} from "./qris";

describe("MUG1III STORE Dynamic QRIS Generator", () => {
  it("verifies static QRIS CRC-16/CCITT-FALSE checksum matches 0FA2", () => {
    const rawWithoutCrc = MUG1III_STATIC_QRIS.slice(0, -4);
    expect(crc16CcittFalse(rawWithoutCrc)).toBe("0FA2");
    expect(MUG1III_STATIC_QRIS.endsWith("63040FA2")).toBe(true);
  });

  it("returns static QRIS when amount is 0 or negative", () => {
    expect(buildDynamicQrisPayload(0)).toBe(MUG1III_STATIC_QRIS);
    expect(buildDynamicQrisPayload(-50000)).toBe(MUG1III_STATIC_QRIS);
  });

  it("injects Tag 54 dynamic amount and recalculates valid CRC-16 checksum", () => {
    // Example: Total booking Rp500.000 (e.g. 2 days Vario Rp200.000 + Deposit Rp300.000)
    const dynamic500k = buildDynamicQrisPayload(500_000);
    expect(dynamic500k.startsWith("000201010212")).toBe(true);
    expect(dynamic500k).toContain("530336054065000005802ID");
    expect(dynamic500k).toContain(`5913${MUG1III_MERCHANT_INFO.merchantName}`);
    expect(dynamic500k).toContain(`0215${MUG1III_MERCHANT_INFO.nmid}`);

    const bodyUpTo6304 = dynamic500k.slice(0, -4);
    const crc = dynamic500k.slice(-4);
    expect(crc16CcittFalse(bodyUpTo6304)).toBe(crc);
  });

  it("handles 7-digit amounts (e.g. MPV + Deposit Rp1.800.000) with 2-digit length prefix 07", () => {
    const dynamic18m = buildDynamicQrisPayload(1_800_000);
    expect(dynamic18m).toContain("5303360540718000005802ID");
    const bodyUpTo6304 = dynamic18m.slice(0, -4);
    const crc = dynamic18m.slice(-4);
    expect(crc16CcittFalse(bodyUpTo6304)).toBe(crc);
  });
});
