import crypto from "node:crypto";
import zlib from "node:zlib";
import { env } from "./env";

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const BROTLI_MAGIC = Buffer.from([0x54, 0x54, 0x4d, 0x54, 0x01]); // "TTMT\x01"

// Node 26 built-in argon2id satisfies PRD F2 without C++ addon builds
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const derived = crypto.argon2Sync("argon2id", {
    message: password,
    nonce: salt,
    parallelism: 1,
    tagLength: 32,
    memory: 16384,
    passes: 2,
  });
  return `argon2id$16384$2$1$${salt.toString("base64url")}$${derived.toString("base64url")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "argon2id") return false;
  const memory = Number(parts[1]);
  const passes = Number(parts[2]);
  const parallelism = Number(parts[3]);
  const salt = Buffer.from(parts[4]!, "base64url");
  const expected = Buffer.from(parts[5]!, "base64url");
  const actual = crypto.argon2Sync("argon2id", {
    message: password,
    nonce: salt,
    parallelism,
    tagLength: expected.length,
    memory,
    passes,
  });
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

function getEncryptionKey(): Buffer {
  const key = Buffer.from(env.encryptionKeyHex(), "hex");
  if (key.length !== 32) {
    throw new Error("APP_ENCRYPTION_KEY must be 32 bytes (64 hex chars)");
  }
  return key;
}

export function encryptBufferAesGcm(plain: Buffer): Buffer {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]);
}

export function decryptBufferAesGcm(payload: Buffer): Buffer {
  const iv = payload.subarray(0, 12);
  const tag = payload.subarray(12, 28);
  const ciphertext = payload.subarray(28);
  const decipher = crypto.createDecipheriv("aes-256-gcm", getEncryptionKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

export function compressText(text: string): Buffer {
  const raw = Buffer.from(text, "utf8");
  if (raw.length < 48) return raw;
  const compressed = zlib.brotliCompressSync(raw, {
    params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 6 },
  });
  if (compressed.length + BROTLI_MAGIC.length < raw.length) {
    return Buffer.concat([BROTLI_MAGIC, compressed]);
  }
  return raw;
}

export function decompressText(buf: Buffer): string {
  if (buf.length > BROTLI_MAGIC.length && buf.subarray(0, BROTLI_MAGIC.length).equals(BROTLI_MAGIC)) {
    return zlib.brotliDecompressSync(buf.subarray(BROTLI_MAGIC.length)).toString("utf8");
  }
  return buf.toString("utf8");
}

export function encryptAesGcm(plaintext: string): Buffer {
  return encryptBufferAesGcm(compressText(plaintext));
}

export function decryptAesGcm(payload: Buffer): string {
  return decompressText(decryptBufferAesGcm(payload));
}

export function maskNik(nik: string): string {
  const last4 = nik.slice(-4);
  return `************${last4}`;
}

export function signPayload<T extends Record<string, unknown>>(
  payload: T,
  secret: string,
  expiresInSeconds: number,
  prefix = "tk"
): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const body = Buffer.from(
    JSON.stringify({ ...payload, iat: nowSec, exp: nowSec + expiresInSeconds }),
    "utf8"
  ).toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(body).digest("base64url");
  return `${prefix}_${body}.${sig}`;
}

export function verifySignedPayload<T extends Record<string, unknown>>(
  token: string,
  secret: string,
  prefix = "tk"
): { ok: true; data: T & { iat: number; exp: number } } | { ok: false; reason: "INVALID" | "EXPIRED" } {
  const expectedPrefix = `${prefix}_`;
  if (!token.startsWith(expectedPrefix)) return { ok: false, reason: "INVALID" };
  const raw = token.slice(expectedPrefix.length);
  const dot = raw.indexOf(".");
  if (dot === -1) return { ok: false, reason: "INVALID" };
  const body = raw.slice(0, dot);
  const sig = raw.slice(dot + 1);
  const expectedSig = crypto.createHmac("sha256", secret).update(body).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, reason: "INVALID" };
  }
  try {
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as T & {
      iat: number;
      exp: number;
    };
    if (typeof parsed.exp !== "number" || Math.floor(Date.now() / 1000) > parsed.exp) {
      return { ok: false, reason: "EXPIRED" };
    }
    return { ok: true, data: parsed };
  } catch {
    return { ok: false, reason: "INVALID" };
  }
}

export function generateBookingCode(startDateYmd: string): string {
  const clean = startDateYmd.replace(/-/g, "").slice(2, 8);
  const bytes = crypto.randomBytes(4);
  let suffix = "";
  for (let i = 0; i < 4; i++) {
    suffix += CROCKFORD[bytes[i]! % CROCKFORD.length];
  }
  return `TTM-${clean}-${suffix}`;
}

export function generateVoucherToken(): string {
  return crypto.randomBytes(16).toString("hex");
}

export function signVoucherQr(bookingCode: string, token: string): string {
  const mac = crypto
    .createHmac("sha256", env.voucherHmacSecret())
    .update(`${bookingCode}:${token}`)
    .digest("hex")
    .slice(0, 16);
  return `TTM1:${bookingCode}:${token}:${mac}`;
}

export function verifyVoucherQr(qrPayload: string): { bookingCode: string; token: string } | null {
  const parts = qrPayload.split(":");
  if (parts.length !== 4 || parts[0] !== "TTM1") return null;
  const bookingCode = parts[1]!;
  const token = parts[2]!;
  const mac = parts[3]!;
  const expected = crypto
    .createHmac("sha256", env.voucherHmacSecret())
    .update(`${bookingCode}:${token}`)
    .digest("hex")
    .slice(0, 16);
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return { bookingCode, token };
}

export function sha256Hex(data: Buffer | string): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}

export function generateTotpSecret(): string {
  const bytes = crypto.randomBytes(20);
  let bits = "";
  for (const b of bytes) bits += b.toString(2).padStart(8, "0");
  let out = "";
  for (let i = 0; i < bits.length; i += 5) {
    out += BASE32_ALPHABET[parseInt(bits.slice(i, i + 5).padEnd(5, "0"), 2)];
  }
  return out;
}

function decodeBase32(base32: string): Buffer {
  const cleaned = base32.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = "";
  for (const ch of cleaned) {
    bits += BASE32_ALPHABET.indexOf(ch).toString(2).padStart(5, "0");
  }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    bytes.push(parseInt(bits.slice(i, i + 8), 2));
  }
  return Buffer.from(bytes);
}

export function generateTotpCode(secretBase32: string, stepOffset = 0): string {
  const key = decodeBase32(secretBase32);
  const counter = Math.floor(Date.now() / 1000 / 30) + stepOffset;
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac("sha1", key).update(buf).digest();
  const offset = hmac[hmac.length - 1]! & 0x0f;
  const binary =
    ((hmac[offset]! & 0x7f) << 24) |
    ((hmac[offset + 1]! & 0xff) << 16) |
    ((hmac[offset + 2]! & 0xff) << 8) |
    (hmac[offset + 3]! & 0xff);
  return String(binary % 1_000_000).padStart(6, "0");
}

export function verifyTotpCode(secretBase32: string, code: string): boolean {
  if (!/^\d{6}$/.test(code)) return false;
  for (const offset of [-1, 0, 1]) {
    const expected = generateTotpCode(secretBase32, offset);
    if (crypto.timingSafeEqual(Buffer.from(code), Buffer.from(expected))) return true;
  }
  return false;
}

export function buildOtpAuthUri(
  email: string,
  secretBase32: string,
  issuer = "Tao Toba Mobility"
): string {
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(email)}`;
  const params = new URLSearchParams({
    secret: secretBase32,
    issuer,
    algorithm: "SHA1",
    digits: "6",
    period: "30",
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}
