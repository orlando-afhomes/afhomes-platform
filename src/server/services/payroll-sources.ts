import "server-only";
import { assemblePayrollInput } from "@/modules/commissions/payroll-inputs";
import { calculatePayroll } from "@/modules/commissions/payroll-calc";
import { loadMembersFull, loadSales, loadSeatVacancies, loadVerifiedPayments } from "@/server/repositories/records";
import { listIgpPayrollSources } from "./igp";
import { loadPayrollSettings } from "./payroll-settings";

/** The records every month is calculated from; the same for all months. */
export async function loadPayrollRecords() {
  const [members, vacancies, sales, payments, igp] = await Promise.all([
    loadMembersFull(), loadSeatVacancies(), loadSales(), loadVerifiedPayments(), listIgpPayrollSources(),
  ]);
  return { members, vacancies, sales, payments, igp };
}
export type PayrollRecords = Awaited<ReturnType<typeof loadPayrollRecords>>;

/** Assembles one month's Leader Payroll calculation, from fresh records unless the caller already read them for several months. */
export async function buildPayrollSources(month: string, withholds: Record<string, string>, records?: PayrollRecords) {
  const [{ members, vacancies, sales, payments, igp }, settings] = await Promise.all([records ?? loadPayrollRecords(), loadPayrollSettings(month)]);
  const { names, signedDates, input } = assemblePayrollInput({
    month, members, vacancies, sales, payments, igpSales: igp.sales, igpPayments: igp.payments,
    settings, withholds, unsupportedContracts: igp.unverifiedSaleIds.map((id) => ({ id })),
  });
  return { names, signedDates, effectiveDate: settings.effectiveDate, override: settings.override, positionRates: settings.positionRates, calculation: calculatePayroll(input) };
}
