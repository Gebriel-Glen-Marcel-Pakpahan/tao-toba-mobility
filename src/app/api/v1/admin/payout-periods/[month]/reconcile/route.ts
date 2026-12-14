import { NextRequest } from "next/server";
import { withTransaction } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { requireStaff } from "@/lib/auth";
import { calculateOrderReconciliation } from "@/domain/reconciliation";
import { okJson, withApiHandler } from "@/lib/http";

export const POST = withApiHandler(
  async (req: NextRequest, ctx: { params: Promise<{ month: string }> }, requestId) => {
    await requireStaff(req, ["FINANCE"], requestId);
    const { month } = await ctx.params;
    if (!/^\d{4}-\d{2}$/.test(month)) {
      throw new ApiError({ status: 400, code: "VALIDATION_FAILED", message: "Format periode harus YYYY-MM." });
    }

    const summary = await withTransaction(async (client) => {
      const pRes = await client.query<{ id: string; status: string }>(
        `INSERT INTO payout_periods (period_month, status)
         VALUES ($1, 'OPEN')
         ON CONFLICT (period_month) DO UPDATE SET period_month = EXCLUDED.period_month
         RETURNING id, status`,
        [month]
      );
      const period = pRes.rows[0]!;
      if (period.status === "CLOSED") {
        throw new ApiError({
          status: 409,
          code: "PERIOD_ALREADY_CLOSED",
          message: `Periode ${month} sudah ditutup dan terkunci.`,
        });
      }

      const bookings = await client.query<{
        id: string;
        code: string;
        partner_id: string;
        vehicle_subtotal_idr: string;
        driver_subtotal_idr: string;
        discount_idr: string;
        share_param_id: string | null;
        partner_share_pct: string;
        referral_reward_pct: string;
        referral_partner_id: string | null;
        gateway_fee_idr: string;
        has_open_case: boolean;
      }>(
        `SELECT b.id, b.code, v.partner_id, b.vehicle_subtotal_idr, b.driver_subtotal_idr,
                b.discount_idr, b.share_param_id,
                COALESCE(rsp.partner_share_pct, 30.00)::text AS partner_share_pct,
                COALESCE(rsp.referral_reward_pct, 10.00)::text AS referral_reward_pct,
                rc.referral_partner_id,
                COALESCE((SELECT SUM(fee_idr) FROM payments p WHERE p.booking_id = b.id AND p.status = 'PAID'), 0)::text AS gateway_fee_idr,
                EXISTS (SELECT 1 FROM cases cs WHERE cs.booking_id = b.id AND cs.status IN ('OPEN','IN_PROGRESS')) AS has_open_case
           FROM bookings b
           JOIN vehicles v ON v.id = b.vehicle_id
           LEFT JOIN revenue_share_params rsp ON rsp.id = b.share_param_id
           LEFT JOIN referral_codes rc ON rc.id = b.referral_code_id
          WHERE b.status = 'SELESAI'
            AND to_char(b.completed_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM') = $1`,
        [month]
      );

      let generatedItems = 0;
      for (const b of bookings.rows) {
        const calc = calculateOrderReconciliation({
          vehicleNormalSubtotalIdr: Number(b.vehicle_subtotal_idr),
          driverSubtotalIdr: Number(b.driver_subtotal_idr),
          discountIdr: Number(b.discount_idr),
          partnerSharePct: Number(b.partner_share_pct),
          referralRewardPct: Number(b.referral_reward_pct),
          hasReferralPartner: Boolean(b.referral_partner_id),
          gatewayFeeIdr: Number(b.gateway_fee_idr),
        });

        const itemStatus = b.has_open_case ? "HELD" : "PENDING";

        const lines: Array<{
          kind: string;
          rType: string;
          rId: string | null;
          amount: number;
          basis: Record<string, unknown>;
        }> = [
          {
            kind: "PARTNER_SHARE",
            rType: "PARTNER",
            rId: b.partner_id,
            amount: calc.partnerShareIdr,
            basis: {
              base_idr: calc.normalVehicleSubtotalIdr,
              percent: Number(b.partner_share_pct),
              gateway_fee_idr: calc.gatewayFeeIdr,
            },
          },
        ];

        if (calc.driverWageIdr > 0) {
          lines.push({
            kind: "DRIVER_WAGE",
            rType: "DRIVER",
            rId: b.partner_id,
            amount: calc.driverWageIdr,
            basis: { base_idr: calc.driverWageIdr, percent: 100, gateway_fee_idr: 0 },
          });
        }

        if (calc.referralRewardIdr > 0 && b.referral_partner_id) {
          lines.push({
            kind: "REFERRAL_REWARD",
            rType: "REFERRAL_PARTNER",
            rId: b.referral_partner_id,
            amount: calc.referralRewardIdr,
            basis: {
              base_idr: calc.businessCommissionAfterDiscountIdr,
              percent: Number(b.referral_reward_pct),
              gateway_fee_idr: 0,
            },
          });
        }

        for (const l of lines) {
          await client.query(
            `INSERT INTO payout_items (
               period_id, booking_id, line_kind, recipient_type, recipient_id,
               amount_idr, share_param_id, basis, status
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)
             ON CONFLICT (period_id, booking_id, line_kind, recipient_type, recipient_id)
             DO UPDATE SET amount_idr = EXCLUDED.amount_idr, basis = EXCLUDED.basis, status = EXCLUDED.status`,
            [
              period.id,
              b.id,
              l.kind,
              l.rType,
              l.rId,
              l.amount,
              b.share_param_id,
              JSON.stringify(l.basis),
              itemStatus,
            ]
          );
          generatedItems += 1;
        }
      }

      const mismatches = await client.query<{ booking_id: string; note: string | null }>(
        `SELECT booking_id, note FROM cases WHERE kind = 'PAYMENT_MISMATCH' AND status IN ('OPEN','IN_PROGRESS')`
      );

      return {
        period_month: month,
        bookings_processed: bookings.rows.length,
        payout_items_generated: generatedItems,
        open_mismatches: mismatches.rows,
      };
    });

    return okJson(summary, requestId);
  }
);
