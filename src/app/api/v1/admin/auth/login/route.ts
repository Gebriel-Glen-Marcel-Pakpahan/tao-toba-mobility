import { NextRequest } from "next/server";
import { z } from "zod";
import { query } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { decryptAesGcm, verifyPassword, verifyTotpCode } from "@/lib/crypto";
import { issueStaffToken, type StaffRole } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { checkRateLimit, getClientIp, okJson, withApiHandler } from "@/lib/http";

const staffLoginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
  totp_code: z.string().regex(/^\d{6}$/),
});

export const POST = withApiHandler(async (req: NextRequest, _ctx, requestId) => {
  const body = staffLoginSchema.parse(await req.json());
  const ip = getClientIp(req);

  const limited = checkRateLimit({ key: `slogin:${body.email}:${ip}`, limit: 5, windowMs: 15 * 60_000 });
  if (limited) {
    throw new ApiError({ status: 429, code: "RATE_LIMITED", message: "Terlalu banyak percobaan login staf." });
  }

  const res = await query<{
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

  const staff = res.rows[0];
  if (!staff || !staff.is_active || !verifyPassword(body.password, staff.password_hash)) {
    throw new ApiError({ status: 401, code: "UNAUTHORIZED", message: "Kredensial staf salah." });
  }

  if (staff.totp_secret_enc) {
    const secret = decryptAesGcm(staff.totp_secret_enc);
    if (!verifyTotpCode(secret, body.totp_code)) {
      throw new ApiError({ status: 401, code: "UNAUTHORIZED", message: "Kode TOTP 6 digit tidak valid." });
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
});
