import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { ApiError, jsonError } from "./errors";
import { query } from "./db";
import { sha256Hex } from "./crypto";

const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

interface RateBucket {
  count: number;
  resetAt: number;
}

const rateStore = new Map<string, RateBucket>();

export function checkRateLimit(opts: {
  key: string;
  limit: number;
  windowMs: number;
}): { retryAfterSec: number } | null {
  const now = Date.now();
  const existing = rateStore.get(opts.key);
  if (!existing || existing.resetAt <= now) {
    rateStore.set(opts.key, { count: 1, resetAt: now + opts.windowMs });
    return null;
  }
  existing.count += 1;
  if (existing.count > opts.limit) {
    return { retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)) };
  }
  return null;
}

export function resetRateLimitsForTest(): void {
  rateStore.clear();
}

export function getClientIp(req: NextRequest): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0]!.trim();
  return req.headers.get("x-real-ip") ?? "127.0.0.1";
}

export function formatWibIso(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  const wib = new Date(d.getTime() + 7 * 60 * 60 * 1000);
  return wib.toISOString().replace("Z", "+07:00").replace(/\.\d{3}/, "");
}

export function formatIdr(amount: number | bigint): string {
  const n = typeof amount === "bigint" ? Number(amount) : amount;
  const sign = n < 0 ? "-" : "";
  const formatted = Math.abs(Math.trunc(n))
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${sign}Rp${formatted}`;
}

export function okJson<T>(data: T, requestId: string, status = 200): NextResponse {
  return NextResponse.json(
    { data },
    { status, headers: { "X-Request-Id": requestId } }
  );
}

export function pagedJson<T>(
  data: T[],
  requestId: string,
  page: { limit: number; next_cursor: string | null }
): NextResponse {
  return NextResponse.json(
    { data, page },
    { status: 200, headers: { "X-Request-Id": requestId } }
  );
}

export async function withIdempotency<T>(opts: {
  req: NextRequest;
  scopeId: string;
  rawBody: string;
  requestId: string;
  run: () => Promise<{ status: number; body: T }>;
}): Promise<NextResponse> {
  const idemKey = opts.req.headers.get("idempotency-key")?.trim();
  if (!idemKey || !UUID_V4_RE.test(idemKey)) {
    throw new ApiError({
      status: 400,
      code: "VALIDATION_FAILED",
      message: "Header Idempotency-Key (UUID v4) wajib disertakan.",
      details: [{ field: "Idempotency-Key", issue: "INVALID_UUID_V4" }],
    });
  }

  const requestHash = sha256Hex(`${opts.req.nextUrl.pathname}:${opts.rawBody}`);
  const existing = await query<{
    request_hash: string;
    response_status: number;
    response_body: unknown;
  }>(
    `SELECT request_hash, response_status, response_body
       FROM idempotency_keys
      WHERE scope_id = $1 AND idem_key = $2 AND expires_at > now()`,
    [opts.scopeId, idemKey]
  );

  if (existing.rows[0]) {
    if (existing.rows[0].request_hash !== requestHash) {
      throw new ApiError({
        status: 409,
        code: "INVALID_STATE",
        message: "Idempotency-Key sudah dipakai untuk permintaan berbeda.",
      });
    }
    return NextResponse.json(existing.rows[0].response_body, {
      status: existing.rows[0].response_status,
      headers: { "X-Request-Id": opts.requestId },
    });
  }

  const result = await opts.run();
  const payload = { data: result.body };

  await query(
    `INSERT INTO idempotency_keys (scope_id, idem_key, request_hash, response_status, response_body, expires_at)
     VALUES ($1, $2, $3, $4, $5::jsonb, now() + interval '24 hours')
     ON CONFLICT (scope_id, idem_key) DO NOTHING`,
    [opts.scopeId, idemKey, requestHash, result.status, JSON.stringify(payload)]
  );

  return NextResponse.json(payload, {
    status: result.status,
    headers: { "X-Request-Id": opts.requestId },
  });
}

export function withApiHandler<C = unknown>(
  handler: (req: NextRequest, ctx: C, requestId: string) => Promise<NextResponse>
): (req: NextRequest, ctx: C) => Promise<NextResponse> {
  return async (req: NextRequest, ctx: C) => {
    const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
    try {
      return await handler(req, ctx, requestId);
    } catch (err) {
      if (err instanceof ApiError) {
        return jsonError(err, requestId);
      }
      if (err instanceof ZodError) {
        const details = err.issues.map((i) => ({
          field: i.path.join(".") || undefined,
          issue: i.message,
        }));
        const firstIssue = details[0]?.issue;
        return jsonError(
          new ApiError({
            status: 422,
            code: "VALIDATION_FAILED",
            message: firstIssue
              ? `Periksa kembali data Anda: ${firstIssue}`
              : "Data masukan tidak valid.",
            details,
          }),
          requestId
        );
      }
      const pgCode = (err as { code?: string })?.code;
      if (pgCode === "23P01") {
        return jsonError(
          new ApiError({
            status: 409,
            code: "VEHICLE_UNAVAILABLE",
            message: "Kendaraan tidak tersedia pada rentang tanggal tersebut.",
            details: [{ field: "vehicle_id", issue: "BLOCKED" }],
          }),
          requestId
        );
      }
      if (pgCode === "23505") {
        return jsonError(
          new ApiError({
            status: 409,
            code: "INVALID_STATE",
            message: "Data duplikat terdeteksi.",
          }),
          requestId
        );
      }
      process.stderr.write(
        JSON.stringify({ level: "error", request_id: requestId, err: String(err) }) + "\n"
      );
      return jsonError(
        new ApiError({
          status: 500,
          code: "INTERNAL_ERROR",
          message: "Terjadi kesalahan internal pada server.",
        }),
        requestId
      );
    }
  };
}
