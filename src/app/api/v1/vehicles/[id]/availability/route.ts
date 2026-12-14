import { NextRequest } from "next/server";
import { z } from "zod";
import { query } from "@/lib/db";
import { checkRateLimit, getClientIp, okJson, withApiHandler } from "@/lib/http";
import { ApiError } from "@/lib/errors";

const monthSchema = z.string().regex(/^\d{4}-\d{2}$/);

export const GET = withApiHandler(
  async (req: NextRequest, ctx: { params: Promise<{ id: string }> }, requestId) => {
    const limited = checkRateLimit({ key: `pub:${getClientIp(req)}`, limit: 120, windowMs: 60_000 });
    if (limited) {
      throw new ApiError({ status: 429, code: "RATE_LIMITED", message: "Terlalu banyak permintaan." });
    }

    const { id } = await ctx.params;
    const monthParam =
      req.nextUrl.searchParams.get("month") ?? new Date().toISOString().slice(0, 7);
    const month = monthSchema.parse(monthParam);
    const monthStart = `${month}-01`;

    const res = await query<{
      kind: string;
      start_date: string;
      end_date: string;
    }>(
      `SELECT kind, lower(period)::text AS start_date, upper(period)::text AS end_date
         FROM availability_blocks
        WHERE vehicle_id = $1::uuid
          AND released_at IS NULL
          AND (kind <> 'HOLD' OR expires_at > now())
          AND period && daterange($2::date, ($2::date + interval '1 month')::date, '[)')
        ORDER BY lower(period) ASC`,
      [id, monthStart]
    );

    return okJson({ vehicle_id: id, month, blocked_ranges: res.rows }, requestId);
  }
);
