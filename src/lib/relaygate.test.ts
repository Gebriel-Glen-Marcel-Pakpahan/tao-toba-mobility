import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  normalizeRelayGatePayload,
  signStandardWebhook,
  verifyRelayGateHmacSignature,
  verifyStandardWebhookSignature,
} from "./relaygate";

describe("RelayGate Standard Webhooks verification", () => {
  const secret = "relaygate-test-secret-key-32chars";
  const body = JSON.stringify({ event_type: "settlement", external_id: "tx_1" });

  it("verifies valid RelayGate Standard Webhooks signature", () => {
    const now = 1_795_100_000;
    const msgId = "msg_ev_12345";
    const sig = signStandardWebhook(msgId, now, body, secret);

    const res = verifyStandardWebhookSignature({
      webhookId: msgId,
      timestamp: String(now),
      signatureHeader: sig,
      rawBody: body,
      secret,
      nowSec: now + 30,
    });
    expect(res).toEqual({ ok: true });
  });

  it("rejects tampered body and stale timestamps (>300s)", () => {
    const now = 1_795_100_000;
    const msgId = "msg_ev_12345";
    const sig = signStandardWebhook(msgId, now, body, secret);

    expect(
      verifyStandardWebhookSignature({
        webhookId: msgId,
        timestamp: String(now),
        signatureHeader: sig,
        rawBody: body + " ",
        secret,
        nowSec: now + 10,
      })
    ).toEqual({ ok: false, code: "INVALID_SIGNATURE" });

    expect(
      verifyStandardWebhookSignature({
        webhookId: msgId,
        timestamp: String(now - 301),
        signatureHeader: sig,
        rawBody: body,
        secret,
        nowSec: now,
      })
    ).toEqual({ ok: false, code: "STALE_TIMESTAMP" });
  });

  it("verifies generic RelayGate HMAC-SHA256 hex signatures", () => {
    const hex = crypto.createHmac("sha256", secret).update(body).digest("hex");
    expect(verifyRelayGateHmacSignature(body, hex, secret)).toBe(true);
    expect(verifyRelayGateHmacSignature(body, `sha256=${hex}`, secret)).toBe(true);
    expect(verifyRelayGateHmacSignature(body, "deadbeef", secret)).toBe(false);
  });
});

describe("RelayGate CanonicalEnvelope payload normalization", () => {
  it("rejects disabled midtrans provider", () => {
    expect(() =>
      normalizeRelayGatePayload({
        providerHeader: "midtrans",
        deliveryId: "ev_mt_001",
        body: {
          event_type: "settlement",
          external_id: "mt-tx-999",
          amount: 450000,
          currency: "IDR",
          raw_payload: {
            order_id: "TTM-20261120-ABCD",
            transaction_status: "settlement",
            gross_amount: "450000.00",
          },
        },
      })
    ).toThrow(/midtrans/i);
  });

  it("ignores non-terminal pending notifications safely without triggering DLQ", () => {
    const res = normalizeRelayGatePayload({
      providerHeader: "xendit",
      deliveryId: "ev_xd_pending",
      body: {
        event_type: "PENDING",
        external_id: "inv_xd_pending",
        amount: 450000,
        currency: "IDR",
        raw_payload: {
          external_id: "TTM-20261120-ABCD",
          status: "PENDING",
          amount: 450000,
        },
      },
    });

    expect(res.kind).toBe("ignored");
  });

  it("normalizes Xendit PAID and EXPIRED envelopes", () => {
    const paid = normalizeRelayGatePayload({
      providerHeader: "xendit",
      deliveryId: "ev_xd_001",
      body: {
        event_type: "PAID",
        external_id: "inv_xd_77",
        amount: 500000,
        currency: "IDR",
        raw_payload: {
          id: "inv_xd_77",
          external_id: "TTM-20261120-XYZZ",
          status: "PAID",
          paid_amount: 500000,
          currency: "IDR",
          payment_method: "QRIS",
          paid_at: "2026-11-20T10:00:00.000Z",
        },
      },
    });

    expect(paid.kind).toBe("event");
    if (paid.kind === "event") {
      expect(paid.provider).toBe("RELAYGATE:XENDIT");
      expect(paid.payload).toMatchObject({
        type: "payment.paid",
        external_id: "TTM-20261120-XYZZ",
        gateway_invoice_id: "inv_xd_77",
        amount: 500000,
        method: "QRIS",
      });
    }

    const expired = normalizeRelayGatePayload({
      providerHeader: "xendit",
      deliveryId: "ev_xd_002",
      body: {
        event_type: "EXPIRED",
        external_id: "inv_xd_78",
        amount: 500000,
        currency: "IDR",
        raw_payload: {
          id: "inv_xd_78",
          external_id: "TTM-20261120-EXPD",
          status: "EXPIRED",
          amount: 500000,
          currency: "IDR",
        },
      },
    });

    expect(expired.kind).toBe("event");
    if (expired.kind === "event") {
      expect(expired.payload.type).toBe("payment.expired");
      expect(expired.payload.external_id).toBe("TTM-20261120-EXPD");
    }
  });
});
