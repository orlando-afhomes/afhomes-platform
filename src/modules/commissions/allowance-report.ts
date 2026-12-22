import type { PayrollRowView } from "@/data/contracts/leader-payroll";

/** The Leader Allowances report. The screen and the export share the rows; these columns and the note are for the export. */
export const ALLOWANCE_COLUMNS = ["Position", "Effective Date", "BA", "PA", "PB", "Others", "Target", "Collected"] as const;
export const ALLOWANCE_TARGETS = [["BA", "baTarget"], ["PA", "paTarget"], ["PB", "pbTarget"]] as const;
export const ALLOWANCE_NOTE = "Collected shows allowance credits, including eligible inherited-account credit, not company cash receipts. The same receipt can count at more than one position. Targets are full-month thresholds per leader. A target is met when team sales reach it and collections reach 40% of it, both adjusted to the days in each period.";

export type AllowanceReportRow = Pick<PayrollRowView, "position" | "result"> & Partial<Pick<PayrollRowView, "qualifying" | "extended">> & {
  id: string;
  leader?: string;
  needsReview?: boolean;
  /** Set when the Basic Allowance is withheld for this month. */
  withholdingReason?: string;
  /** An ISO date, or null when none is recorded. */
  effectiveDate: string | null;
  targets: PayrollRowView["appliedTargets"];
  collectedCentavos: number;
};

export function individualAllowanceRow(row: PayrollRowView): AllowanceReportRow {
  const { qualifying, extended } = row;
  return {
    id: row.memberId, leader: row.memberName, position: row.position, result: row.result, qualifying, extended,
    needsReview: row.issues.length > 0, withholdingReason: row.withholdingReason,
    effectiveDate: row.rateEffectiveDate, targets: row.appliedTargets ?? null,
    collectedCentavos: qualifying.collectionsCentavos + qualifying.assumedCreditCentavos + extended.collectionsCentavos + extended.assumedCreditCentavos,
  };
}

/** The By Position report: each position's configured rate, target and effective date, one line per allowance. */
export const POSITION_RATE_COLUMNS = ["Position", "Allowance", "Rate", "Target", "Effective Date"] as const;
export const ALLOWANCE_KINDS = [
  { label: "Basic Allowance (BA)", target: "baTarget", amount: "ba", result: "baCentavos" },
  { label: "Performance Allowance (PA)", target: "paTarget", amount: "pa", result: "paCentavos" },
  { label: "Performance Bonus (PB)", target: "pbTarget", amount: "pbRateBp", result: "pbCentavos" },
] as const;
