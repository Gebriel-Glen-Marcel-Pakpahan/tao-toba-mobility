import { NextRequest } from "next/server";
import { z } from "zod";
import { query } from "@/lib/db";
import { env } from "@/lib/env";
import { ApiError } from "@/lib/errors";
import { hashPassword, signPayload } from "@/lib/crypto";
import { issueCustomerTokens } from "@/lib/auth";
import { normalizePhoneId } from "@/lib/validation";
import { checkRateLimit, getClientIp, okJson, withApiHandler } from "@/lib/http";

const registerSchema = z.object({
  email: z
    .string()
    .trim()
    .email("Format email tidak valid (contoh: wisatawan@email.com).")
    .max(254, "Email terlalu panjang (maks. 254 karakter)."),
  password: z
    .string()
    .min(10, "Kata sandi minimal 10 karakter.")
    .max(128, "Kata sandi maksimal 128 karakter."),
  full_name: z
    .string()
    .trim()
    .min(3, "Nama lengkap minimal 3 karakter.")
    .max(100, "Nama lengkap maksimal 100 karakter.")
    .regex(
      /^[A-Za-z\s.'-]+$/,
      "Nama hanya boleh berisi huruf, spasi, titik, apostrof, atau tanda hubung (tanpa angka)."
    ),
  phone: z
    .string()
    .transform((v) => normalizePhoneId(v))
    .refine(
      (v) => /^\+628\d{8,11}$/.test(v),
      "Format nomor WhatsApp tidak valid. Gunakan 08... atau +628... (10-13 digit)."
    ),
  birth_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal lahir harus YYYY-MM-DD.")
    .optional(),
});

export const POST = withApiHandler(async (req: NextRequest, _ctx, requestId) => {
  const limited = checkRateLimit({ key: `reg:${getClientIp(req)}`, limit: 5, windowMs: 3_600_000 });
  if (limited) {
    throw new ApiError({
      status: 429,
      code: "RATE_LIMITED",
      message: "Terlalu banyak percobaan pendaftaran. Coba lagi dalam 1 jam.",
    });
  }

  const body = registerSchema.parse(await req.json());

  if (body.birth_date) {
    const ageMs = Date.now() - Date.parse(`${body.birth_date}T00:00:00Z`);
    if (ageMs < 18 * 365.25 * 86_400_000) {
      throw new ApiError({
        status: 422,
        code: "VALIDATION_FAILED",
        message: "Penyewa harus berusia minimal 18 tahun.",
        details: [{ field: "birth_date", issue: "MIN_AGE_18" }],
      });
    }
  }

  const [existsCustomer, existsStaff] = await Promise.all([
    query(`SELECT 1 FROM customers WHERE email = $1`, [body.email]),
    query(`SELECT 1 FROM staff_users WHERE email = $1`, [body.email]),
  ]);

  if ((existsCustomer.rowCount ?? 0) > 0 || (existsStaff.rowCount ?? 0) > 0) {
    throw new ApiError({
      status: 409,
      code: "INVALID_STATE",
      message: "Email ini sudah terdaftar. Silakan masuk atau gunakan email lain.",
      details: [{ field: "email", issue: "ALREADY_EXISTS" }],
    });
  }

  const res = await query<{ id: string; email: string; full_name: string; phone: string }>(
    `INSERT INTO customers (email, password_hash, full_name, phone, birth_date)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, email, full_name, phone`,
    [body.email, hashPassword(body.password), body.full_name, body.phone, body.birth_date ?? null]
  );
  const customer = res.rows[0]!;

  const verifyToken = signPayload(
    { sub: customer.id, typ: "verify_email" },
    env.authTokenSecret(),
    24 * 3600,
    "ev"
  );

  const tokens = issueCustomerTokens(customer);

  return okJson(
    {
      account_type: "CUSTOMER",
      customer_id: customer.id,
      email: customer.email,
      customer: {
        id: customer.id,
        email: customer.email,
        full_name: customer.full_name,
        phone: customer.phone,
        email_verified: false,
        member_tier: "REGULER",
      },
      email_verified: false,
      verification_token_dev: verifyToken,
      access_token: tokens.accessToken,
      refresh_token: tokens.refreshToken,
      expires_in: tokens.expiresInSec,
    },
    requestId,
    201
  );
});
