import { NextRequest } from "next/server";
import { z } from "zod";
import { query } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { getClientIp, okJson, withApiHandler } from "@/lib/http";

const schema = z.object({
  partner_share_pct: z.number().min(0).max(100),
  referral_reward_pct: z.number().min(0).max(100).default(10),
  external_commission_pct: z.number().min(0).max(100).default(10),
  effective_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export const PUT = withApiHandler(async (req: NextRequest, _ctx, requestId) => {
  const staff = await requireStaff(req, ["SUPER_ADMIN"], requestId);
  const body = schema.parse(await req.json());
  const businessPct = Number((100 - body.partner_share_pct).toFixed(2));

  // Append-only versioned parameter (PRD F10: never overwrite historical share rows)
  const ins = await query<{ id: string }>(
    `INSERT INTO revenue_share_params (
       partner_share_pct, business_share_pct, referral_reward_pct, external_commission_pct, effective_from, created_by
     ) VALUES ($1, $2, $3, $4, $5::date, $6)
     RETURNING id`,
    [
      body.partner_share_pct,
      businessPct,
      body.referral_reward_pct,
      body.external_commission_pct,
      body.effective_from,
      staff.id,
    ]
  );

  await writeAuditLog({
    actorType: "STAFF",
    actorId: staff.id,
    action: "REVENUE_SHARE_PARAM_CREATED",
    entityType: "revenue_share_param",
    entityId: ins.rows[0]!.id,
    afterState: { ...body, business_share_pct: businessPct },
    ip: getClientIp(req),
    requestId,
  });

  return okJson(
    {
      id: ins.rows[0]!.id,
      partner_share_pct: body.partner_share_pct,
      business_share_pct: businessPct,
      effective_from: body.effective_from,
    },
    requestId,
    201
  );
});
