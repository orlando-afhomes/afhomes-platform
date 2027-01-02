import "server-only";
import type { ContractView } from "@/data/contracts/contract-repository";
import type { CollectionRow, DashboardOverview, SalesFigures } from "@/data/contracts/summary-repository";
import type { SaleView } from "@/data/contracts/sale-repository";
import { changeWaitsForApproval, termsWaitForFinance } from "@/modules/contracts/rules";
import { callDue } from "@/modules/finance/follow-up";
import { collectionStateFor, customerCollections, dueWithin, periodCollections } from "@/modules/finance/rules";
import { hasOperationPermission } from "@/modules/identity/permissions";
import { requireAnyModule, requireModuleAction } from "@/server/auth/authorize";
import { isSuperAdmin } from "@/server/auth/guards";
import { previousPeriod } from "@/modules/reports/kpi-comparison";
import {
  buildActivityFeed,
  countByProduct,
  countCancellationRequests,
  countPendingContractReviews,
  countPendingPaymentVerifications,
  countReturnedContracts,
  dailyCollections,
  dailyConfirmedSales,
  dateSpan,
  receivablesBreakdown,
  teamContributions,
} from "@/modules/reports/dashboard-metrics";
import { confirmedCountInPeriod, confirmedValueInPeriod, mySales, snapshotCounts, teamSales, totalsFor, type SalesTotals } from "@/modules/sales/rules";
import type { Actor } from "@/server/auth/actor";
import { loadMembersFull, loadMemberships } from "@/server/repositories/records";
import { visibleCustomerList } from "@/server/services/customers";
import { latestFollowUps } from "@/server/services/follow-ups";
import { loadVerifiedIgpPayments } from "@/server/services/igp-receipts";
import { customersWithWaitingSlips, seesWaitingSlips } from "@/server/services/waiting-slips";
import { listPage, type ListConfig, type ListQuery, type ListResult } from "@/server/services/list-page";
import { paymentWithoutScope, salesInScope, visibleContractViews, visiblePaymentViews, visibleSaleViews } from "@/server/services/views";
import { manilaToday } from "@/shared/lib/dates";

/**
 * Server-computed totals for the pages that used to download whole lists to add them up (IR-4B0E). Each function reads the rows the
 * person may see, exactly like the lists do, and returns only the numbers the page shows, using the same rule functions the pages used.
 * shortcut: the rows are still read from the database per request; cache or aggregate in SQL when the tables outgrow that.
 */

/** Sales page cards: Confirmed, Pending, Overall and the confirmed value in the chosen period, for the chosen scope. */
export async function salesSummary(actor: Actor, query: { scope?: ListQuery["scope"]; from: string; to: string }): Promise<{ totals: SalesTotals; inPeriod: number; periodCount: number }> {
  requireAnyModule(actor, ["sales", "reports"]);
  const scoped = salesInScope(await visibleSaleViews(actor), query.scope, actor.identity.memberId);
  return { totals: totalsFor(scoped), inPeriod: confirmedValueInPeriod(scoped, query.from, query.to), periodCount: confirmedCountInPeriod(scoped, query.from, query.to) };
}

/** Receipts page cards: the waiting queue and the verified, adjusted and net amounts of the chosen period. */
export async function receiptsSummary(actor: Actor, query: { from: string; to: string }): Promise<{ awaiting: number; received: number; refunded: number; net: number }> {
  requireModuleAction(actor, "finance", "view");
  const payments = (await visiblePaymentViews(actor)).map(paymentWithoutScope);
  const { received, refunded, net } = customerCollections(payments, query.from, query.to);
  return { awaiting: payments.filter((payment) => payment.status === "submitted" || payment.status === "under_review").length, received, refunded, net };
}

const DUE_SOON_DAYS = 7;
export type { CollectionRow };
export type CollectionPage = ListResult<CollectionRow> & { receivablesCentavos: number };

/**
 * Payment Status page: one row per finalized contract with its collection state, or (status `nonstandard`) the contracts whose terms or
 * card level change wait for Finance. `on-hold` rows are those whose membership is on a financial hold. Receivables always cover every finalized contract.
 */
export async function collectionsPage(actor: Actor, query: ListQuery): Promise<CollectionPage> {
  requireModuleAction(actor, "finance", "view");
  const [contracts, payments, memberships, followUps] = await Promise.all([visibleContractViews(actor), visiblePaymentViews(actor), loadMemberships(), latestFollowUps()]);
  const today = manilaToday();
  const byContract = new Map<string, ReturnType<typeof paymentWithoutScope>[]>();
  for (const payment of payments) {
    const list = byContract.get(payment.contractId) ?? [];
    list.push(paymentWithoutScope(payment));
    byContract.set(payment.contractId, list);
  }
  const rowOf = (contract: ContractView): CollectionRow => {
    const rows = byContract.get(contract.id) ?? [];
    return { contract, ...collectionStateFor(contract, rows, today), dueSoon: dueWithin(contract, rows, today, DUE_SOON_DAYS), followUp: followUps.get(contract.id) ?? null };
  };
  const finalized = contracts.filter((contract) => contract.status === "finalized" && !contract.replacedByContractId).map(rowOf);
  const nonStandard = contracts.filter(termsWaitForFinance).map(rowOf);
  const held = new Set(memberships.filter((item) => item.financialHold).map((item) => item.contractId));
  const config: ListConfig<CollectionRow> = {
    id: (row) => row.contract.id,
    text: (row) => [row.contract.customerName],
    status: (row, status) => (
      status === "on-hold" ? held.has(row.contract.id)
        : status === "due-soon" ? row.dueSoon !== null
          : status === "call-due" ? row.state !== "settled" && callDue(row.followUp, today)
            : row.state === status
    ),
    sorts: { customer: (row) => row.contract.customerName.toLowerCase(), balance: (row) => row.balance, overdue: (row) => row.overdue, due: (row) => row.dueSoon?.date ?? "9999-12-31", call: (row) => row.followUp?.nextCallDate ?? "9999-12-31" },
  };
  const nonStandardOnly = query.status === "nonstandard";
  const page = listPage(nonStandardOnly ? nonStandard : finalized, nonStandardOnly ? { ...query, status: undefined } : query, config);
  return { ...page, receivablesCentavos: finalized.reduce((sum, row) => sum + row.balance, 0) };
}

/** One set of sales as the dashboards show it: daily series, current and previous period, snapshot counts and the confirmed tier mix. */
function salesFigures(sales: readonly SaleView[], dates: readonly string[], from: string, to: string): SalesFigures {
  const previous = previousPeriod(from, to);
  const snapshot = snapshotCounts(sales);
  return {
    daily: dailyConfirmedSales(sales, dates),
    value: { current: confirmedValueInPeriod(sales, from, to), previous: previous ? confirmedValueInPeriod(sales, previous.from, previous.to) : 0 },
    count: { current: confirmedCountInPeriod(sales, from, to), previous: previous ? confirmedCountInPeriod(sales, previous.from, previous.to) : 0 },
    snapshot,
    confirmedTierCounts: countByProduct(sales.filter((sale) => sale.status === "confirmed")),
  };
}

/**
 * What every dashboard needs from customers, contracts, payments and sales, for the signed-in person and one date range. The pages add the
 * lists that stay small on their side (IGP sales, memberships, commissions) and render. The functions are the ones the pages used on whole lists.
 */
export async function dashboardOverview(actor: Actor, range: { from: string; to: string }): Promise<DashboardOverview> {
  requireModuleAction(actor, "dashboard", "view");
  const { from, to } = range;
  const memberId = actor.identity.memberId;
  const today = manilaToday();
  const dates = dateSpan(from, to);
  const previous = previousPeriod(from, to);
  const seesCollections = hasOperationPermission(actor.identity, "finance.reports.view");
  const [customers, contracts, paymentRows, sales, members, slips, property] = await Promise.all([
    visibleCustomerList(actor), visibleContractViews(actor), visiblePaymentViews(actor), visibleSaleViews(actor), loadMembersFull(),
    seesWaitingSlips(actor) ? customersWithWaitingSlips() : null, seesCollections ? loadVerifiedIgpPayments() : null,
  ]);
  const payments = paymentRows.map(paymentWithoutScope);
  const isManager = hasOperationPermission(actor.identity, "sales.viewTeam");
  const mine = mySales(sales, memberId);
  const team = isManager ? teamSales(sales, memberId) : mine;
  const collections = (start: string, end: string) => periodCollections(payments, start, end);
  const dailySeries = dailyCollections(payments, dates);
  const ownContracts = memberId ? contracts.filter((contract) => contract.sellerMemberId === memberId) : [];
  return {
    customers: customers && {
      total: customers.length,
      submitted: hasOperationPermission(actor.identity, "customers.approve") ? customers.filter((customer) => customer.status === "submitted").length : null,
      open: customers.filter((customer) => customer.status === "draft" || customer.status === "sent_back").length,
      ownDrafts: memberId ? customers.filter((customer) => customer.ownerMemberId === memberId && customer.status === "draft").length : 0,
      activity: buildActivityFeed({ customers }, 5),
    },
    contracts: {
      total: contracts.length,
      pendingReview: countPendingContractReviews(contracts),
      returned: countReturnedContracts(contracts),
      ownReturned: countReturnedContracts(ownContracts),
      open: contracts.filter((contract) => contract.status === "draft" || contract.status === "returned").length,
      cancellationRequests: countCancellationRequests(contracts),
      awaitingAgreement: hasOperationPermission(actor.identity, "contracts.approve") ? contracts.filter((contract) => contract.agreementWaitingSince != null).length : null,
      nonStandardToConfirm: contracts.filter(termsWaitForFinance).length,
      changesToApprove: hasOperationPermission(actor.identity, "contracts.approve") ? contracts.filter((contract) => changeWaitsForApproval(contract, isSuperAdmin(actor))).length : 0,
      tierCounts: countByProduct(contracts.filter((contract) => contract.status !== "cancelled")),
      activity: buildActivityFeed({ contracts }, 5),
    },
    payments: {
      pendingVerification: countPendingPaymentVerifications(payments),
      slipsWaiting: slips && (customers ?? []).filter((customer) => slips.has(customer.id) && customer.status !== "rejected").length,
      property: property && { gross: periodCollections(property, from, to).gross, adjusted: periodCollections(property, from, to).adjusted },
      returnedByMe: payments.filter((payment) => payment.status === "returned" && payment.submittedBy === actor.userId).length,
      dailyGross: dailySeries.gross,
      dailyAdjustments: dailySeries.adjustments,
      gross: { current: collections(from, to).gross, previous: previous ? collections(previous.from, previous.to).gross : 0 },
      adjusted: { current: collections(from, to).adjusted, previous: previous ? collections(previous.from, previous.to).adjusted : 0 },
      activity: buildActivityFeed({ payments }, 5),
    },
    receivables: receivablesBreakdown(contracts, payments, today),
    sales: {
      all: salesFigures(sales, dates, from, to),
      mine: salesFigures(mine, dates, from, to),
      team: salesFigures(team, dates, from, to),
      contributions: isManager ? teamContributions(members, memberId, sales, from, to) : [],
      teamActivity: buildActivityFeed({ sales: team }, 5),
      isManager,
    },
  };
}
