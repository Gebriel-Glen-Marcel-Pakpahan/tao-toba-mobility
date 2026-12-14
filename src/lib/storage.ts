import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import zlib from "node:zlib";
import { env } from "./env";
import { query } from "./db";
import { ApiError } from "./errors";
import {
  encryptBufferAesGcm,
  decryptBufferAesGcm,
  sha256Hex,
  signPayload,
  verifySignedPayload,
} from "./crypto";

const MAX_BYTES = 5 * 1024 * 1024;
const JPEG_MAGIC = Buffer.from([0xff, 0xd8, 0xff]);
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const COMP_MAGIC = Buffer.from("TTMZ", "ascii");
const EICAR_SIGNATURE = "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*";

export function packBuffer(raw: Buffer): Buffer {
  const compressed = zlib.brotliCompressSync(raw, {
    params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 6 },
  });
  if (compressed.length < raw.length) {
    return Buffer.concat([COMP_MAGIC, Buffer.from([1]), compressed]);
  }
  return Buffer.concat([COMP_MAGIC, Buffer.from([0]), raw]);
}

export function unpackBuffer(data: Buffer, wasEncrypted: boolean): Buffer {
  if (data.length >= 5 && data.subarray(0, 4).equals(COMP_MAGIC)) {
    const mode = data[4];
    const body = data.subarray(5);
    return mode === 1 ? zlib.brotliDecompressSync(body) : body;
  }
  return wasEncrypted ? Buffer.from(data.toString("utf8"), "base64") : data;
}

export function detectImageMime(buf: Buffer): "image/jpeg" | "image/png" | null {
  if (buf.length >= 3 && buf.subarray(0, 3).equals(JPEG_MAGIC)) return "image/jpeg";
  if (buf.length >= 8 && buf.subarray(0, 8).equals(PNG_MAGIC)) return "image/png";
  return null;
}

export async function savePrivateImage(opts: {
  folder: "identity" | "handovers" | "signatures";
  buffer: Buffer;
  encrypt?: boolean;
  maxBytes?: number;
}): Promise<{ storageKey: string; sha256: string; mimeType: "image/jpeg" | "image/png"; sizeBytes: number }> {
  const limit = opts.maxBytes ?? MAX_BYTES;
  if (opts.buffer.length === 0) {
    throw new ApiError({ status: 400, code: "UPLOAD_INCOMPLETE", message: "Berkas kosong atau terputus." });
  }
  if (opts.buffer.length > limit) {
    throw new ApiError({
      status: 413,
      code: "PAYLOAD_TOO_LARGE",
      message: `Ukuran berkas melebihi batas ${Math.round(limit / 1024 / 1024)} MB.`,
    });
  }
  if (opts.buffer.toString("latin1").includes(EICAR_SIGNATURE)) {
    throw new ApiError({
      status: 422,
      code: "FILE_REJECTED",
      message: "Berkas ditolak oleh pemindai keamanan.",
    });
  }
  const mimeType = detectImageMime(opts.buffer);
  if (!mimeType) {
    throw new ApiError({
      status: 415,
      code: "UNSUPPORTED_MEDIA_TYPE",
      message: "Hanya gambar JPEG atau PNG yang diizinkan.",
    });
  }

  const ext = mimeType === "image/png" ? "png" : "jpg";
  const fileName = `${crypto.randomUUID()}.${opts.encrypt ? `${ext}.enc` : ext}`;
  const storageKey = `${opts.folder}/${fileName}`;

  const packed = packBuffer(opts.buffer);
  const toWrite = opts.encrypt ? encryptBufferAesGcm(packed) : packed;

  // Persist encrypted & compressed bytes in PostgreSQL so uploads survive stateless serverless hosting (Vercel / Netlify)
  await query(
    `INSERT INTO private_files (storage_key, mime_type, data)
     VALUES ($1, $2, $3)
     ON CONFLICT (storage_key) DO UPDATE SET mime_type = EXCLUDED.mime_type, data = EXCLUDED.data`,
    [storageKey, mimeType, toWrite]
  );

  return {
    storageKey,
    sha256: sha256Hex(opts.buffer),
    mimeType,
    sizeBytes: toWrite.length,
  };
}

export async function readPrivateImage(storageKey: string): Promise<{ buffer: Buffer; mimeType: string }> {
  const safeRel = path.normalize(storageKey).replace(/^(\.\.(\/|\\|$))+/, "").replace(/\\/g, "/");
  const encrypted = safeRel.endsWith(".enc");

  const dbRes = await query<{ mime_type: string; data: Buffer }>(
    `SELECT mime_type, data FROM private_files WHERE storage_key = $1`,
    [safeRel]
  );

  let raw: Buffer;
  let mimeType = safeRel.includes(".png") ? "image/png" : "image/jpeg";
  if (dbRes.rows[0]) {
    raw = dbRes.rows[0].data;
    mimeType = dbRes.rows[0].mime_type;
  } else {
    // Fallback for legacy files written to local ./storage before serverless migration
    const fullPath = path.join(env.storageDir(), safeRel);
    raw = await fs.readFile(fullPath);
  }

  const plain = encrypted ? decryptBufferAesGcm(raw) : raw;
  const buffer = unpackBuffer(plain, encrypted);
  return { buffer, mimeType };
}

export async function deletePrivateFile(storageKey: string): Promise<void> {
  const safeRel = path.normalize(storageKey).replace(/^(\.\.(\/|\\|$))+/, "").replace(/\\/g, "/");
  await query(`DELETE FROM private_files WHERE storage_key = $1`, [safeRel]).catch(() => undefined);
  const fullPath = path.join(env.storageDir(), safeRel);
  await fs.unlink(fullPath).catch(() => undefined);
}

export function createSignedFileUrl(storageKey: string, docId: string, staffId: string): string {
  const token = signPayload(
    { storageKey, docId, staffId },
    env.staffTokenSecret(),
    300,
    "furl"
  );
  return `${env.appBaseUrl()}/api/v1/admin/documents/${docId}/url?download_token=${encodeURIComponent(token)}`;
}

export function verifySignedFileToken(token: string): { storageKey: string; docId: string; staffId: string } | null {
  const res = verifySignedPayload<{ storageKey: string; docId: string; staffId: string }>(
    token,
    env.staffTokenSecret(),
    "furl"
  );
  if (!res.ok) return null;
  return res.data;
}
