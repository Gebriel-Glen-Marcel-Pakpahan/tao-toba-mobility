// Dynamic EMVCo QRIS generator based on MUG1III STORE official static QRIS
// Merchant: MUG1III STORE | NMID: ID1025401397498 | TID: A01 | Acquirer: 93600915 (DANA)

export const MUG1III_STATIC_QRIS =
  "00020101021126570011ID.DANA.WWW011893600915387109409302098710940930303UMI51440014ID.CO.QRIS.WWW0215ID10254013974980303UMI5204654053033605802ID5913MUG1III STORE6015Kab. Humbang Ha61052245763040FA2";

export const MUG1III_MERCHANT_INFO = {
  merchantName: "MUG1III STORE",
  nmid: "ID1025401397498",
  terminalId: "A01",
  printedBy: "93600915",
  city: "Kab. Humbang Hasundutan",
  postalCode: "22457",
} as const;

/**
 * Computes CRC-16/CCITT-FALSE (polynomial 0x1021, initial value 0xFFFF)
 * required by EMVCo MPM QR Code Tag 63.
 */
export function crc16CcittFalse(input: string): string {
  let crc = 0xffff;
  for (let i = 0; i < input.length; i++) {
    crc ^= input.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/**
 * Converts the static MUG1III STORE QRIS payload into a Dynamic QRIS payload
 * with Tag 54 (Transaction Amount in IDR) and recalculated Tag 63 CRC-16 checksum.
 */
export function buildDynamicQrisPayload(
  amountIdr: number,
  baseStaticQris: string = MUG1III_STATIC_QRIS
): string {
  const cleanAmount = Math.trunc(amountIdr);
  if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
    return baseStaticQris;
  }

  const withoutCrc = baseStaticQris.replace(/6304[0-9A-Fa-f]{4}$/, "");
  const dynamicHeader = withoutCrc.replace(/^000201010211/, "000201010212");
  const withoutExistingTag54 = dynamicHeader.replace(/530336054\d{2}\d+5802ID/, "53033605802ID");

  const amountStr = String(cleanAmount);
  const amountLen = String(amountStr.length).padStart(2, "0");
  const tag54 = `54${amountLen}${amountStr}`;

  const countryTag = "5802ID";
  const countryIdx = withoutExistingTag54.indexOf(countryTag);
  if (countryIdx === -1) {
    throw new Error("Invalid QRIS payload: missing 5802ID country code tag");
  }

  const payloadWithoutCrcValue =
    withoutExistingTag54.slice(0, countryIdx) +
    tag54 +
    withoutExistingTag54.slice(countryIdx) +
    "6304";

  const crc = crc16CcittFalse(payloadWithoutCrcValue);
  return `${payloadWithoutCrcValue}${crc}`;
}
