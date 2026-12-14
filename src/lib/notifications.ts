import type { PoolClient } from "pg";
import { env } from "./env";

export type NotificationTemplate =
  | "doc_rejected"
  | "payment_link"
  | "payment_reminder"
  | "booking_confirmed"
  | "pickup_reminder"
  | "return_reminder"
  | "rating_request"
  | "refund_processed"
  | "late_return_alert"
  | "return_requested"
  | "return_completed";

export function buildWhatsappUrl(phone: string, text: string): string {
  const digits = phone.replace(/[^\d]/g, "");
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

export function renderTemplateText(
  template: NotificationTemplate,
  payload: Record<string, string | number>
): string {
  switch (template) {
    case "doc_rejected":
      return `Halo ${payload.customerName ?? ""}, dokumen pesanan ${payload.bookingCode} ditolak (${payload.reasonCode}): ${payload.note ?? "Mohon unggah ulang foto yang jelas."} Unggah ulang di ${env.appBaseUrl()}/pesanan/${payload.bookingId}`;
    case "payment_link":
      return `Halo ${payload.customerName ?? ""}, dokumen pesanan ${payload.bookingCode} disetujui. Selesaikan pembayaran Rp${payload.amountIdr} dalam 60 menit di ${payload.paymentUrl}`;
    case "payment_reminder":
      return `Pengingat: tagihan pesanan ${payload.bookingCode} kedaluwarsa 30 menit lagi. Bayar di ${payload.paymentUrl}`;
    case "booking_confirmed":
      return `Horas ${payload.customerName ?? ""}! Pesanan ${payload.bookingCode} dikonfirmasi. E-voucher & panduan rute: ${payload.voucherUrl}. Nomor darurat: +${env.emergencyNumber()}`;
    case "pickup_reminder":
      return `Pengingat besok ambil kendaraan pesanan ${payload.bookingCode} pukul ${payload.pickupTime} WIB di ${payload.pickupPoint}. Siapkan e-voucher Anda.`;
    case "return_reminder":
      return `Pengingat pengembalian kendaraan pesanan ${payload.bookingCode} dalam 3 jam. Terima kasih sudah menjaga armada Tao Toba Mobility.`;
    case "rating_request":
      return `Terima kasih telah menyewa bersama Tao Toba Mobility (${payload.bookingCode}). Beri penilaian perjalanan Anda di ${env.appBaseUrl()}/pesanan/${payload.bookingId}`;
    case "refund_processed":
      return `Refund pesanan ${payload.bookingCode} sebesar Rp${payload.amountIdr} telah diajukan ke metode pembayaran asal Anda.`;
    case "late_return_alert":
      return `Pesanan ${payload.bookingCode} melewati batas pengembalian 60 menit. Mohon segera hubungi admin Tao Toba Mobility di +${env.waAdminNumber()}.`;
    case "return_requested":
      return `Pelanggan ${payload.customerName ?? ""} mengonfirmasi siap mengembalikan unit pesanan ${payload.bookingCode} (${payload.vehicleName ?? ""}) di ${payload.returnLocation ?? "titik temu"}. Catatan: ${payload.note ?? "-"}`;
    case "return_completed":
      return `Horas ${payload.customerName ?? ""}! Pengembalian unit pesanan ${payload.bookingCode} selesai tercatat. Status deposit: ${payload.depositStatus ?? "Diproses"}. Masa perawatan unit: ${payload.maintenanceDays ?? 1} hari.`;
  }
}

export async function enqueueNotification(
  client: PoolClient,
  opts: {
    bookingId: string | null;
    channel: "EMAIL" | "WHATSAPP";
    template: NotificationTemplate;
    recipient: string;
    payload: Record<string, string | number>;
    manualTask?: boolean;
  }
): Promise<void> {
  const messageText = renderTemplateText(opts.template, opts.payload);
  const fullPayload = {
    ...opts.payload,
    recipient: opts.recipient,
    message_text: messageText,
    ...(opts.channel === "WHATSAPP" ? { wa_url: buildWhatsappUrl(opts.recipient, messageText) } : {}),
  };

  // T1: WhatsApp notifications appear as ready-to-copy MANUAL_TASK in Admin panel (PRD F4)
  const status = opts.manualTask ? "MANUAL_TASK" : "PENDING";
  await client.query(
    `INSERT INTO notification_outbox (booking_id, channel, template, payload, status, next_attempt_at)
     VALUES ($1, $2, $3, $4::jsonb, $5, now())`,
    [opts.bookingId, opts.channel, opts.template, JSON.stringify(fullPayload), status]
  );
}
