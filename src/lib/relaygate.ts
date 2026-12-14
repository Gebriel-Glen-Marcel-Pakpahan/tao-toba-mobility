import crypto from "node:crypto";
import type { WebhookPayload } from "@/services/payment-processor";

const TIMESTAMP_TOLERANCE_SEC = 5 * 60;

export type RelayGateNormalizedResult =
  | { kind: "event"; provider: string; payload: WebhookPayload }
  | { kind: "ignored"; provider: string; reason: string };

export function signStandardWebhook(
  webhookId: string,
  timestampSec: number,
  rawBody: string,
  secret: string
): string {
  const mac = crypto
    .createHmac("sha256", secret)
    .update(`${webhookId}.${timestampSec}.${rawBody}`)
    .digest("base64");
  return `v1,${mac}`;
}

export function verifyStandardWebhookSignature(opts: {
  webhookId: string;
  timestamp: string;
  signatureHeader: string;
  rawBody: string;
  secret: string;
  nowSec?: number;
}): { ok: true } | { ok: false; code: "STALE_TIMESTAMP" | "INVALID_SIGNATURE" } {
  const ts = Number(opts.timestamp);
  const nowSec = opts.nowSec ?? Math.floor(Date.now() / 1000);
  if (!Number.isFinite(ts) || Math.abs(nowSec - ts) > TIMESTAMP_TOLERANCE_SEC) {
    return { ok: false, code: "STALE_TIMESTAMP" };
  }
  if (!opts.webhookId || !opts.signatureHeader || !opts.secret) {
    return { ok: false, code: "INVALID_SIGNATURE" };
  }

  const expected = signStandardWebhook(opts.webhookId, ts, opts.rawBody, opts.secret);
  const expectedBuf = Buffer.from(expected);

  for (const candidate of opts.signatureHeader.trim().split(/\s+/)) {
    const candidateBuf = Buffer.from(candidate);
    if (
      candidateBuf.length === expectedBuf.length &&
      crypto.timingSafeEqual(candidateBuf, expectedBuf)
    ) {
      return { ok: true };
    }
  }
  return { ok: false, code: "INVALID_SIGNATURE" };
}

export function verifyRelayGateHmacSignature(
  rawBody: string,
  signatureHeader: string,
  secret: string
): boolean {
  if (!signatureHeader || !secret) return false;
  const cleaned = signatureHeader.trim().replace(/^sha256=/i, "");
  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  const a = Buffer.from(cleaned.toLowerCase());
  const b = Buffer.from(expected.toLowerCase());
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : null;
}

function asStr(v: unknown): string {
  if (typeof v === "string") return v.trim();
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  return "";
}

function asIntAmount(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v) && v >= 0) return Math.round(v);
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v.trim());
    if (Number.isFinite(n) && n >= 0) return Math.round(n);
  }
  return null;
}

function mapPaymentEventType(
  statusRaw: string
): "payment.paid" | "payment.expired" | "payment.failed" | "ignore" {
  const s = statusRaw.trim().toLowerCase();

  if (s === "payment.paid" || s === "paid" || s === "settled" || s === "succeeded" || s === "successful" || s === "success") {
    return "payment.paid";
  }
  if (s === "payment.expired" || s === "expired") {
    return "payment.expired";
  }
  if (s === "payment.failed" || s === "failed" || s === "failure" || s === "cancelled" || s === "canceled") {
    return "payment.failed";
  }
  return "ignore";
}

export function normalizeRelayGatePayload(opts: {
  providerHeader?: string | null;
  deliveryId?: string | null;
  eventTypeHeader?: string | null;
  body: unknown;
}): RelayGateNormalizedResult {
  const root = asRecord(opts.body);
  if (!root) {
    throw new Error("Payload webhook bukan objek JSON.");
  }

  const provider = (opts.providerHeader?.trim() || "relaygate").toLowerCase();
  if (provider === "midtrans") {
    throw new Error("Provider midtrans dinonaktifkan.");
  }

  const isCanonical = "raw_payload" in root && ("event_type" in root || "external_id" in root);
  const raw = (isCanonical ? asRecord(root.raw_payload) : root) ?? root;

  const orderObj = asRecord(raw.order);
  const txObj = asRecord(raw.transaction);
  const dataObj = asRecord(raw.data);

  const rawStatus =
    asStr(raw.type) ||
    asStr(raw.status) ||
    asStr(txObj?.status) ||
    asStr(root.event_type) ||
    asStr(opts.eventTypeHeader);

  const mappedType = mapPaymentEventType(rawStatus);
  if (mappedType === "ignore") {
    return {
      kind: "ignored",
      provider: `RELAYGATE:${provider.toUpperCase()}`,
      reason: `NON_TERMINAL_STATUS:${rawStatus || "UNKNOWN"}`,
    };
  }

  const externalId =
    asStr(raw.external_id) ||
    asStr(orderObj?.invoice_number) ||
    asStr(dataObj?.external_id) ||
    asStr(root.external_id);

  const gatewayInvoiceId =
    asStr(raw.gateway_invoice_id) ||
    asStr(raw.id) ||
    asStr(txObj?.original_request_id) ||
    asStr(dataObj?.id) ||
    externalId;

  const amount =
    asIntAmount(raw.paid_amount) ??
    asIntAmount(raw.amount) ??
    asIntAmount(orderObj?.amount) ??
    asIntAmount(dataObj?.amount) ??
    asIntAmount(root.amount);

  if (!externalId || amount === null) {
    throw new Error("Payload RelayGate tidak memuat external_id atau nominal amount yang valid.");
  }

  const currency = (asStr(raw.currency) || asStr(root.currency) || "IDR").toUpperCase();
  if (currency !== "IDR") {
    throw new Error(`Mata uang tidak didukung: ${currency}.`);
  }

  const eventId =
    asStr(opts.deliveryId) ||
    asStr(raw.event_id) ||
    `${provider}:${externalId}:${mappedType}`;

  const method =
    asStr(raw.payment_method) ||
    asStr(raw.method) ||
    asStr(asRecord(raw.channel)?.id) ||
    undefined;

  const fee = asIntAmount(raw.fee) ?? undefined;
  const paidAt =
    asStr(raw.paid_at) ||
    asStr(txObj?.date) ||
    undefined;

  return {
    kind: "event",
    provider: `RELAYGATE:${provider.toUpperCase()}`,
    payload: {
      event_id: eventId,
      type: mappedType,
      external_id: externalId,
      gateway_invoice_id: gatewayInvoiceId || externalId,
      amount,
      currency: "IDR",
      method,
      fee,
      paid_at: paidAt,
    },
  };
}
