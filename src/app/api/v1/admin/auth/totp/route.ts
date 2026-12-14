import { NextRequest } from "next/server";
import QRCode from "qrcode";
import { z } from "zod";
import { requireStaff } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import {
  buildOtpAuthUri,
  encryptAesGcm,
  generateTotpSecret,
  hashPassword,
  signPayload,
  verifyPassword,
  verifySignedPayload,
  verifyTotpCode,
} from "@/lib/crypto";
import { query } from "@/lib/db";
import { env } from "@/lib/env";
import { ApiError } from "@/lib/errors";
import { getClientIp, okJson, withApiHandler } from "@/lib/http";

const bodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("init"),
  }),
  z.object({
    action: z.literal("confirm"),
    setup_token: z.string().min(10),
    totp_code: z.string().trim().regex(/^\d{6}$/, "Kode TOTP harus tepat 6 digit angka."),
  }),
  z.object({
    action: z.literal("change_password"),
    current_password: z.string().min(1, "Kata sandi saat ini wajib diisi."),
    new_password: z.string().min(10, "Kata sandi baru minimal 10 karakter."),
  }),
]);

export const POST = withApiHandler(async (req: NextRequest, _ctx, requestId) => {
  const staff = await requireStaff(
    req,
    ["SUPER_ADMIN", "ADMIN_OPS", "FIELD_STAFF", "FINANCE"],
    requestId
  );
  const body = bodySchema.parse(await req.json());
  const ip = getClientIp(req);

  if (body.action === "init") {
    const secret = generateTotpSecret();
    const otpauthUri = buildOtpAuthUri(staff.email, secret);
    const qrDataUrl = await QRCode.toDataURL(otpauthUri, {
      width: 260,
      margin: 2,
      errorCorrectionLevel: "M",
    });
    const setupToken = signPayload(
      { sub: staff.id, secret, typ: "totp_setup" },
      env.staffTokenSecret(),
      10 * 60,
      "ts"
    );

    return okJson(
      {
        email: staff.email,
        issuer: "Tao Toba Mobility",
        manual_key: secret,
        otpauth_uri: otpauthUri,
        qr_data_url: qrDataUrl,
        setup_token: setupToken,
        expires_in_sec: 600,
      },
      requestId
    );
  }

  if (body.action === "confirm") {
    const verified = verifySignedPayload<{ sub: string; secret: string; typ: string }>(
      body.setup_token,
      env.staffTokenSecret(),
      "ts"
    );
    if (!verified.ok || verified.data.typ !== "totp_setup" || verified.data.sub !== staff.id) {
      throw new ApiError({
        status: 400,
        code: "VALIDATION_FAILED",
        message: "Sesi pemasangan QR sudah kedaluwarsa. Buat QR baru lalu pindai ulang.",
      });
    }

    if (!verifyTotpCode(verified.data.secret, body.totp_code)) {
      throw new ApiError({
        status: 400,
        code: "VALIDATION_FAILED",
        message: "Kode 6 digit dari Authenticator belum cocok. Pastikan jam HP otomatis (sinkron NTP).",
      });
    }

    await query(`UPDATE staff_users SET totp_secret_enc = $1 WHERE id = $2`, [
      encryptAesGcm(verified.data.secret),
      staff.id,
    ]);

    await writeAuditLog({
      actorType: "STAFF",
      actorId: staff.id,
      action: "STAFF_TOTP_ROTATED",
      entityType: "staff_user",
      entityId: staff.id,
      ip,
      requestId,
    });

    return okJson({ rotated: true, message: "Authenticator TOTP baru aktif dan tersimpan terenkripsi." }, requestId);
  }

  const rowRes = await query<{ password_hash: string }>(
    `SELECT password_hash FROM staff_users WHERE id = $1`,
    [staff.id]
  );
  const row = rowRes.rows[0];
  if (!row || !verifyPassword(body.current_password, row.password_hash)) {
    throw new ApiError({
      status: 401,
      code: "UNAUTHORIZED",
      message: "Kata sandi saat ini tidak cocok.",
    });
  }

  await query(`UPDATE staff_users SET password_hash = $1 WHERE id = $2`, [
    hashPassword(body.new_password),
    staff.id,
  ]);

  await writeAuditLog({
    actorType: "STAFF",
    actorId: staff.id,
    action: "STAFF_PASSWORD_CHANGED",
    entityType: "staff_user",
    entityId: staff.id,
    ip,
    requestId,
  });

  return okJson({ changed: true, message: "Kata sandi admin berhasil diperbarui." }, requestId);
});
