import { NextResponse } from "next/server";

export type ErrorCode =
  | "VALIDATION_FAILED"
  | "UPLOAD_INCOMPLETE"
  | "STALE_TIMESTAMP"
  | "UNAUTHORIZED"
  | "INVALID_SIGNATURE"
  | "FORBIDDEN"
  | "EMAIL_NOT_VERIFIED"
  | "NOT_FOUND"
  | "UPLOAD_TIMEOUT"
  | "VEHICLE_UNAVAILABLE"
  | "QUOTE_EXPIRED"
  | "PRICE_CHANGED"
  | "DUPLICATE_ACTIVE_BOOKING"
  | "INVALID_STATE"
  | "ALREADY_RECORDED"
  | "ALREADY_RATED"
  | "PROMO_ALREADY_USED"
  | "EXTENSION_UNAVAILABLE"
  | "EXTENSION_IN_PROGRESS"
  | "PERIOD_ALREADY_CLOSED"
  | "PAYLOAD_TOO_LARGE"
  | "UNSUPPORTED_MEDIA_TYPE"
  | "FILE_REJECTED"
  | "DOCUMENTS_INCOMPLETE"
  | "PROMO_NOT_ELIGIBLE"
  | "REFERRAL_SELF_USE"
  | "PAYMENT_LIMIT_REACHED"
  | "RATE_LIMITED"
  | "INTERNAL_ERROR"
  | "GATEWAY_UNAVAILABLE"
  | "SERVICE_UNAVAILABLE"
  | "GATEWAY_TIMEOUT";

export interface ErrorDetail {
  field?: string;
  issue: string;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly details: ErrorDetail[];
  readonly extra?: Record<string, unknown>;

  constructor(opts: {
    status: number;
    code: ErrorCode;
    message: string;
    details?: ErrorDetail[];
    extra?: Record<string, unknown>;
  }) {
    super(opts.message);
    this.status = opts.status;
    this.code = opts.code;
    this.details = opts.details ?? [];
    this.extra = opts.extra;
  }
}

export function jsonError(err: ApiError, requestId: string, headers?: Record<string, string>): NextResponse {
  return NextResponse.json(
    {
      error: {
        code: err.code,
        message: err.message,
        details: err.details,
        ...(err.extra ?? {}),
        request_id: requestId,
      },
    },
    {
      status: err.status,
      headers: {
        "X-Request-Id": requestId,
        ...headers,
      },
    }
  );
}

export type AlertCode =
  | "ALR-05"
  | "ALR-06"
  | "ALR-07"
  | "ALR-09"
  | "ALR-10"
  | "ALR-11"
  | "ALR-13";

export function logAlert(code: AlertCode, message: string, context: Record<string, unknown>): void {
  const entry = {
    level: "alert",
    alert_code: code,
    message,
    context,
    timestamp: new Date().toISOString(),
  };
  process.stderr.write(JSON.stringify(entry) + "\n");
}
