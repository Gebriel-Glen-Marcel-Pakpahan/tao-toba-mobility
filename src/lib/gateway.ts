import crypto from "node:crypto";
import { env } from "./env";

export interface GatewayInvoiceRequest {
  externalId: string;
  amountIdr: number;
  description: string;
  expiresAt: Date;
  customerEmail: string;
}

export interface GatewayInvoiceResponse {
  gatewayInvoiceId: string;
  paymentUrl: string;
}

export interface GatewayRefundRequest {
  gatewayInvoiceId: string;
  amountIdr: number;
  idempotencyKey: string;
  reason: string;
}

export interface GatewayRefundResponse {
  gatewayRefundId: string;
  status: "PROCESSING" | "SUCCEEDED";
}

export interface PaymentGateway {
  readonly providerName: string;
  createInvoice(req: GatewayInvoiceRequest): Promise<GatewayInvoiceResponse>;
  requestRefund(req: GatewayRefundRequest): Promise<GatewayRefundResponse>;
  verifyWebhookSignature(rawBody: string, signature: string, timestampSec: string): boolean;
  signWebhookForTest(rawBody: string, timestampSec: number): string;
}

const TIMESTAMP_TOLERANCE_SEC = 5 * 60;

export class FakeGateway implements PaymentGateway {
  readonly providerName = "FAKE";

  async createInvoice(req: GatewayInvoiceRequest): Promise<GatewayInvoiceResponse> {
    const gatewayInvoiceId = `inv_fake_${crypto.randomBytes(8).toString("hex")}`;
    const paymentUrl = `${env.appBaseUrl()}/bayar/${encodeURIComponent(req.externalId)}`;
    return { gatewayInvoiceId, paymentUrl };
  }

  async requestRefund(req: GatewayRefundRequest): Promise<GatewayRefundResponse> {
    const gatewayRefundId = `ref_fake_${crypto.createHash("sha256").update(req.idempotencyKey).digest("hex").slice(0, 12)}`;
    return { gatewayRefundId, status: "SUCCEEDED" };
  }

  signWebhookForTest(rawBody: string, timestampSec: number): string {
    return crypto
      .createHmac("sha256", env.webhookSigningSecret())
      .update(`${timestampSec}.${rawBody}`)
      .digest("hex");
  }

  verifyWebhookSignature(rawBody: string, signature: string, timestampSec: string): boolean {
    const ts = Number(timestampSec);
    if (!Number.isFinite(ts)) return false;
    const nowSec = Math.floor(Date.now() / 1000);
    if (Math.abs(nowSec - ts) > TIMESTAMP_TOLERANCE_SEC) return false;
    const expected = this.signWebhookForTest(rawBody, ts);
    const a = Buffer.from(signature);
    const b = Buffer.from(expected);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
}

export function getPaymentGateway(): PaymentGateway {
  return new FakeGateway();
}
