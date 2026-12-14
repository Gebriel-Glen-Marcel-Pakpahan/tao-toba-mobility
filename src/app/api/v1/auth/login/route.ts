import { NextRequest } from "next/server";
import { z } from "zod";
import { query } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { decryptAesGcm, generateTotpCode, verifyPassword, verifyTotpCode } from "@/lib/crypto";
import { issueCustomerTokens, issueStaffToken, type StaffRole } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { checkRateLimit, getClientIp, okJson, withApiHandler } from "@/lib/http";

const loginSchema = z.object({
  email: z.string().trim().email("Format email tidak valid (contoh: nama@email.com)."),
  password: z.string().min(1, "Kata sandi wajib diisi."),
  totp_code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Kode TOTP harus tepat 6 digit angka.")
    .optional(),
});

export const POST = withApiHandler(async (req: NextRequest, _ctx, requestId) => {
  const body = loginSchema.parse(await req.json());
  const ip = getClientIp(req);
  const key = `login:${body.email.toLowerCase()}:${ip}`;
  const limited = checkRateLimit({ key, limit: 10, windowMs: 15 * 60_000 });
  if (limited) {
    throw new ApiError({
      status: 429,
      code: "RATE_LIMITED",
      message: "Terlalu banyak percobaan masuk. Coba lagi dalam 15 menit.",
    });
  }

  const staffRes = await query<{
    id: string;
    email: string;
    full_name: string;
    role: StaffRole;
    password_hash: string;
    totp_secret_enc: Buffer | null;
    is_active: boolean;
  }>(
    `SELECT id, email, full_name, role, password_hash, totp_secret_enc, is_active
       FROM staff_users WHERE email = $1`,
    [body.email]
  );

  const staff = staffRes.rows[0];
  if (staff) {
    if (!staff.is_active || !verifyPassword(body.password, staff.password_hash)) {
      throw new ApiError({
        status: 401,
        code: "UNAUTHORIZED",
        message: "Email atau kata sandi salah.",
      });
    }

    if (staff.totp_secret_enc) {
      const secret = decryptAesGcm(staff.totp_secret_enc);
      if (!body.totp_code) {
        const allowDevTotp =
          process.env.NODE_ENV !== "production" && process.env.ENABLE_DEV_TOTP === "true";
        return okJson(
          {
            account_type: "STAFF" as const,
            requires_totp: true,
            message: "Akun admin terverifikasi. Masukkan kode authenticator 6 digit angka (TOTP) untuk melanjutkan.",
            ...(allowDevTotp ? { dev_totp_code: generateTotpCode(secret) } : {}),
          },
          requestId
        );
      }
      if (!verifyTotpCode(secret, body.totp_code)) {
        throw new ApiError({
          status: 401,
          code: "UNAUTHORIZED",
          message: "Kode TOTP 6 digit tidak valid atau sudah kedaluwarsa.",
          details: [{ field: "totp_code", issue: "Kode TOTP 6 digit tidak valid." }],
        });
      }
    }

    await query(`UPDATE staff_users SET last_login_at = now() WHERE id = $1`, [staff.id]);
    const token = issueStaffToken({ id: staff.id, email: staff.email, role: staff.role });
    await writeAuditLog({
      actorType: "STAFF",
      actorId: staff.id,
      action: "STAFF_LOGIN",
      entityType: "staff_user",
      entityId: staff.id,
      ip,
      requestId,
    });

    return okJson(
      {
        account_type: "STAFF" as const,
        requires_totp: false,
        staff: {
          id: staff.id,
          email: staff.email,
          full_name: staff.full_name,
          role: staff.role,
        },
        access_token: token.accessToken,
        expires_in: token.expiresInSec,
      },
      requestId
    );
  }

  const res = await query<{
    id: string;
    email: string;
    full_name: string;
    phone: string;
    password_hash: string;
    email_verified_at: string | null;
    member_tier: string;
    status: string;
  }>(
    `SELECT id, email, full_name, phone, password_hash, email_verified_at, member_tier, status
       FROM customers WHERE email = $1`,
    [body.email]
  );

  const row = res.rows[0];
  if (!row) {
    throw new ApiError({
      status: 404,
      code: "NOT_FOUND",
      message: "Email belum terdaftar. Silakan pilih tab 'Daftar Baru' untuk membuat akun pelanggan.",
      details: [{ field: "email", issue: "Email belum terdaftar. Silakan daftar akun baru terlebih dahulu." }],
    });
  }
  if (row.status !== "ACTIVE") {
    throw new ApiError({
      status: 403,
      code: "FORBIDDEN",
      message: "Akun ini sedang dinonaktifkan. Hubungi admin untuk bantuan.",
    });
  }
  if (!verifyPassword(body.password, row.password_hash)) {
    throw new ApiError({
      status: 401,
      code: "UNAUTHORIZED",
      message: "Kata sandi yang Anda masukkan belum sesuai. Periksa kembali huruf besar/kecil kata sandi Anda.",
      details: [{ field: "password", issue: "Kata sandi belum sesuai." }],
    });
  }

  const tokens = issueCustomerTokens({ id: row.id, email: row.email });
  return okJson(
    {
      account_type: "CUSTOMER" as const,
      requires_totp: false,
      customer: {
        id: row.id,
        email: row.email,
        full_name: row.full_name,
        phone: row.phone,
        email_verified: Boolean(row.email_verified_at),
        member_tier: row.member_tier,
      },
      access_token: tokens.accessToken,
      refresh_token: tokens.refreshToken,
      expires_in: tokens.expiresInSec,
    },
    requestId
  );
});
