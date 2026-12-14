import { NextRequest } from "next/server";
import { z } from "zod";
import { query } from "@/lib/db";
import { env } from "@/lib/env";
import { ApiError } from "@/lib/errors";
import { verifySignedPayload } from "@/lib/crypto";
import { okJson, withApiHandler } from "@/lib/http";

const schema = z.object({ token: z.string().min(10) });

export const POST = withApiHandler(async (req: NextRequest, _ctx, requestId) => {
  const { token } = schema.parse(await req.json());
  const verified = verifySignedPayload<{ sub: string; typ: string }>(
    token,
    env.authTokenSecret(),
    "ev"
  );
  if (!verified.ok || verified.data.typ !== "verify_email") {
    throw new ApiError({ status: 400, code: "VALIDATION_FAILED", message: "Token verifikasi tidak valid atau kedaluwarsa." });
  }

  await query(
    `UPDATE customers SET email_verified_at = COALESCE(email_verified_at, now()), updated_at = now() WHERE id = $1`,
    [verified.data.sub]
  );

  return okJson({ verified: true }, requestId);
});
