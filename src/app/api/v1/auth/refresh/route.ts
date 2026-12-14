import { NextRequest } from "next/server";
import { z } from "zod";
import { query } from "@/lib/db";
import { env } from "@/lib/env";
import { ApiError } from "@/lib/errors";
import { verifySignedPayload } from "@/lib/crypto";
import { issueCustomerTokens } from "@/lib/auth";
import { okJson, withApiHandler } from "@/lib/http";

const refreshSchema = z.object({ refresh_token: z.string().min(10) });

export const POST = withApiHandler(async (req: NextRequest, _ctx, requestId) => {
  const { refresh_token } = refreshSchema.parse(await req.json());
  const verified = verifySignedPayload<{ sub: string; email: string; typ: string }>(
    refresh_token,
    env.authTokenSecret(),
    "cr"
  );
  if (!verified.ok || verified.data.typ !== "refresh") {
    throw new ApiError({ status: 401, code: "UNAUTHORIZED", message: "Refresh token tidak valid." });
  }
  const res = await query<{ id: string; email: string; status: string }>(
    `SELECT id, email, status FROM customers WHERE id = $1`,
    [verified.data.sub]
  );
  const row = res.rows[0];
  if (!row || row.status !== "ACTIVE") {
    throw new ApiError({ status: 401, code: "UNAUTHORIZED", message: "Akun tidak aktif." });
  }
  const tokens = issueCustomerTokens(row);
  return okJson(
    {
      access_token: tokens.accessToken,
      refresh_token: tokens.refreshToken,
      expires_in: tokens.expiresInSec,
    },
    requestId
  );
});
