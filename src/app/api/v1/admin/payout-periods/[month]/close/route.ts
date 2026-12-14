import { NextRequest } from "next/server";
import { withTransaction } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { requireStaff } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { getClientIp, okJson, withApiHandler } from "@/lib/http";

export const POST = withApiHandler(
  async (req: NextRequest, ctx: { params: Promise<{ month: string }> }, requestId) => {
    const staff = await requireStaff(req, ["FINANCE"], requestId);
    const { month } = await ctx.params;

    const result = await withTransaction(async (client) => {
      const pRes = await client.query<{ id: string; status: string }>(
        `SELECT id, status FROM payout_periods WHERE period_month = $1 FOR UPDATE`,
        [month]
      );
      const period = pRes.rows[0];
      if (!period) {
        throw new ApiError({ status: 404, code: "NOT_FOUND", message: "Periode rekonsiliasi tidak ditemukan." });
      }
      if (period.status === "CLOSED") {
        throw new ApiError({
          status: 409,
          code: "PERIOD_ALREADY_CLOSED",
          message: `Periode ${month} sudah ditutup.`,
        });
      }

      const openMismatches = await client.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM cases
          WHERE kind = 'PAYMENT_MISMATCH' AND status IN ('OPEN','IN_PROGRESS')`
      );
      if (Number(openMismatches.rows[0]?.cnt ?? 0) > 0) {
        throw new ApiError({
          status: 409,
          code: "INVALID_STATE",
          message: "Masih ada selisih pembayaran terbuka. Selesaikan sebelum menutup periode.",
        });
      }

      await client.query(
        `UPDATE payout_periods SET status = 'CLOSED', closed_by = $2, closed_at = now() WHERE id = $1`,
        [period.id, staff.id]
      );

      await writeAuditLog(
        {
          actorType: "STAFF",
          actorId: staff.id,
          action: "PAYOUT_PERIOD_CLOSED",
          entityType: "payout_period",
          entityId: period.id,
          beforeState: { status: "OPEN" },
          afterState: { status: "CLOSED", period_month: month },
          ip: getClientIp(req),
          requestId,
        },
        client
      );

      return { period_month: month, status: "CLOSED" };
    });

    return okJson(result, requestId);
  }
);
