import { NextRequest } from "next/server";
import { env } from "./env";
import { ApiError } from "./errors";
import { signPayload, verifySignedPayload } from "./crypto";
import { query } from "./db";
import { writeAuditLog } from "./audit";
import { getClientIp } from "./http";

export type StaffRole = "SUPER_ADMIN" | "ADMIN_OPS" | "FIELD_STAFF" | "FINANCE";

export interface CustomerSession {
  id: string;
  email: string;
  memberTier: "NONE" | "SILVER" | "GOLD";
  emailVerified: boolean;
}

export interface StaffSession {
  id: string;
  email: string;
  fullName: string;
  role: StaffRole;
}

export function issueCustomerTokens(customer: { id: string; email: string }) {
  const accessToken = signPayload(
    { sub: customer.id, email: customer.email, typ: "access" },
    env.authTokenSecret(),
    24 * 60 * 60,
    "ca"
  );
  const refreshToken = signPayload(
    { sub: customer.id, email: customer.email, typ: "refresh" },
    env.authTokenSecret(),
    7 * 24 * 60 * 60,
    "cr"
  );
  return { accessToken, refreshToken, expiresInSec: 24 * 60 * 60 };
}

export function issueStaffToken(staff: { id: string; email: string; role: StaffRole }) {
  const accessToken = signPayload(
    { sub: staff.id, email: staff.email, role: staff.role, typ: "staff" },
    env.staffTokenSecret(),
    8 * 60 * 60,
    "st"
  );
  return { accessToken, expiresInSec: 8 * 60 * 60 };
}

function readBearer(req: NextRequest): string | null {
  const auth = req.headers.get("authorization");
  if (!auth?.startsWith("Bearer ")) return null;
  return auth.slice(7).trim();
}

export async function requireCustomer(
  req: NextRequest,
  opts?: { requireVerifiedEmail?: boolean }
): Promise<CustomerSession> {
  const token = readBearer(req);
  if (!token) {
    throw new ApiError({ status: 401, code: "UNAUTHORIZED", message: "Autentikasi diperlukan." });
  }
  const verified = verifySignedPayload<{ sub: string; email: string; typ: string }>(
    token,
    env.authTokenSecret(),
    "ca"
  );
  if (!verified.ok || verified.data.typ !== "access") {
    throw new ApiError({ status: 401, code: "UNAUTHORIZED", message: "Token tidak valid atau kedaluwarsa." });
  }

  const res = await query<{
    id: string;
    email: string;
    member_tier: "NONE" | "SILVER" | "GOLD";
    email_verified_at: string | null;
    status: string;
  }>(
    `SELECT id, email, member_tier, email_verified_at, status
       FROM customers WHERE id = $1`,
    [verified.data.sub]
  );

  const row = res.rows[0];
  if (!row || row.status !== "ACTIVE") {
    throw new ApiError({ status: 401, code: "UNAUTHORIZED", message: "Akun tidak aktif." });
  }

  const emailVerified = Boolean(row.email_verified_at);
  if (opts?.requireVerifiedEmail && !emailVerified) {
    throw new ApiError({
      status: 403,
      code: "EMAIL_NOT_VERIFIED",
      message: "Verifikasi email terlebih dahulu sebelum memesan.",
    });
  }

  return {
    id: row.id,
    email: row.email,
    memberTier: row.member_tier,
    emailVerified,
  };
}

export async function requireStaff(
  req: NextRequest,
  allowedRoles: readonly StaffRole[],
  requestId?: string
): Promise<StaffSession> {
  const token = readBearer(req);
  if (!token) {
    throw new ApiError({ status: 401, code: "UNAUTHORIZED", message: "Autentikasi staf diperlukan." });
  }
  const verified = verifySignedPayload<{ sub: string; email: string; role: StaffRole; typ: string }>(
    token,
    env.staffTokenSecret(),
    "st"
  );
  if (!verified.ok || verified.data.typ !== "staff") {
    throw new ApiError({ status: 401, code: "UNAUTHORIZED", message: "Sesi staf tidak valid atau kedaluwarsa." });
  }

  const res = await query<{
    id: string;
    email: string;
    full_name: string;
    role: StaffRole;
    is_active: boolean;
  }>(
    `SELECT id, email, full_name, role, is_active FROM staff_users WHERE id = $1`,
    [verified.data.sub]
  );

  const row = res.rows[0];
  if (!row || !row.is_active) {
    throw new ApiError({ status: 401, code: "UNAUTHORIZED", message: "Akun staf dinonaktifkan." });
  }

  const permitted = row.role === "SUPER_ADMIN" || allowedRoles.includes(row.role);
  if (!permitted) {
    await writeAuditLog({
      actorType: "STAFF",
      actorId: row.id,
      action: "RBAC_DENIED",
      entityType: "endpoint",
      afterState: { path: req.nextUrl.pathname, role: row.role, allowedRoles },
      ip: getClientIp(req),
      requestId: requestId ?? null,
    });
    throw new ApiError({
      status: 403,
      code: "FORBIDDEN",
      message: "Peran Anda tidak berhak mengakses sumber daya ini.",
    });
  }

  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    role: row.role,
  };
}
