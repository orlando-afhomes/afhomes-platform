import type { AllowanceStretch, AllowanceTotals } from "@/modules/commissions/allowances";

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

export type LeaderPayrollView = {
  month: string;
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
