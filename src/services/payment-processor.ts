import crypto from "node:crypto";
import type { PoolClient } from "pg";
import { withTransaction } from "@/lib/db";
import { logAlert } from "@/lib/errors";
import { writeAuditLog } from "@/lib/audit";
import { generateVoucherToken } from "@/lib/crypto";
import { enqueueNotification } from "@/lib/notifications";
import { getPaymentGateway } from "@/lib/gateway";
import { env } from "@/lib/env";
import type { BookingStatus } from "@/domain/state-machine";

export interface WebhookPayload {
  event_id: string;
  type: "payment.paid" | "payment.expired" | "payment.failed";
  external_id: string;
  gateway_invoice_id: string;
  amount: number;
  currency: string;
  method?: string;
  fee?: number;
  paid_at?: string;
}

export async function processPaymentWebhookEvent(webhookEventId: string): Promise<void> {
  await withTransaction(async (client) => {
    const evRes = await client.query<{
      id: string;
      event_type: string;
      payload: WebhookPayload;
      status: string;
    }>(
      `SELECT id, event_type, payload, status
         FROM webhook_events
        WHERE id = $1
        FOR UPDATE`,
      [webhookEventId]
    );

    const ev = evRes.rows[0];
    if (!ev || ev.status !== "RECEIVED") return;

    const p = ev.payload;
    const payRes = await client.query<{
      id: string;
      booking_id: string;
      extension_id: string | null;
      purpose: "BOOKING" | "EXTENSION" | "LATE_FEE";
      rental_idr: string;
      deposit_idr: string;
      amount_idr: string;
      gateway_invoice_id: string | null;
      status: string;
    }>(
      `SELECT id, booking_id, extension_id, purpose, rental_idr, deposit_idr, amount_idr, gateway_invoice_id, status
         FROM payments
        WHERE external_id = $1
        FOR UPDATE`,
      [p.external_id]
    );

    const payment = payRes.rows[0];
    if (!payment) {
      await client.query(
        `UPDATE webhook_events SET status = 'FAILED', error = 'PAYMENT_NOT_FOUND', processed_at = now() WHERE id = $1`,
        [ev.id]
      );
      return;
    }

    const expectedAmount = Number(payment.amount_idr);

    if (p.type === "payment.paid") {
      await handlePaymentPaid(client, payment, p, expectedAmount);
    } else {
      await handlePaymentExpiredOrFailed(client, payment, p.type);
    }

    await client.query(
      `UPDATE webhook_events SET status = 'PROCESSED', processed_at = now(), attempts = attempts + 1 WHERE id = $1`,
      [ev.id]
    );
  });
}

async function handlePaymentPaid(
  client: PoolClient,
  payment: {
    id: string;
    booking_id: string;
    extension_id: string | null;
    purpose: "BOOKING" | "EXTENSION" | "LATE_FEE";
    deposit_idr: string;
    gateway_invoice_id: string | null;
    status: string;
  },
  p: WebhookPayload,
  expectedAmount: number
): Promise<void> {
  // AC-3.1.d: amount mismatch -> MISMATCH, open case, ALR-05
  if (p.amount !== expectedAmount) {
    await client.query(
      `UPDATE payments SET status = 'MISMATCH', method = $2, fee_idr = $3 WHERE id = $1`,
      [payment.id, p.method ?? null, p.fee ?? null]
    );
    await client.query(
      `INSERT INTO cases (booking_id, kind, severity, status, amount_idr, note)
       VALUES ($1, 'PAYMENT_MISMATCH', 'HIGH', 'OPEN', $2, $3)`,
      [
        payment.booking_id,
        Math.abs(p.amount - expectedAmount),
        `Tagihan Rp${expectedAmount}, diterima Rp${p.amount} (${p.event_id})`,
      ]
    );
    logAlert("ALR-05", "Jumlah webhook pembayaran tidak cocok dengan tagihan", {
      booking_id: payment.booking_id,
      payment_id: payment.id,
      expected: expectedAmount,
      received: p.amount,
    });
    return;
  }

  const bookingRes = await client.query<{
    id: string;
    code: string;
    customer_id: string;
    vehicle_id: string;
    start_date: string;
    end_date: string;
    status: BookingStatus;
    version: number;
    email: string;
    full_name: string;
    phone: string;
  }>(
    `SELECT b.id, b.code, b.customer_id, b.vehicle_id, b.start_date::text, b.end_date::text,
            b.status, b.version, c.email, c.full_name, c.phone
       FROM bookings b
       JOIN customers c ON c.id = b.customer_id
      WHERE b.id = $1
      FOR UPDATE OF b`,
    [payment.booking_id]
  );

  const booking = bookingRes.rows[0];
  if (!booking) return;

  // Duplicate paid invoice on already-confirmed booking
  if (
    payment.purpose === "BOOKING" &&
    ["DIBAYAR", "DIKONFIRMASI", "BERJALAN", "SELESAI"].includes(booking.status)
  ) {
    await createAutoRefund(client, {
      bookingId: booking.id,
      paymentId: payment.id,
      gatewayInvoiceId: payment.gateway_invoice_id ?? p.gateway_invoice_id,
      amountIdr: p.amount,
      kind: "DUPLICATE_PAYMENT",
      reason: "Pembayaran ganda otomatis direfund penuh",
      customerEmail: booking.email,
      bookingCode: booking.code,
    });
    return;
  }

  // Extension payment (F7)
  if (payment.purpose === "EXTENSION" && payment.extension_id) {
    await handleExtensionPaid(client, booking, payment, p);
    return;
  }

  // Late payment after EXPIRED or CANCELLED (AC-3.2.a / AC-3.2.b)
  const isLatePayment = payment.status === "EXPIRED" || booking.status === "KEDALUWARSA" || booking.status === "DIBATALKAN";
  if (isLatePayment) {
    // Release expired holds first
    await client.query(
      `UPDATE availability_blocks
          SET released_at = now()
        WHERE vehicle_id = $1 AND kind = 'HOLD' AND released_at IS NULL
          AND expires_at < now() AND period && daterange($2::date, $3::date, '[)')`,
      [booking.vehicle_id, booking.start_date, booking.end_date]
    );

    const conflict = await client.query<{ id: string }>(
      `SELECT id FROM availability_blocks
        WHERE vehicle_id = $1 AND released_at IS NULL
          AND period && daterange($2::date, $3::date, '[)')
          AND (booking_id IS NULL OR booking_id <> $4)`,
      [booking.vehicle_id, booking.start_date, booking.end_date, booking.id]
    );

    if (booking.status === "DIBATALKAN" || conflict.rows.length > 0) {
      // AC-3.2.a: Vehicle already taken -> open LATE_PAYMENT case + 100% auto refund
      await client.query(
        `UPDATE payments SET status = 'PAID', method = $2, fee_idr = $3, paid_at = COALESCE($4::timestamptz, now()) WHERE id = $1`,
        [payment.id, p.method ?? null, p.fee ?? null, p.paid_at ?? null]
      );
      await client.query(
        `INSERT INTO cases (booking_id, kind, severity, status, amount_idr, note)
         VALUES ($1, 'LATE_PAYMENT', 'HIGH', 'OPEN', $2, 'Pembayaran masuk setelah kedaluwarsa dan kendaraan sudah terisi')`,
        [booking.id, p.amount]
      );
      await createAutoRefund(client, {
        bookingId: booking.id,
        paymentId: payment.id,
        gatewayInvoiceId: payment.gateway_invoice_id ?? p.gateway_invoice_id,
        amountIdr: p.amount,
        kind: "LATE_PAYMENT",
        reason: "Kendaraan sudah dipesan pelanggan lain saat pembayaran terlambat diterima",
        customerEmail: booking.email,
        bookingCode: booking.code,
      });
      return;
    }

    // AC-3.2.b: Vehicle still free -> re-insert CONFIRMED block and confirm automatically
    await client.query(
      `INSERT INTO availability_blocks (vehicle_id, booking_id, kind, period)
       VALUES ($1, $2, 'CONFIRMED', daterange($3::date, $4::date, '[)'))`,
      [booking.vehicle_id, booking.id, booking.start_date, booking.end_date]
    );
  } else {
    // Convert active HOLD to CONFIRMED
    const updated = await client.query(
      `UPDATE availability_blocks
          SET kind = 'CONFIRMED', expires_at = NULL
        WHERE booking_id = $1 AND released_at IS NULL`,
      [booking.id]
    );
    if (updated.rowCount === 0) {
      await client.query(
        `INSERT INTO availability_blocks (vehicle_id, booking_id, kind, period)
         VALUES ($1, $2, 'CONFIRMED', daterange($3::date, $4::date, '[)'))`,
        [booking.vehicle_id, booking.id, booking.start_date, booking.end_date]
      );
    }
  }

  const shareParam = await client.query<{ id: string }>(
    `SELECT id FROM revenue_share_params
      WHERE effective_from <= CURRENT_DATE
      ORDER BY effective_from DESC LIMIT 1`
  );

  const voucherToken = generateVoucherToken();
  const paidAt = p.paid_at ?? new Date().toISOString();

  await client.query(
    `UPDATE payments
        SET status = 'PAID', method = $2, fee_idr = $3, paid_at = $4::timestamptz
      WHERE id = $1`,
    [payment.id, p.method ?? "QRIS", p.fee ?? Math.round(p.amount * 0.02), paidAt]
  );

  // Record deposit hold
  const depositIdr = Number(payment.deposit_idr);
  if (depositIdr > 0) {
    await client.query(
      `INSERT INTO deposits (booking_id, amount_idr, status)
       VALUES ($1, $2, 'HELD')
       ON CONFLICT (booking_id) DO NOTHING`,
      [booking.id, depositIdr]
    );
  }

  // Transition DIBAYAR -> DIKONFIRMASI (PRD 4.4)
  await client.query(
    `UPDATE bookings
        SET status = 'DIKONFIRMASI',
            paid_at = $2::timestamptz,
            confirmed_at = now(),
            share_param_id = $3,
            voucher_token = $4,
            voucher_expires_at = end_at + interval '30 days',
            version = version + 1,
            updated_at = now()
      WHERE id = $1`,
    [booking.id, paidAt, shareParam.rows[0]?.id ?? null, voucherToken]
  );

  await writeAuditLog(
    {
      actorType: "SYSTEM",
      action: "BOOKING_CONFIRMED",
      entityType: "booking",
      entityId: booking.id,
      beforeState: { status: booking.status },
      afterState: { status: "DIKONFIRMASI", payment_id: payment.id },
    },
    client
  );

  const voucherUrl = `${env.appBaseUrl()}/voucher/${voucherToken}`;
  const notifPayload = {
    bookingId: booking.id,
    bookingCode: booking.code,
    customerName: booking.full_name,
    voucherUrl,
  };

  await enqueueNotification(client, {
    bookingId: booking.id,
    channel: "EMAIL",
    template: "booking_confirmed",
    recipient: booking.email,
    payload: notifPayload,
  });

  await enqueueNotification(client, {
    bookingId: booking.id,
    channel: "WHATSAPP",
    template: "booking_confirmed",
    recipient: booking.phone,
    payload: notifPayload,
    manualTask: true,
  });
}

async function handleExtensionPaid(
  client: PoolClient,
  booking: { id: string; code: string; vehicle_id: string; start_date: string; end_date: string; email: string; full_name: string; phone: string },
  payment: { id: string; extension_id: string | null },
  p: WebhookPayload
): Promise<void> {
  const extRes = await client.query<{ id: string; extra_days: number; new_end_at: string; amount_idr: string }>(
    `SELECT id, extra_days, new_end_at::text, amount_idr FROM booking_extensions WHERE id = $1 FOR UPDATE`,
    [payment.extension_id]
  );
  const ext = extRes.rows[0];
  if (!ext) return;

  await client.query(
    `UPDATE payments SET status = 'PAID', method = $2, fee_idr = $3, paid_at = now() WHERE id = $1`,
    [payment.id, p.method ?? "QRIS", p.fee ?? Math.round(p.amount * 0.02)]
  );
  await client.query(`UPDATE booking_extensions SET status = 'PAID' WHERE id = $1`, [ext.id]);

  // Upgrade extension HOLD block to CONFIRMED
  await client.query(
    `UPDATE availability_blocks SET kind = 'CONFIRMED', expires_at = NULL
      WHERE booking_id = $1 AND kind = 'HOLD' AND released_at IS NULL`,
    [booking.id]
  );

  const newVoucherToken = generateVoucherToken();
  await client.query(
    `UPDATE bookings
        SET end_at = $2::timestamptz,
            end_date = end_date + $3::int,
            rental_days = rental_days + $3::int,
            vehicle_subtotal_idr = vehicle_subtotal_idr + $4::bigint,
            total_idr = total_idr + $4::bigint,
            voucher_token = $5,
            voucher_expires_at = $2::timestamptz + interval '30 days',
            version = version + 1,
            updated_at = now()
      WHERE id = $1`,
    [booking.id, ext.new_end_at, ext.extra_days, Number(ext.amount_idr), newVoucherToken]
  );

  await enqueueNotification(client, {
    bookingId: booking.id,
    channel: "WHATSAPP",
    template: "booking_confirmed",
    recipient: booking.phone,
    payload: {
      bookingId: booking.id,
      bookingCode: booking.code,
      customerName: booking.full_name,
      voucherUrl: `${env.appBaseUrl()}/voucher/${newVoucherToken}`,
    },
    manualTask: true,
  });
}

async function handlePaymentExpiredOrFailed(
  client: PoolClient,
  payment: { id: string; booking_id: string; purpose: string; extension_id: string | null },
  eventType: "payment.expired" | "payment.failed"
): Promise<void> {
  const payStatus = eventType === "payment.expired" ? "EXPIRED" : "FAILED";
  await client.query(`UPDATE payments SET status = $2 WHERE id = $1 AND status = 'PENDING'`, [
    payment.id,
    payStatus,
  ]);

  if (payment.purpose === "EXTENSION" && payment.extension_id) {
    await client.query(`UPDATE booking_extensions SET status = 'EXPIRED' WHERE id = $1`, [
      payment.extension_id,
    ]);
    await client.query(
      `UPDATE availability_blocks SET released_at = now()
        WHERE booking_id = $1 AND kind = 'HOLD' AND released_at IS NULL`,
      [payment.booking_id]
    );
    return;
  }

  await client.query(
    `UPDATE availability_blocks SET released_at = now()
      WHERE booking_id = $1 AND kind = 'HOLD' AND released_at IS NULL`,
    [payment.booking_id]
  );
  await client.query(
    `UPDATE bookings
        SET status = 'KEDALUWARSA', status_reason = $2, version = version + 1, updated_at = now()
      WHERE id = $1 AND status = 'MENUNGGU_PEMBAYARAN'`,
    [payment.booking_id, payStatus]
  );
}

async function createAutoRefund(
  client: PoolClient,
  opts: {
    bookingId: string;
    paymentId: string;
    gatewayInvoiceId: string;
    amountIdr: number;
    kind: "LATE_PAYMENT" | "DUPLICATE_PAYMENT";
    reason: string;
    customerEmail: string;
    bookingCode: string;
  }
): Promise<void> {
  const idemKey = crypto.randomUUID();
  const gw = getPaymentGateway();
  const refRes = await gw.requestRefund({
    gatewayInvoiceId: opts.gatewayInvoiceId,
    amountIdr: opts.amountIdr,
    idempotencyKey: idemKey,
    reason: opts.reason,
  });

  await client.query(
    `INSERT INTO refunds (booking_id, payment_id, kind, amount_idr, status, gateway_refund_id, idempotency_key, completed_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, CASE WHEN $5 = 'SUCCEEDED' THEN now() ELSE NULL END)`,
    [opts.bookingId, opts.paymentId, opts.kind, opts.amountIdr, refRes.status, refRes.gatewayRefundId, idemKey]
  );

  await enqueueNotification(client, {
    bookingId: opts.bookingId,
    channel: "EMAIL",
    template: "refund_processed",
    recipient: opts.customerEmail,
    payload: { bookingCode: opts.bookingCode, amountIdr: opts.amountIdr },
  });
}
