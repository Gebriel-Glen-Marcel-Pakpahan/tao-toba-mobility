// Pure cancellation refund policy calculation (PRD F6, BR-13)

export interface RefundPolicyConfig {
  fullRefundHours: number;
  partialRefundHours: number;
  partialRefundPercent: number;
}

export const DEFAULT_REFUND_POLICY: RefundPolicyConfig = {
  fullRefundHours: 48,
  partialRefundHours: 24,
  partialRefundPercent: 50,
};

export interface RefundCalculation {
  rentalRefundIdr: number;
  depositRefundIdr: number;
  totalRefundIdr: number;
  policyLabel: string;
}

export function calculateCancellationRefund(opts: {
  rentalTotalIdr: number;
  depositIdr: number;
  startAt: Date;
  cancelledAt: Date;
  cancelledByOperator?: boolean;
  isNoShow?: boolean;
  overridePercent?: number;
  config?: RefundPolicyConfig;
}): RefundCalculation {
  const cfg = opts.config ?? DEFAULT_REFUND_POLICY;

  if (opts.cancelledByOperator) {
    return {
      rentalRefundIdr: opts.rentalTotalIdr,
      depositRefundIdr: opts.depositIdr,
      totalRefundIdr: opts.rentalTotalIdr + opts.depositIdr,
      policyLabel: "100_PERCENT_OPERATOR_CANCEL",
    };
  }

  if (typeof opts.overridePercent === "number") {
    const rentalRefundIdr = Math.round((opts.rentalTotalIdr * opts.overridePercent) / 100);
    return {
      rentalRefundIdr,
      depositRefundIdr: opts.depositIdr,
      totalRefundIdr: rentalRefundIdr + opts.depositIdr,
      policyLabel: `MANUAL_OVERRIDE_${opts.overridePercent}_PERCENT`,
    };
  }

  if (opts.isNoShow) {
    return {
      rentalRefundIdr: 0,
      depositRefundIdr: opts.depositIdr,
      totalRefundIdr: opts.depositIdr,
      policyLabel: "0_PERCENT_NO_SHOW",
    };
  }

  const hoursBeforePickup = (opts.startAt.getTime() - opts.cancelledAt.getTime()) / 3_600_000;

  if (hoursBeforePickup >= cfg.fullRefundHours) {
    return {
      rentalRefundIdr: opts.rentalTotalIdr,
      depositRefundIdr: opts.depositIdr,
      totalRefundIdr: opts.rentalTotalIdr + opts.depositIdr,
      policyLabel: `100_PERCENT_GE_${cfg.fullRefundHours}H`,
    };
  }

  if (hoursBeforePickup >= cfg.partialRefundHours) {
    const rentalRefundIdr = Math.round((opts.rentalTotalIdr * cfg.partialRefundPercent) / 100);
    return {
      rentalRefundIdr,
      depositRefundIdr: opts.depositIdr,
      totalRefundIdr: rentalRefundIdr + opts.depositIdr,
      policyLabel: `${cfg.partialRefundPercent}_PERCENT_${cfg.partialRefundHours}_TO_${cfg.fullRefundHours}H`,
    };
  }

  return {
    rentalRefundIdr: 0,
    depositRefundIdr: opts.depositIdr,
    totalRefundIdr: opts.depositIdr,
    policyLabel: `0_PERCENT_LT_${cfg.partialRefundHours}H`,
  };
}
