import { NextRequest } from "next/server";
import { z } from "zod";
import { query } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { formatWibIso, okJson, withApiHandler } from "@/lib/http";

export const GET = withApiHandler(async (req: NextRequest, _ctx, requestId) => {
  await requireStaff(req, ["ADMIN_OPS"], requestId);
  const channel = req.nextUrl.searchParams.get("channel") ?? "WHATSAPP";
  const res = await query<{
    id: string;
    booking_id: string | null;
    channel: string;
    template: string;
    payload: Record<string, unknown>;
    status: string;
    created_at: string;
  }>(
    `SELECT id, booking_id, channel, template, payload, status, created_at::text
       FROM notification_outbox
      WHERE channel = $1 AND status IN ('MANUAL_TASK','PENDING','FAILED')
      ORDER BY created_at ASC
      LIMIT 50`,
    [channel]
  );

  return okJson(
    res.rows.map((r) => ({ ...r, created_at: formatWibIso(r.created_at) })),
    requestId
  );
});

const patchSchema = z.object({ id: z.string().uuid() });

export const PATCH = withApiHandler(async (req: NextRequest, _ctx, requestId) => {
  await requireStaff(req, ["ADMIN_OPS"], requestId);
  const { id } = patchSchema.parse(await req.json());
  await query(
    `UPDATE notification_outbox SET status = 'DONE', sent_at = now() WHERE id = $1::uuid`,
    [id]
  );
  return okJson({ id, status: "DONE" }, requestId);
});
