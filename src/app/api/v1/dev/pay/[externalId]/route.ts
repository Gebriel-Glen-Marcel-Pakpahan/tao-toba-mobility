import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { z } from "zod";
import { query } from "@/lib/db";
import { env } from "@/lib/env";
import { ApiError } from "@/lib/errors";
import { getPaymentGateway } from "@/lib/gateway";
import { formatWibIso, okJson, withApiHandler } from "@/lib/http";
import { processPaymentWebhookEvent } from "@/services/payment-processor";

const simulateSchema = z.object({
  action: z.enum(["PAID", "EXPIRED", "FAILED"]),
  method: z.enum(["QRIS", "VA_BRI", "VA_BCA", "GOPAY", "OVO"]).default("QRIS"),
});

export const GET = withApiHandler(
  async (_req: NextRequest, ctx: { params: Promise<{ externalId: string }> }, requestId) => {
    const { externalId } = await ctx.params;
    const res = await query<{
      id: string;
      booking_id: string;
      booking_code: string;
      external_id: string;
      rental_idr: string;
      deposit_idr: string;
      amount_idr: string;
      status: string;
      expires_at: string;
      voucher_token: string | null;
      vehicle_name: string;
    }>(
      `SELECT p.id, p.booking_id, b.code AS booking_code, p.external_id,
              p.rental_idr, p.deposit_idr, p.amount_idr, p.status, p.expires_at::text,
              b.voucher_token, v.name AS vehicle_name
         FROM payments p
         JOIN bookings b ON b.id = p.booking_id
         JOIN vehicles v ON v.id = b.vehicle_id
        WHERE p.external_id = $1`,
      [externalId]
    );

    const row = res.rows[0];
    if (!row) {
      throw new ApiError({ status: 404, code: "NOT_FOUND", message: "Tagihan tidak ditemukan." });
    }

    return okJson(
      {
        id: row.id,
        booking_id: row.booking_id,
        booking_code: row.booking_code,
        external_id: row.external_id,
        vehicle_name: row.vehicle_name,
        rental_idr: Number(row.rental_idr),
        deposit_idr: Number(row.deposit_idr),
        amount_idr: Number(row.amount_idr),
        status: row.status,
        expires_at: formatWibIso(row.expires_at),
        voucher_url: row.voucher_token ? `/voucher/${row.voucher_token}` : null,
      },
      requestId
    );
  }
);

export const POST = withApiHandler(
  async (req: NextRequest, ctx: { params: Promise<{ externalId: string }> }, requestId) => {
    if (env.paymentProvider() !== "FAKE") {
      throw new ApiError({ status: 403, code: "FORBIDDEN", message: "Simulator hanya aktif di mode FAKE." });
    }

    const { externalId } = await ctx.params;
    const body = simulateSchema.parse(await req.json());

    const payRes = await query<{
      external_id: string;
      gateway_invoice_id: string;
      amount_idr: string;
    }>(
      `SELECT external_id, gateway_invoice_id, amount_idr FROM payments WHERE external_id = $1`,
      [externalId]
    );
    const pay = payRes.rows[0];
    if (!pay) {
      throw new ApiError({ status: 404, code: "NOT_FOUND", message: "Tagihan tidak ditemukan." });
    }

    const eventType =
      body.action === "PAID"
        ? "payment.paid"
        : body.action === "EXPIRED"
          ? "payment.expired"
          : "payment.failed";
    const amount = Number(pay.amount_idr);
    const eventId = `evt_fake_${crypto.randomBytes(6).toString("hex")}`;
    const payload = {
      event_id: eventId,
      type: eventType,
      external_id: pay.external_id,
      gateway_invoice_id: pay.gateway_invoice_id,
      amount,
      currency: "IDR",
      method: body.method,
      fee: Math.round(amount * 0.02),
      paid_at: new Date().toISOString(),
    };

    const gw = getPaymentGateway();
    const ins = await query<{ id: string }>(
      `INSERT INTO webhook_events (provider, event_id, event_type, payload, signature_ok, status)
       VALUES ($1, $2, $3, $4::jsonb, true, 'RECEIVED')
       RETURNING id`,
      [gw.providerName, eventId, eventType, JSON.stringify(payload)]
    );

    await processPaymentWebhookEvent(ins.rows[0]!.id);

    const updated = await query<{ voucher_token: string | null; status: string }>(
      `SELECT b.voucher_token, b.status
         FROM payments p JOIN bookings b ON b.id = p.booking_id
        WHERE p.external_id = $1`,
      [externalId]
    );

    return okJson(
      {
        simulated: body.action,
        booking_status: updated.rows[0]?.status ?? null,
        voucher_url: updated.rows[0]?.voucher_token
          ? `/voucher/${updated.rows[0].voucher_token}`
          : null,
      },
      requestId
    );
  }
);
