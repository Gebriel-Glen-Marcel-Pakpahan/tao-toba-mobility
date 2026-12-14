import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { requireStaff } from "@/lib/auth";
import { serializePayoutCsv } from "@/domain/reconciliation";
import { withApiHandler } from "@/lib/http";

export const GET = withApiHandler(
  async (req: NextRequest, ctx: { params: Promise<{ month: string }> }, requestId) => {
    await requireStaff(req, ["FINANCE"], requestId);
    const { month } = await ctx.params;

    const pRes = await query<{ id: string }>(
      `SELECT id FROM payout_periods WHERE period_month = $1`,
      [month]
    );
    const period = pRes.rows[0];
    if (!period) {
      throw new ApiError({ status: 404, code: "NOT_FOUND", message: "Periode tidak ditemukan." });
    }

    const items = await query<{
      booking_code: string;
      recipient_type: string;
      recipient_name: string;
      line_kind: string;
      amount_idr: string;
      basis: { base_idr?: number; percent?: number; gateway_fee_idr?: number };
      status: string;
    }>(
      `SELECT COALESCE(b.code, 'MANUAL') AS booking_code,
              pi.recipient_type,
              COALESCE(p.name, rp.name, 'Usaha') AS recipient_name,
              pi.line_kind,
              pi.amount_idr,
              pi.basis,
              pi.status
         FROM payout_items pi
         LEFT JOIN bookings b ON b.id = pi.booking_id
         LEFT JOIN partners p ON pi.recipient_type IN ('PARTNER','DRIVER') AND p.id = pi.recipient_id
         LEFT JOIN referral_partners rp ON pi.recipient_type = 'REFERRAL_PARTNER' AND rp.id = pi.recipient_id
        WHERE pi.period_id = $1
        ORDER BY booking_code ASC, pi.line_kind ASC`,
      [period.id]
    );

    const csv = serializePayoutCsv(
      items.rows.map((r) => ({
        booking_code: r.booking_code,
        period: month,
        recipient_type: r.recipient_type,
        recipient_name: r.recipient_name,
        line_kind: r.line_kind,
        base_idr: r.basis.base_idr ?? 0,
        percent: r.basis.percent ?? 0,
        amount_idr: Number(r.amount_idr),
        gateway_fee_idr: r.basis.gateway_fee_idr ?? 0,
        status: r.status,
      }))
    );

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="rekonsiliasi-${month}.csv"`,
        "X-Request-Id": requestId,
      },
    });
  }
);
