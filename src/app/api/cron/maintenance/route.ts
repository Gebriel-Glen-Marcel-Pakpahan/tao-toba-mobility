import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { ApiError } from "@/lib/errors";
import { okJson, withApiHandler } from "@/lib/http";
import { runDailyRetentionPurge, runFiveMinuteJobs, runOneMinuteJobs } from "@/worker/jobs";

export const dynamic = "force-dynamic";

function verifyCronBearer(req: NextRequest): boolean {
  const expected = process.env.CRON_SECRET?.trim();
  if (!expected) return false;
  const auth = req.headers.get("authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return false;
  const provided = auth.slice(7).trim();
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export const GET = withApiHandler(async (req: NextRequest, _ctx, requestId) => {
  if (!verifyCronBearer(req)) {
    throw new ApiError({
      status: 401,
      code: "UNAUTHORIZED",
      message: "Otorisasi cron tidak valid.",
    });
  }

  const oneMin = await runOneMinuteJobs();
  const fiveMin = await runFiveMinuteJobs();
  const retention = await runDailyRetentionPurge();

  return okJson(
    {
      ok: true,
      ran_at: new Date().toISOString(),
      one_minute: oneMin,
      five_minute: fiveMin,
      retention,
    },
    requestId
  );
});
