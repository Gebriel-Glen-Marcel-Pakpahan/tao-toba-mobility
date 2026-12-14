// Pure monthly reconciliation & revenue share calculator (PRD F10, BR-07 s.d. BR-09)

export interface ReconciliationInput {
  vehicleNormalSubtotalIdr: number;
  driverSubtotalIdr: number;
  discountIdr: number;
  partnerSharePct: number;
  referralRewardPct: number;
  hasReferralPartner: boolean;
  gatewayFeeIdr: number;
  externalServiceValueIdr?: number;
  externalCommissionPct?: number;
}

export interface ReconciliationBreakdown {
  normalVehicleSubtotalIdr: number;
  partnerShareIdr: number;
  driverWageIdr: number;
  grossBusinessCommissionIdr: number;
  businessCommissionAfterDiscountIdr: number;
  referralRewardIdr: number;
  gatewayFeeIdr: number;
  netBusinessCommissionIdr: number;
  externalCommissionIdr: number;
}

export function calculateOrderReconciliation(input: ReconciliationInput): ReconciliationBreakdown {
  const normalVehicleSubtotalIdr = input.vehicleNormalSubtotalIdr;
  const partnerShareIdr = Math.round((normalVehicleSubtotalIdr * input.partnerSharePct) / 100);
  const driverWageIdr = input.driverSubtotalIdr;
  const grossBusinessCommissionIdr = normalVehicleSubtotalIdr - partnerShareIdr;
  const businessCommissionAfterDiscountIdr = grossBusinessCommissionIdr - input.discountIdr;
  const referralRewardIdr = input.hasReferralPartner
    ? Math.round((businessCommissionAfterDiscountIdr * input.referralRewardPct) / 100)
    : 0;
  const gatewayFeeIdr = input.gatewayFeeIdr;
  const netBusinessCommissionIdr =
    businessCommissionAfterDiscountIdr - referralRewardIdr - gatewayFeeIdr;
  const externalCommissionIdr =
    input.externalServiceValueIdr && input.externalCommissionPct
      ? Math.round((input.externalServiceValueIdr * input.externalCommissionPct) / 100)
      : 0;

  return {
    normalVehicleSubtotalIdr,
    partnerShareIdr,
    driverWageIdr,
    grossBusinessCommissionIdr,
    businessCommissionAfterDiscountIdr,
    referralRewardIdr,
    gatewayFeeIdr,
    netBusinessCommissionIdr,
    externalCommissionIdr,
  };
}

export interface PayoutCsvRow {
  booking_code: string;
  period: string;
  recipient_type: string;
  recipient_name: string;
  line_kind: string;
  base_idr: number;
  percent: number;
  amount_idr: number;
  gateway_fee_idr: number;
  status: string;
}

function escapeCsvCell(val: string | number): string {
  const s = String(val);
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function serializePayoutCsv(rows: readonly PayoutCsvRow[]): string {
  const header =
    "booking_code,period,recipient_type,recipient_name,line_kind,base_idr,percent,amount_idr,gateway_fee_idr,status";
  const lines = rows.map((r) =>
    [
      r.booking_code,
      r.period,
      r.recipient_type,
      r.recipient_name,
      r.line_kind,
      r.base_idr,
      r.percent,
      r.amount_idr,
      r.gateway_fee_idr,
      r.status,
    ]
      .map(escapeCsvCell)
      .join(",")
  );
  return [header, ...lines].join("\n") + "\n";
}
