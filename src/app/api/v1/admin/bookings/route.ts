import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { formatWibIso, pagedJson, withApiHandler } from "@/lib/http";
import { maskNik } from "@/lib/crypto";

export const GET = withApiHandler(async (req: NextRequest, _ctx, requestId) => {
  await requireStaff(req, ["ADMIN_OPS", "FIELD_STAFF", "FINANCE"], requestId);

  const statusFilter = req.nextUrl.searchParams.get("status") || null;
  const limit = Math.min(100, Math.max(1, Number(req.nextUrl.searchParams.get("limit") ?? 20)));

  const res = await query<{
    id: string;
    code: string;
    status: string;
    scheme: string;
    start_at: string;
    end_at: string;
    rental_days: number;
    pickup_point: string;
    total_idr: string;
    deposit_idr: string;
    customer_name: string;
    customer_phone: string;
    customer_email: string;
    vehicle_name: string;
    vehicle_plate: string;
    vehicle_type: string;
    created_at: string;
  }>(
    `SELECT b.id, b.code, b.status, b.scheme, b.start_at::text, b.end_at::text, b.rental_days,
            b.pickup_point, b.total_idr, b.deposit_idr,
            c.full_name AS customer_name, c.phone AS customer_phone, c.email AS customer_email,
            v.name AS vehicle_name, v.plate_no AS vehicle_plate, v.type AS vehicle_type,
            b.created_at::text
       FROM bookings b
       JOIN customers c ON c.id = b.customer_id
       JOIN vehicles v ON v.id = b.vehicle_id
      WHERE ($1::text IS NULL OR b.status = $1)
      ORDER BY b.created_at DESC
      LIMIT $2`,
    [statusFilter, limit]
  );

  const bookingIds = res.rows.map((r) => r.id);
  const docsMap = new Map<string, Array<Record<string, unknown>>>();

  if (bookingIds.length > 0) {
    const docs = await query<{
      id: string;
      booking_id: string;
      doc_type: string;
      attempt_no: number;
      nik_last4: string | null;
      sim_class: string | null;
      sim_expiry: string | null;
      status: string;
      reject_reason_code: string | null;
      reject_note: string | null;
    }>(
      `SELECT id, booking_id, doc_type, attempt_no, nik_last4, sim_class, sim_expiry::text,
              status, reject_reason_code, reject_note
         FROM identity_documents
        WHERE booking_id = ANY($1::uuid[])
        ORDER BY doc_type, attempt_no DESC`,
      [bookingIds]
    );
    for (const d of docs.rows) {
      const list = docsMap.get(d.booking_id) ?? [];
      list.push({
        id: d.id,
        doc_type: d.doc_type,
        attempt_no: d.attempt_no,
        nik_masked: d.nik_last4 ? maskNik(d.nik_last4) : null,
        sim_class: d.sim_class,
        sim_expiry: d.sim_expiry,
        status: d.status,
        reject_reason_code: d.reject_reason_code,
        reject_note: d.reject_note,
      });
      docsMap.set(d.booking_id, list);
    }
  }

  return pagedJson(
    res.rows.map((r) => ({
      ...r,
      start_at: formatWibIso(r.start_at),
      end_at: formatWibIso(r.end_at),
      created_at: formatWibIso(r.created_at),
      total_idr: Number(r.total_idr),
      deposit_idr: Number(r.deposit_idr),
      documents: docsMap.get(r.id) ?? [],
    })),
    requestId,
    { limit, next_cursor: null }
  );
});
