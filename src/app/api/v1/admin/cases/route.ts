import { NextRequest } from "next/server";
import { z } from "zod";
import { query } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { formatWibIso, okJson, withApiHandler } from "@/lib/http";

const createCaseSchema = z.object({
  booking_id: z.string().uuid(),
  kind: z.enum([
    "DAMAGE",
    "LATE_RETURN",
    "ACCIDENT",
    "LOSS",
    "LATE_PAYMENT",
    "PAYMENT_MISMATCH",
    "LOW_RATING",
    "COMPLAINT",
    "OTHER",
  ]),
  severity: z.enum(["LOW", "MEDIUM", "HIGH"]).default("MEDIUM"),
  amount_idr: z.number().int().nonnegative().optional(),
  note: z.string().trim().max(2000).optional(),
});

export const GET = withApiHandler(async (req: NextRequest, _ctx, requestId) => {
  await requireStaff(req, ["ADMIN_OPS", "FINANCE"], requestId);
  const res = await query<{
    id: string;
    booking_id: string;
    booking_code: string;
    customer_name: string;
    customer_phone: string;
    vehicle_name: string;
    vehicle_plate: string;
    deposit_idr: string;
    kind: string;
    severity: string;
    status: string;
    amount_idr: string | null;
    note: string | null;
    opened_at: string;
  }>(
    `SELECT cs.id, cs.booking_id, b.code AS booking_code,
            c.full_name AS customer_name, c.phone AS customer_phone,
            v.name AS vehicle_name, v.plate_no AS vehicle_plate,
            b.deposit_idr,
            cs.kind, cs.severity, cs.status, cs.amount_idr, cs.note, cs.opened_at::text
       FROM cases cs
       JOIN bookings b ON b.id = cs.booking_id
       JOIN customers c ON c.id = b.customer_id
       JOIN vehicles v ON v.id = b.vehicle_id
      ORDER BY CASE WHEN cs.status IN ('OPEN', 'IN_PROGRESS') THEN 0 ELSE 1 END, cs.opened_at DESC
      LIMIT 50`
  );
  return okJson(
    res.rows.map((r) => ({
      ...r,
      deposit_idr: Number(r.deposit_idr),
      amount_idr: r.amount_idr ? Number(r.amount_idr) : null,
      opened_at: formatWibIso(r.opened_at),
    })),
    requestId
  );
});

export const POST = withApiHandler(async (req: NextRequest, _ctx, requestId) => {
  const staff = await requireStaff(req, ["ADMIN_OPS", "FIELD_STAFF"], requestId);
  const body = createCaseSchema.parse(await req.json());
  const ins = await query<{ id: string }>(
    `INSERT INTO cases (booking_id, kind, severity, amount_idr, assigned_to, note)
     VALUES ($1::uuid, $2, $3, $4, $5, $6)
     RETURNING id`,
    [body.booking_id, body.kind, body.severity, body.amount_idr ?? null, staff.id, body.note ?? null]
  );
  return okJson({ id: ins.rows[0]!.id, status: "OPEN" }, requestId, 201);
});
