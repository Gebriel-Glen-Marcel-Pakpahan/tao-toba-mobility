import { query } from "./db";
import { DEFAULT_REFUND_POLICY, type RefundPolicyConfig } from "@/domain/refund";

export interface SystemPolicy {
  refund: RefundPolicyConfig;
  holdVerificationHours: number;
  paymentTtlMinutes: number;
  lateToleranceMinutes: number;
  minLeadHours: number;
  maxActivePrepaidBookings: number;
}

export const DEFAULT_SYSTEM_POLICY: SystemPolicy = {
  refund: DEFAULT_REFUND_POLICY,
  holdVerificationHours: 12,
  paymentTtlMinutes: 60,
  lateToleranceMinutes: 60,
  minLeadHours: 0,
  maxActivePrepaidBookings: 2,
};

export async function loadSystemPolicy(): Promise<SystemPolicy> {
  try {
    const res = await query<{ key: string; value_json: unknown }>(
      `SELECT key, value_json FROM policy_configs`
    );
    const map = new Map(res.rows.map((r) => [r.key, r.value_json]));
    const refund = (map.get("refund_policy") as RefundPolicyConfig | undefined) ?? DEFAULT_REFUND_POLICY;
    const timing = (map.get("timing_policy") as Partial<SystemPolicy> | undefined) ?? {};
    return {
      refund,
      holdVerificationHours: timing.holdVerificationHours ?? DEFAULT_SYSTEM_POLICY.holdVerificationHours,
      paymentTtlMinutes: timing.paymentTtlMinutes ?? DEFAULT_SYSTEM_POLICY.paymentTtlMinutes,
      lateToleranceMinutes: timing.lateToleranceMinutes ?? DEFAULT_SYSTEM_POLICY.lateToleranceMinutes,
      minLeadHours: 0,
      maxActivePrepaidBookings:
        timing.maxActivePrepaidBookings ?? DEFAULT_SYSTEM_POLICY.maxActivePrepaidBookings,
    };
  } catch {
    return DEFAULT_SYSTEM_POLICY;
  }
}
