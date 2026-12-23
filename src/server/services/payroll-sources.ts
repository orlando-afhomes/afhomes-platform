import "server-only";
import { assemblePayrollInput } from "@/modules/commissions/payroll-inputs";
import { calculatePayroll } from "@/modules/commissions/payroll-calc";
import { loadMembersFull, loadSales, loadSeatVacancies, loadVerifiedPayments } from "@/server/repositories/records";
import { listIgpPayrollSources } from "./igp";
import { loadPayrollSettings } from "./payroll-settings";

/** Loads the records and assembles one month's Leader Payroll calculation. */
export async function buildPayrollSources(month: string, withholds: Record<string, string>) {
  const [members, vacancies, sales, payments, igp, settings] = await Promise.all([
    loadMembersFull(), loadSeatVacancies(), loadSales(), loadVerifiedPayments(), listIgpPayrollSources(), loadPayrollSettings(month),
  ]);
  const { names, signedDates, input } = assemblePayrollInput({
    month, members, vacancies, sales, payments, igpSales: igp.sales, igpPayments: igp.payments,
    settings, withholds, unsupportedContracts: igp.unverifiedSaleIds.map((id) => ({ id })),
  });
  return { names, signedDates, effectiveDate: settings.effectiveDate, override: settings.override, positionRates: settings.positionRates, calculation: calculatePayroll(input) };
}
