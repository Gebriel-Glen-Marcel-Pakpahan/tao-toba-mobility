import { NextRequest } from "next/server";
import QRCode from "qrcode";
import { query } from "@/lib/db";
import { env } from "@/lib/env";
import { ApiError } from "@/lib/errors";
import { signVoucherQr } from "@/lib/crypto";
import { normalizePhoneId } from "@/lib/validation";
import { checkRateLimit, formatWibIso, getClientIp, okJson, withApiHandler } from "@/lib/http";

export const GET = withApiHandler(async (req: NextRequest, _ctx, requestId) => {
  const ip = getClientIp(req);
  const limited = checkRateLimit({ key: `lookup:${ip}`, limit: 20, windowMs: 15 * 60_000 });
  if (limited) {
    throw new ApiError({
      status: 429,
      code: "RATE_LIMITED",
      message: "Terlalu banyak percobaan pencarian pesanan. Coba lagi dalam beberapa menit.",
    });
  }

  const code = req.nextUrl.searchParams.get("code")?.trim().toUpperCase() || "";
  const rawContact = req.nextUrl.searchParams.get("contact")?.trim() || "";

  if (!code || code.length < 6) {
    throw new ApiError({
      status: 422,
      code: "VALIDATION_FAILED",
      message: "Masukkan kode unik pesanan yang valid (contoh: TTM-261125-XXXX).",
    });
  }
  if (!rawContact || rawContact.length < 5) {
    throw new ApiError({
      status: 422,
      code: "VALIDATION_FAILED",
      message: "Masukkan email atau nomor WhatsApp yang digunakan saat memesan.",
    });
  }

  const isEmail = rawContact.includes("@");
  const normalizedPhone = isEmail ? "" : normalizePhoneId(rawContact);

  const bRes = await query<{
    id: string;
    code: string;
    status: string;
    status_reason: string | null;
    scheme: string;
    start_at: string;
    end_at: string;
    start_date: string;
    end_date: string;
    rental_days: number;
    pickup_point: string;
    vehicle_subtotal_idr: string;
    driver_subtotal_idr: string;
    discount_idr: string;
    total_idr: string;
    deposit_idr: string;
    voucher_token: string | null;
    confirmed_at: string | null;
    paid_at: string | null;
    created_at: string;
    customer_name: string;
    customer_email: string;
    customer_phone: string;
    vehicle_id: string;
    vehicle_name: string;
    vehicle_type: string;
    vehicle_plate: string;
    vehicle_seats: number;
    vehicle_cc: number | null;
    vehicle_transmission: string | null;
    vehicle_photo: string | null;
    partner_name: string;
  }>(
    `SELECT b.id, b.code, b.status, b.status_reason, b.scheme,
            b.start_at::text, b.end_at::text, b.start_date::text, b.end_date::text,
            b.rental_days, b.pickup_point, b.vehicle_subtotal_idr, b.driver_subtotal_idr,
            b.discount_idr, b.total_idr, b.deposit_idr, b.voucher_token,
            b.confirmed_at::text, b.paid_at::text, b.created_at::text,
            c.full_name AS customer_name, c.email AS customer_email, c.phone AS customer_phone,
            v.id AS vehicle_id, v.name AS vehicle_name, v.type AS vehicle_type,
            v.plate_no AS vehicle_plate, v.seats AS vehicle_seats,
            v.engine_cc AS vehicle_cc, v.transmission AS vehicle_transmission,
            v.photo_keys[1] AS vehicle_photo, p.name AS partner_name
       FROM bookings b
       JOIN customers c ON c.id = b.customer_id
       JOIN vehicles v ON v.id = b.vehicle_id
       JOIN partners p ON p.id = v.partner_id
      WHERE UPPER(b.code) = $1
        AND (LOWER(c.email) = LOWER($2) OR c.phone = $3)
      LIMIT 1`,
    [code, rawContact, normalizedPhone]
  );

  const booking = bRes.rows[0];
  if (!booking) {
    throw new ApiError({
      status: 404,
      code: "NOT_FOUND",
      message: "Pesanan tidak ditemukan. Pastikan Kode Unik Pesanan dan Email/Nomor WhatsApp sesuai dengan data saat memesan.",
    });
  }

  const docsRes = await query<{
    id: string;
    doc_type: string;
    attempt_no: number;
    nik_last4: string | null;
    sim_class: string | null;
    sim_expiry: string | null;
    status: string;
    reject_reason_code: string | null;
    reject_note: string | null;
  }>(
    `SELECT id, doc_type, attempt_no, nik_last4, sim_class, sim_expiry::text, status, reject_reason_code, reject_note
       FROM identity_documents
      WHERE booking_id = $1
      ORDER BY doc_type, attempt_no DESC`,
    [booking.id]
  );

  let voucherQrPayload: string | null = null;
  let voucherQrDataUrl: string | null = null;
  if (booking.voucher_token) {
    voucherQrPayload = signVoucherQr(booking.code, booking.voucher_token);
    voucherQrDataUrl = await QRCode.toDataURL(voucherQrPayload, { width: 200, margin: 1 });
  }

  return okJson(
    {
      id: booking.id,
      code: booking.code,
      status: booking.status,
      status_reason: booking.status_reason,
      scheme: booking.scheme,
      start_at: formatWibIso(booking.start_at),
      end_at: formatWibIso(booking.end_at),
      start_date: booking.start_date,
      end_date: booking.end_date,
      rental_days: booking.rental_days,
      pickup_point: booking.pickup_point,
      created_at: formatWibIso(booking.created_at),
      confirmed_at: booking.confirmed_at ? formatWibIso(booking.confirmed_at) : null,
      paid_at: booking.paid_at ? formatWibIso(booking.paid_at) : null,
      customer: {
        full_name: booking.customer_name,
        email: booking.customer_email,
        phone: booking.customer_phone,
      },
      vehicle: {
        id: booking.vehicle_id,
        name: booking.vehicle_name,
        type: booking.vehicle_type,
        plate_no: booking.vehicle_plate,
        seats: booking.vehicle_seats,
        engine_cc: booking.vehicle_cc,
        transmission: booking.vehicle_transmission,
        partner_name: booking.partner_name,
        photo: booking.vehicle_photo,
      },
      vehicle_subtotal_idr: Number(booking.vehicle_subtotal_idr),
      driver_subtotal_idr: Number(booking.driver_subtotal_idr),
      discount_idr: Number(booking.discount_idr),
      total_idr: Number(booking.total_idr),
      deposit_idr: Number(booking.deposit_idr),
      voucher_url: booking.voucher_token
        ? `${env.appBaseUrl()}/voucher/${booking.voucher_token}`
        : null,
      voucher_qr_payload: voucherQrPayload,
      voucher_qr_data_url: voucherQrDataUrl,
      emergency_number: env.emergencyNumber(),
      wa_admin_number: env.waAdminNumber(),
      documents: docsRes.rows.map((d) => ({
        ...d,
        nik_masked: d.nik_last4 ? `************${d.nik_last4}` : null,
      })),
      payments: [],
    },
    requestId
  );
});
