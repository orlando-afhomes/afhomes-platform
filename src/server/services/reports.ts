import "server-only";
import { paymentCountedDate, periodCollections } from "@/modules/finance/rules";
import { commissionMovement } from "@/modules/reports/commission-movement";
import { teamMovement } from "@/modules/reports/team-movement";
import { manilaDateOf } from "@/shared/lib/dates";
import type { Actor } from "@/server/auth/actor";
import { requireModuleAction, requireOperation } from "@/server/auth/authorize";
import { CONTRACT_FIELDS, loadCommissions, loadSales, loadVerifiedPayments, toContract, type ContractRow } from "@/server/repositories/records";
import { listAll } from "@/server/db";
import { loadIgpSales } from "@/server/services/igp";
import { igpCommissionsOn } from "@/server/services/igp-commissions";
import { loadVerifiedIgpPayments } from "@/server/services/igp-receipts";

/**
 * Collections for a period from Finance-verified receipts only, counted by their accounting date (doc 07, 11).
 * Reversals and refunds reduce the period they are dated in. Each receipt counts once.
 */
export async function collectionsReport(actor: Actor, range: { from: string; to: string }) {
  requireOperation(actor, "finance.reports.view");
  requireModuleAction(actor, "reports", "view");
  const payments = await loadVerifiedPayments();
  const { gross, adjusted, net } = periodCollections(payments, range.from, range.to);
  const receiptCount = payments.filter((payment) => {
    const counted = paymentCountedDate(payment);
    return counted !== null && manilaDateOf(counted) >= range.from && manilaDateOf(counted) <= range.to;
  }).length;
  return { from: range.from, to: range.to, grossCentavos: gross, adjustedCentavos: adjusted, netCentavos: net, receiptCount };
}

/**
 * Monthly Closed Deal TCP, Collections and Reservations per team (docs 11 and 13, 2026-12-23). Company-wide, so it needs the
 * Finance report permission that only management holds; sellers have the Reports module but not this.
 * shortcut: rows are read per request; save monthly totals only if the page becomes slow.
 */
export async function teamsReport(actor: Actor, range: { from: string; to: string }) {
  requireOperation(actor, "finance.reports.view");
  requireModuleAction(actor, "reports", "view");
  const [sales, contracts, payments, igpSales, igpPayments] = await Promise.all([
    loadSales(), listAll<ContractRow>("contracts", CONTRACT_FIELDS), loadVerifiedPayments(), loadIgpSales(), loadVerifiedIgpPayments(),
  ]);
  return teamMovement({ ...range, sales, contracts: contracts.map(toContract), payments, igpSales, igpPayments });
}

/** Monthly Approved and Paid commission for the graphs, with property (IGP) rows once they are created here; the same management permission as the team figures. */
export async function commissionGraphsReport(actor: Actor, range: { from: string; to: string }) {
  requireOperation(actor, "finance.reports.view");
  requireModuleAction(actor, "reports", "view");
  const [commissions, sales, contracts, igpSales] = await Promise.all([
    loadCommissions(), loadSales(), listAll<ContractRow>("contracts", CONTRACT_FIELDS), igpCommissionsOn() ? loadIgpSales() : undefined,
  ]);
  return commissionMovement({ ...range, commissions, sales, contracts: contracts.map(toContract), igpSales });
}
