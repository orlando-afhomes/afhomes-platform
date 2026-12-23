import type { AllowanceTerms } from "@/modules/commissions/allowances";
import type { AllowancePeriodStatus } from "@/modules/commissions/allowance-rates";
import type { PayrollPosition } from "@/modules/commissions/payroll-settings";

type PeriodState = { version: number; status: AllowancePeriodStatus; canEdit: boolean; canDelete: boolean };

export type AllowanceRateRow = PeriodState & { position: PayrollPosition; startMonth: string | null; terms: AllowanceTerms };
export type AllowanceOverrideRow = PeriodState & {
  memberId: string; memberName: string; position: string; startMonth: string;
  ba: number | null; pa: number | null; pbRateBp: number | null;
};
export type AllowanceRatesView = {
  currentMonth: string; positions: AllowanceRateRow[]; overrides: AllowanceOverrideRow[];
  /** IST leaders an override can be added for. */
  leaders: { memberId: string; name: string; position: string }[];
};
