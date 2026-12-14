import { NextRequest } from "next/server";
import { z } from "zod";
import { query, withTransaction } from "@/lib/db";
import { env } from "@/lib/env";
import { ApiError } from "@/lib/errors";
import { requireCustomer } from "@/lib/auth";
import { generateBookingCode, verifySignedPayload } from "@/lib/crypto";
import { writeAuditLog } from "@/lib/audit";
import { normalizePhoneId } from "@/lib/validation";
import { MAX_RENTAL_DAYS } from "@/domain/pricing";
import {
  checkRateLimit,
  formatWibIso,
  getClientIp,
  okJson,
  withApiHandler,
  withIdempotency,
} from "@/lib/http";

const createBookingSchema = z.object({
  quote_token: z.string().min(10, "Token penawaran tidak valid."),
  pickup_point: z.string().trim().min(3, "Titik serah terima wajib dipilih.").max(200),
  renter: z.object({
    full_name: z
      .string()
      .trim()
      .min(3, "Nama lengkap minimal 3 karakter.")
      .max(100, "Nama lengkap maksimal 100 karakter.")
      .regex(/^[A-Za-z\s.'-]+$/, "Nama hanya boleh berisi huruf tanpa angka."),
    phone: z
      .string()
      .transform((v) => normalizePhoneId(v))
      .refine((v) => /^\+628\d{8,11}$/.test(v), "Format WhatsApp harus 08... atau +628... (10-13 digit)."),
    nik: z.string().regex(/^\d{16}$/, "NIK wajib tepat 16 digit angka."),
    birth_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal lahir harus YYYY-MM-DD."),
  }),
  consents: z.array(
    z.object({
      purpose: z.enum(["TERMS", "IDENTITY_VERIFICATION"]),
      policy_version: z.string().min(1).max(20),
      granted: z.boolean(),
    })
  ),
  referral_code: z
    .string()
    .trim()
    .regex(/^[A-Z0-9]{4,12}$/, "Kode referral harus 4-12 huruf besar/angka.")
    .optional(),
});

interface QuoteClaims extends Record<string, unknown> {
  v: number;
  vid: string;
  scheme: "LEPAS_KUNCI" | "DENGAN_SOPIR";
  sd: string;
  ed: string;
  pt: string;
  days: number;
  vsub: number;
  dsub: number;
  discType: string | null;
  discIdr: number;
  tot: number;
  dep: number;
  daily: number;
  ddaily: number;
  promo: string | null;
}

export const POST = withApiHandler(async (req: NextRequest, _ctx, requestId) => {
  const customer = await requireCustomer(req, { requireVerifiedEmail: true });

  const limited = checkRateLimit({ key: `book:${customer.id}`, limit: 10, windowMs: 3_600_000 });
  if (limited) {
    throw new ApiError({ status: 429, code: "RATE_LIMITED", message: "Batas pembuatan pesanan terlampaui." });
  }

  const rawBody = await req.text();
  const body = createBookingSchema.parse(JSON.parse(rawBody));

  // Verify age >= 18
  const ageMs = Date.now() - Date.parse(`${body.renter.birth_date}T00:00:00Z`);
  if (ageMs < 18 * 365.25 * 86_400_000) {
    throw new ApiError({
      status: 422,
      code: "VALIDATION_FAILED",
      message: "Penyewa harus berusia minimal 18 tahun.",
      details: [{ field: "renter.birth_date", issue: "MIN_AGE_18" }],
    });
  }

  const hasTerms = body.consents.some((c) => c.purpose === "TERMS" && c.granted);
  const hasPrivacy = body.consents.some((c) => c.purpose === "IDENTITY_VERIFICATION" && c.granted);
  if (!hasTerms || !hasPrivacy) {
    throw new ApiError({
      status: 422,
      code: "VALIDATION_FAILED",
      message: "Persetujuan syarat sewa dan data pribadi wajib dicentang.",
      details: [{ field: "consents", issue: "REQUIRED" }],
    });
  }

  const verifiedQuote = verifySignedPayload<QuoteClaims>(
    body.quote_token,
    env.quoteTokenSecret(),
    "qt"
  );
  if (!verifiedQuote.ok) {
    throw new ApiError({
      status: 409,
      code: "QUOTE_EXPIRED",
      message: "Penawaran harga sudah kedaluwarsa. Silakan hitung ulang.",
    });
  }
  const q = verifiedQuote.data;
  if (q.days < 1 || q.days > MAX_RENTAL_DAYS) {
    throw new ApiError({
      status: 400,
      code: "VALIDATION_FAILED",
      message: `Durasi peminjaman maksimal ${MAX_RENTAL_DAYS} hari.`,
      details: [{ field: "end_date", issue: "MAX_5_DAYS" }],
    });
  }

  return withIdempotency({
    req,
    scopeId: customer.id,
    rawBody,
    requestId,
    run: async () => {
      const booking = await withTransaction(async (client) => {
        // Check current rate hasn't changed since quote (AC-1.2 / F1 edge case)
        const rateRes = await client.query<{
          vehicle_daily_idr: string;
          driver_daily_idr: string;
          deposit_idr: string;
        }>(
          `SELECT vehicle_daily_idr, driver_daily_idr, deposit_idr
             FROM vehicle_rates
            WHERE vehicle_id = $1::uuid AND valid_during @> $2::date
            ORDER BY created_at DESC LIMIT 1`,
          [q.vid, q.sd]
        );
        const curRate = rateRes.rows[0];
        if (
          !curRate ||
          Number(curRate.vehicle_daily_idr) !== q.daily ||
          Number(curRate.driver_daily_idr) !== q.ddaily ||
          Number(curRate.deposit_idr) !== q.dep
        ) {
          throw new ApiError({
            status: 409,
            code: "PRICE_CHANGED",
            message: "Tarif kendaraan berubah sejak kalkulasi. Muat ulang penawaran terbaru.",
          });
        }

        // Duplicate active pre-paid booking check (AC-2.1.d)
        const dup = await client.query(
          `SELECT 1 FROM bookings
            WHERE customer_id = $1 AND vehicle_id = $2
              AND start_date = $3::date AND end_date = $4::date
              AND status IN ('MENUNGGU_VERIFIKASI','DOKUMEN_DITOLAK','MENUNGGU_PEMBAYARAN')`,
          [customer.id, q.vid, q.sd, q.ed]
        );
        if (dup.rowCount && dup.rowCount > 0) {
          throw new ApiError({
            status: 409,
            code: "DUPLICATE_ACTIVE_BOOKING",
            message: "Anda sudah memiliki pesanan aktif pada kendaraan dan tanggal tersebut.",
          });
        }

        let referralCodeId: string | null = null;
        if (body.referral_code) {
          const refRes = await client.query<{ id: string; customer_id: string | null }>(
            `SELECT id, customer_id FROM referral_codes WHERE code = $1 AND status = 'ACTIVE'`,
            [body.referral_code]
          );
          const ref = refRes.rows[0];
          if (ref) {
            if (ref.customer_id === customer.id) {
              throw new ApiError({
                status: 422,
                code: "REFERRAL_SELF_USE",
                message: "Kode referral milik sendiri tidak dapat digunakan.",
              });
            }
            referralCodeId = ref.id;
          }
        }

        // Update renter contact details on customer profile
        await client.query(
          `UPDATE customers SET full_name = $2, phone = $3, birth_date = $4, updated_at = now() WHERE id = $1`,
          [customer.id, body.renter.full_name, body.renter.phone, body.renter.birth_date]
        );

        const startAt = `${q.sd}T${q.pt}:00+07:00`;
        const endAt = `${q.ed}T${q.pt}:00+07:00`;
        const code = generateBookingCode(q.sd);

        const ins = await client.query<{
          id: string;
          code: string;
          status: string;
          vehicle_id: string;
          start_at: string;
          end_at: string;
          total_idr: string;
          deposit_idr: string;
          created_at: string;
        }>(
          `INSERT INTO bookings (
             code, customer_id, vehicle_id, scheme, start_at, end_at, start_date, end_date,
             rental_days, pickup_point, status, vehicle_subtotal_idr, driver_subtotal_idr,
             discount_type, discount_idr, total_idr, deposit_idr, referral_code_id, price_snapshot
           ) VALUES (
             $1, $2, $3, $4, $5::timestamptz, $6::timestamptz, $7::date, $8::date,
             $9, $10, 'DRAFT', $11, $12, $13, $14, $15, $16, $17, $18::jsonb
           )
           RETURNING id, code, status, vehicle_id, start_at::text, end_at::text, total_idr, deposit_idr, created_at::text`,
          [
            code,
            customer.id,
            q.vid,
            q.scheme,
            startAt,
            endAt,
            q.sd,
            q.ed,
            q.days,
            body.pickup_point,
            q.vsub,
            q.dsub,
            q.discType,
            q.discIdr,
            q.tot,
            q.dep,
            referralCodeId,
            JSON.stringify(q),
          ]
        );
        const created = ins.rows[0]!;

        const ip = getClientIp(req);
        const ua = (req.headers.get("user-agent") ?? "").slice(0, 300);
        for (const c of body.consents) {
          await client.query(
            `INSERT INTO consents (customer_id, booking_id, purpose, policy_version, granted, ip, user_agent)
             VALUES ($1, $2, $3, $4, $5, $6::inet, $7)`,
            [customer.id, created.id, c.purpose, c.policy_version, c.granted, ip, ua]
          );
        }

        await writeAuditLog(
          {
            actorType: "CUSTOMER",
            actorId: customer.id,
            action: "BOOKING_DRAFT_CREATED",
            entityType: "booking",
            entityId: created.id,
            afterState: { code: created.code, status: "DRAFT", total_idr: Number(created.total_idr) },
            ip,
            requestId,
          },
          client
        );

        return created;
      });

      const draftExpires = new Date(Date.parse(booking.created_at) + 24 * 3_600_000);
      return {
        status: 201,
        body: {
          id: booking.id,
          code: booking.code,
          status: booking.status,
          vehicle_id: booking.vehicle_id,
          start_at: formatWibIso(booking.start_at),
          end_at: formatWibIso(booking.end_at),
          total_idr: Number(booking.total_idr),
          deposit_idr: Number(booking.deposit_idr),
          draft_expires_at: formatWibIso(draftExpires),
        },
      };
    },
  });
});

export const GET = withApiHandler(async (req: NextRequest, _ctx, requestId) => {
  const customer = await requireCustomer(req);
  const codeFilter = req.nextUrl.searchParams.get("code")?.trim().toUpperCase() || null;

  const res = await query<{
    id: string;
    code: string;
    status: string;
    status_reason: string | null;
    scheme: string;
    start_at: string;
    end_at: string;
    rental_days: number;
    pickup_point: string;
    total_idr: string;
    deposit_idr: string;
    voucher_token: string | null;
    confirmed_at: string | null;
    created_at: string;
    vehicle_name: string;
    vehicle_type: string;
    vehicle_plate: string;
    vehicle_photo: string | null;
    partner_name: string;
  }>(
    `SELECT b.id, b.code, b.status, b.status_reason, b.scheme,
            b.start_at::text, b.end_at::text, b.rental_days, b.pickup_point,
            b.total_idr, b.deposit_idr, b.voucher_token, b.confirmed_at::text, b.created_at::text,
            v.name AS vehicle_name, v.type AS vehicle_type, v.plate_no AS vehicle_plate,
            v.photo_keys[1] AS vehicle_photo, p.name AS partner_name
       FROM bookings b
       JOIN vehicles v ON v.id = b.vehicle_id
       JOIN partners p ON p.id = v.partner_id
      WHERE b.customer_id = $1
        AND ($2::text IS NULL OR b.code = $2)
      ORDER BY b.created_at DESC
      LIMIT 50`,
    [customer.id, codeFilter]
  );

  const ids = res.rows.map((r) => r.id);
  const docsByBooking = new Map<
    string,
    Array<{
      id: string;
      doc_type: string;
      status: string;
      reject_reason_code: string | null;
      reject_note: string | null;
    }>
  >();

  if (ids.length > 0) {
    const docsRes = await query<{
      booking_id: string;
      id: string;
      doc_type: string;
      status: string;
      reject_reason_code: string | null;
      reject_note: string | null;
    }>(
      `SELECT booking_id, id, doc_type, status, reject_reason_code, reject_note
         FROM identity_documents
        WHERE booking_id = ANY($1::uuid[])
        ORDER BY created_at DESC`,
      [ids]
    );
    for (const d of docsRes.rows) {
      const list = docsByBooking.get(d.booking_id) ?? [];
      list.push({
        id: d.id,
        doc_type: d.doc_type,
        status: d.status,
        reject_reason_code: d.reject_reason_code,
        reject_note: d.reject_note,
      });
      docsByBooking.set(d.booking_id, list);
    }
  }

  return okJson(
    res.rows.map((b) => ({
      id: b.id,
      code: b.code,
      status: b.status,
      status_reason: b.status_reason,
      scheme: b.scheme,
      start_at: formatWibIso(b.start_at),
      end_at: formatWibIso(b.end_at),
      rental_days: b.rental_days,
      pickup_point: b.pickup_point,
      total_idr: Number(b.total_idr),
      deposit_idr: Number(b.deposit_idr),
      voucher_url: b.voucher_token ? `${env.appBaseUrl()}/voucher/${b.voucher_token}` : null,
      confirmed_at: b.confirmed_at ? formatWibIso(b.confirmed_at) : null,
      created_at: formatWibIso(b.created_at),
      vehicle: {
        name: b.vehicle_name,
        type: b.vehicle_type,
        plate_no: b.vehicle_plate,
        photo: b.vehicle_photo,
        partner_name: b.partner_name,
      },
      documents: docsByBooking.get(b.id) ?? [],
    })),
    requestId
  );
});
