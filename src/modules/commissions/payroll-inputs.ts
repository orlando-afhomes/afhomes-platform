import { approvedCollectionMilestone } from "@/modules/finance/rules";
import type { Payment } from "@/modules/finance/types";
import type { IgpSale } from "@/modules/igp/types";
import type { OrgMember } from "@/modules/organization/types";
import type { Sale } from "@/modules/sales/types";
import { VIP_CLOSED_DEAL_THRESHOLD_BP } from "@/modules/sales/rules";
import type { PayrollBlocker, PayrollCollection, PayrollInput, PayrollMember, PayrollSale } from "./payroll-calc";
import type { PayrollProfile, PayrollPosition } from "./payroll-settings";
import type { AllowanceTerms } from "./allowances";

export type PayrollSettingsInput = {
  profiles: readonly PayrollProfile[];
  positionTerms?: Partial<Record<PayrollPosition, { terms: AllowanceTerms }>>;
};

/**
 * Turns the platform's own records into one month of Leader Payroll input. Pure: the caller loads
 * the rows. A sale that became a Closed Deal in the month contributes contract value once; every
 * verified receipt contributes to the month it was counted in, including installments on sales that
 * closed earlier. Nothing is inferred from a missing date: the month is flagged for review instead.
 */
export function assemblePayrollInput(source: {
  month: string;
  members: readonly OrgMember[];
  vacancies: PayrollInput["vacancies"];
  sales: readonly Sale[];
  payments: readonly Payment[];
  igpSales: readonly IgpSale[];
  igpPayments: readonly Payment[];
  settings: PayrollSettingsInput;
  withholds: Record<string, string>;
  /** IGP sales whose receipts the platform could not verify or attribute (from the IGP reader). */
  unsupportedContracts: readonly { id: string }[];
}) {
  const { month } = source;
  const blockers: PayrollBlocker[] = source.unsupportedContracts.map((sale) => ({ code: "igp_receipts_need_review", sourceId: sale.id }));
  const profiles = new Map(source.settings.profiles.map((profile) => [profile.memberId, profile]));
  const names = new Map(source.members.map((member) => [member.id, member.displayName]));
  const signedDates = new Map(source.members.map((member) => [member.id, member.clawbackAddendumSignedDate]));
  const sales: PayrollSale[] = [];
  const collections: PayrollCollection[] = [];
  const linked = new Set(source.sales.map((sale) => sale.contractId));

  for (const payment of source.payments) {
    if (!linked.has(payment.contractId)) blockers.push({ code: "receipt_without_sale", sourceId: payment.id });
  }

  function collect(saleId: string, payments: readonly Payment[]) {
    for (const payment of payments) {
      if (payment.purpose === "credit_transfer") continue;
      if (!payment.countedDate) {
        if (payment.paidDate.startsWith(month) || payment.verifiedDate?.startsWith(month)) blockers.push({ code: "missing_counted_date", sourceId: payment.id });
        continue;
      }
      collections.push({ id: payment.id, saleId, date: payment.countedDate, amountCentavos: payment.amountCentavos });
      for (const adjustment of payment.adjustments) {
        collections.push({ id: adjustment.id, saleId, date: adjustment.date, amountCentavos: -adjustment.amountCentavos });
      }
    }
  }

  const byContract = new Map<string, Payment[]>();
  for (const payment of source.payments) {
    const list = byContract.get(payment.contractId) ?? [];
    list.push(payment);
    byContract.set(payment.contractId, list);
  }
  for (const sale of source.sales) {
    const payments = byContract.get(sale.contractId) ?? [];
    const milestone = sale.status === "confirmed"
      ? approvedCollectionMilestone(sale.valueCentavos, payments, sale.closedDealThresholdBp ?? VIP_CLOSED_DEAL_THRESHOLD_BP) : null;
    sales.push({ id: sale.id, product: "VIP", saleDate: sale.recordedDate, closedDealDate: milestone?.countedDate ?? null, tcpCentavos: sale.valueCentavos, sellerMemberId: sale.sellerMemberId, referrerMemberId: sale.referrerMemberId });
    collect(sale.id, payments);
  }

  const igpBySale = new Map<string, Payment[]>();
  for (const payment of source.igpPayments) {
    const list = igpBySale.get(payment.contractId) ?? [];
    list.push(payment);
    igpBySale.set(payment.contractId, list);
  }
  for (const sale of source.igpSales) {
    sales.push({ id: sale.id, product: "IGP", saleDate: sale.date, closedDealDate: sale.status === "approved" ? sale.closedDealDate : null, tcpCentavos: sale.priceCentavos, sellerMemberId: sale.sellerMemberId, referrerMemberId: sale.referrerMemberId });
    collect(sale.id, igpBySale.get(sale.id) ?? []);
  }

  const members: PayrollMember[] = source.members.map((member) => {
    const profile = profiles.get(member.id);
    const override = profile?.overrides;
    if (profile && member.status === "inactive" && !profile.engagementEndDate) {
      blockers.push({ code: "missing_engagement_end", sourceId: member.id });
    }
    if (profile && member.status === "suspended" && profile.suspensionPeriods.length === 0) {
      blockers.push({ code: "missing_suspension_period", sourceId: member.id });
    }
    return {
      id: member.id, parentId: member.parentId, position: member.designation, contractStartDate: member.contractStartDate,
      appointmentDate: profile?.position === member.designation ? profile.appointmentDate : undefined,
      engagementEndDate: profile ? profile.engagementEndDate : undefined,
      suspensionPeriods: profile?.suspensionPeriods,
      withholdingReason: source.withholds[member.id],
      overrides: {
        ...(override?.ba != null ? { ba: override.ba } : {}),
        ...(override?.pa != null ? { pa: override.pa } : {}),
        ...(override?.pbRateBp != null ? { pbRateBp: override.pbRateBp } : {}),
      },
    };
  });

  const terms = source.settings.positionTerms;
  return {
    names, signedDates,
    input: {
      month, members, vacancies: source.vacancies, sales, collections, blockers,
      ...(terms ? { terms: { SM: terms.SM?.terms, SSM: terms.SSM?.terms, SVD: terms.SVD?.terms } as PayrollInput["terms"] } : {}),
    } satisfies PayrollInput,
  };
}
