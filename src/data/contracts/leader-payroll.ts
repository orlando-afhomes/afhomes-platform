import type { AllowanceStretch, AllowanceTerms, AllowanceTotals } from "@/modules/commissions/allowances";

export type PayrollPaymentView = {
  id: string;
  amountCentavos: number;
  paidOn: string;
  method: string;
  reference: string;
  proofId: string;
  confirmed: boolean;
};

export type PayrollCorrectionView = {
  id: string;
  reference: string;
  reason: string;
  date: string;
  postingMonth: string;
  baCentavos: number;
  paCentavos: number;
  pbCentavos: number;
};

export type PayrollRowView = {
  memberId: string;
  memberName: string;
  position: "SM" | "SSM" | "SVD";
  result: AllowanceTotals;
  /** Full-month position thresholds in centavos; null when not recorded in the snapshot. */
  appliedTargets: Pick<AllowanceTerms, "baTarget" | "paTarget" | "pbTarget"> | null;
  /** Verified business effective date, not the settings update or appointment date. */
  rateEffectiveDate: string | null;
  /** The leader's own rate applied to this month; null when the position rate applies or the snapshot did not record it. */
  override: { ba: number | null; pa: number | null; pbRateBp: number | null } | null;
  qualifying: AllowanceStretch;
  extended: AllowanceStretch;
  sources: { kind: string; id: string; date: string; amountCentavos: number }[];
  issues: string[];
  withholdingReason?: string;
  deductionsCentavos: number;
  adjustmentsCentavos: number;
  /** Early BA paid above the previous month's final BA, deducted from this month's BA (doc 08 §16.1). */
  carriedEarlyBaCentavos: number;
  corrections: PayrollCorrectionView[];
  netCentavos: number;
  confirmedCentavos: number;
  balanceCentavos: number;
  excessEarlyBaCentavos: number;
  status: "Calculated" | "Released" | "Partially Paid" | "Paid";
  payments: PayrollPaymentView[];
  advances: { id: string; amountCentavos: number; approved: boolean }[];
};

/** One position's configured allowance rates and targets for the month, whether or not a leader holds it. */
export type PositionRate = Pick<AllowanceTerms, "ba" | "pa" | "pbRateBp" | "baTarget" | "paTarget" | "pbTarget"> & {
  position: PayrollRowView["position"];
  effectiveDate: string | null;
};

/** The year's months up to one month, for the report graphs. */
export type LeaderPayrollHistory = {
  months: { month: string; lifecycle: LeaderPayrollView["lifecycle"]; rows: Pick<PayrollRowView, "memberId" | "memberName" | "position" | "result">[] }[];
};

export type LeaderPayrollView = {
  month: string;
  /** Null when the closed month did not record them, or the viewer is not payroll staff. */
  positionRates: PositionRate[] | null;
  rows: PayrollRowView[];
  issues: string[];
  lifecycle: "draft" | "closed" | "released";
  liveEnabled: boolean;
  canPrepare: boolean;
  canApprove: boolean;
  canWithhold: boolean;
  canRecordPayment: boolean;
  canConfirmPayment: boolean;
  canRequestEarly: boolean;
  canApproveEarly: boolean;
  canCorrect: boolean;
  canViewProof: boolean;
};
