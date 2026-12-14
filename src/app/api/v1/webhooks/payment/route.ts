import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { query } from "@/lib/db";
import { env } from "@/lib/env";
import { ApiError } from "@/lib/errors";
import { getPaymentGateway } from "@/lib/gateway";
import { checkRateLimit, getClientIp, withApiHandler } from "@/lib/http";
import {
  normalizeRelayGatePayload,
  verifyRelayGateHmacSignature,
  verifyStandardWebhookSignature,
} from "@/lib/relaygate";
import { processPaymentWebhookEvent, type WebhookPayload } from "@/services/payment-processor";

const webhookSchema = z.object({
  event_id: z.string().min(1),
  type: z.enum(["payment.paid", "payment.expired", "payment.failed"]),
  external_id: z.string().min(1),
  gateway_invoice_id: z.string().min(1),
  amount: z.number().int().nonnegative(),
  currency: z.literal("IDR"),
  method: z.string().optional(),
  fee: z.number().int().nonnegative().optional(),
  paid_at: z.string().optional(),
});

function parseJsonBody(rawBody: string): unknown {
  try {
    return JSON.parse(rawBody);
  } catch {
    throw new ApiError({
      status: 400,
      code: "VALIDATION_FAILED",
      message: "Body webhook harus berupa JSON valid.",
    });
  }
}

function normalizeOrThrow(opts: Parameters<typeof normalizeRelayGatePayload>[0]) {
  try {
    return normalizeRelayGatePayload(opts);
  } catch (err) {
    throw new ApiError({
      status: 400,
      code: "VALIDATION_FAILED",
      message: err instanceof Error ? err.message : "Payload RelayGate tidak valid.",
    });
  }
}

export const POST = withApiHandler(async (req: NextRequest, _ctx, requestId) => {
  const limited = checkRateLimit({ key: `wh:${getClientIp(req)}`, limit: 300, windowMs: 60_000 });
  if (limited) {
    throw new ApiError({ status: 429, code: "RATE_LIMITED", message: "Batas laju webhook terlampaui." });
  }

  const rawBody = await req.text();

  const stdWebhookId = req.headers.get("webhook-id") ?? "";
  const stdTimestamp = req.headers.get("webhook-timestamp") ?? "";
  const stdSignature = req.headers.get("webhook-signature") ?? "";
  const relayDelivery = req.headers.get("x-relaygate-delivery") ?? "";
  const relayProvider = req.headers.get("x-relaygate-provider");
  const relayEventType = req.headers.get("x-relaygate-event-type");
  const relayHmacSig =
    req.headers.get("x-relaygate-signature") ?? req.headers.get("x-signature") ?? "";

  let providerName: string;
  let payload: WebhookPayload;

  if (stdSignature || (stdWebhookId && stdTimestamp)) {
    const check = verifyStandardWebhookSignature({
      webhookId: stdWebhookId,
      timestamp: stdTimestamp,
      signatureHeader: stdSignature,
      rawBody,
      secret: env.relaygateWebhookSecret(),
    });
    if (!check.ok) {
      throw new ApiError({
        status: check.code === "STALE_TIMESTAMP" ? 400 : 401,
        code: check.code,
        message:
          check.code === "STALE_TIMESTAMP"
            ? "Timestamp Standard Webhooks RelayGate di luar toleransi 5 menit."
            : "Tanda tangan Standard Webhooks RelayGate tidak valid.",
      });
    }

    const parsed = parseJsonBody(rawBody);
    const normalized = normalizeOrThrow({
      providerHeader: relayProvider,
      deliveryId: relayDelivery || stdWebhookId,
      eventTypeHeader: relayEventType,
      body: parsed,
    });

    if (normalized.kind === "ignored") {
      return NextResponse.json(
        { received: true, ignored: true, reason: normalized.reason },
        { status: 200, headers: { "X-Request-Id": requestId } }
      );
    }

    providerName = normalized.provider;
    payload = webhookSchema.parse(normalized.payload);
  } else if (relayDelivery && relayHmacSig) {
    if (!verifyRelayGateHmacSignature(rawBody, relayHmacSig, env.relaygateWebhookSecret())) {
      throw new ApiError({
        status: 401,
        code: "INVALID_SIGNATURE",
        message: "Tanda tangan HMAC RelayGate tidak valid.",
      });
    }

    const parsed = parseJsonBody(rawBody);
    const normalized = normalizeOrThrow({
      providerHeader: relayProvider,
      deliveryId: relayDelivery,
      eventTypeHeader: relayEventType,
      body: parsed,
    });

    if (normalized.kind === "ignored") {
      return NextResponse.json(
        { received: true, ignored: true, reason: normalized.reason },
        { status: 200, headers: { "X-Request-Id": requestId } }
      );
    }

    providerName = normalized.provider;
    payload = webhookSchema.parse(normalized.payload);
  } else {
    const signature = req.headers.get("x-gateway-signature") ?? "";
    const timestamp = req.headers.get("x-gateway-timestamp") ?? "";
    const gw = getPaymentGateway();

    const tsNum = Number(timestamp);
    if (!Number.isFinite(tsNum) || Math.abs(Math.floor(Date.now() / 1000) - tsNum) > 300) {
      throw new ApiError({
        status: 400,
        code: "STALE_TIMESTAMP",
        message: "Timestamp webhook di luar toleransi 5 menit.",
      });
    }

    if (!gw.verifyWebhookSignature(rawBody, signature, timestamp)) {
      throw new ApiError({
        status: 401,
        code: "INVALID_SIGNATURE",
        message: "Tanda tangan webhook tidak valid.",
      });
    }

    providerName = gw.providerName;
    payload = webhookSchema.parse(parseJsonBody(rawBody));
  }

  // Deduplicate on (provider, event_id) — AC-3.1.c
  const existing = await query<{ id: string }>(
    `SELECT id FROM webhook_events WHERE provider = $1 AND event_id = $2`,
    [providerName, payload.event_id]
  );

  if (existing.rows[0]) {
    await query(
      `UPDATE webhook_events SET status = 'IGNORED_DUPLICATE' WHERE id = $1 AND status = 'PROCESSED'`,
      [existing.rows[0].id]
    ).catch(() => undefined);
    return NextResponse.json(
      { received: true, duplicate: true },
      { status: 200, headers: { "X-Request-Id": requestId } }
    );
  }

  const ins = await query<{ id: string }>(
    `INSERT INTO webhook_events (provider, event_id, event_type, payload, signature_ok, status)
     VALUES ($1, $2, $3, $4::jsonb, true, 'RECEIVED')
     ON CONFLICT (provider, event_id) DO NOTHING
     RETURNING id`,
    [providerName, payload.event_id, payload.type, JSON.stringify(payload)]
  );

  if (ins.rows[0]) {
    await processPaymentWebhookEvent(ins.rows[0].id);
  }

  return NextResponse.json(
    { received: true, provider: providerName, event_id: payload.event_id },
    { status: 200, headers: { "X-Request-Id": requestId } }
  );
});
