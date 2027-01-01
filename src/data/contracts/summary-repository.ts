import type { MockAsyncOptions } from "@/data/contracts/async-options";
import type { ContractView } from "@/data/contracts/contract-repository";
import type { ListPageQuery, ListPageResult } from "@/data/contracts/list-page";
import type { CollectionState } from "@/modules/finance/rules";
import type { SalesTotals } from "@/modules/sales/rules";
import type { DashboardActivityItem, ReceivablesBreakdown, TeamContribution } from "@/modules/reports/dashboard-metrics";

/** Server-computed totals for pages that used to add up whole lists in the browser (IR-4B0E). */
export type SummaryRange = { from: string; to: string };

export type SalesSummary = { totals: SalesTotals; inPeriod: number; periodCount: number };
/** Receipts cards: customer cash only; a card level change's internal transfer is not counted on either side. */
export type ReceiptsSummary = { awaiting: number; received: number; refunded: number; net: number };
export type CollectionRow = CollectionState & { contract: ContractView };
export type CollectionPage = ListPageResult<CollectionRow> & { receivablesCentavos: number };

/** One set of sales (everything visible, the person's own, or their team) for a dashboard: the period's figures and the current snapshot. */
export type SalesFigures = {
  /** Net confirmed value per day for the dates of the range, in order. */
  daily: number[];
  value: { current: number; previous: number };
  count: { current: number; previous: number };
  snapshot: { confirmed: number; pending: number; overall: number };
  /** Currently Confirmed sales per product code (the tier mix). */
  confirmedTierCounts: Record<string, number>;
};

/**
 * Everything the dashboards take from the four big lists, worked out on the server for the signed-in person (IR-4B0E).
 * Dashboards combine it with the small lists they still read (IGP, memberships, commissions, members).
 */
export type DashboardOverview = {
  customers: { total: number; open: number; ownDrafts: number; activity: DashboardActivityItem[] } | null;
  contracts: {
    total: number; pendingReview: number; returned: number; ownReturned: number; open: number; cancellationRequests: number;
    /** Non-Standard terms, terms changes and card level changes the Administrator approved that wait for Finance. */
    nonStandardToConfirm: number;
    /** Terms and card level changes this person may approve; 0 without the approval permission. */
    changesToApprove: number;
    /** Contracts that are not cancelled, per product code. */
    tierCounts: Record<string, number>;
    activity: DashboardActivityItem[];
  };
  payments: {
    pendingVerification: number; returnedByMe: number;
    dailyGross: number[];
    /** Reversals and refunds per day, as positive amounts. */
    dailyAdjustments: number[];
    gross: { current: number; previous: number };
    adjusted: { current: number; previous: number };
    activity: DashboardActivityItem[];
  };
  receivables: ReceivablesBreakdown;
  sales: { all: SalesFigures; mine: SalesFigures; team: SalesFigures; contributions: TeamContribution[]; teamActivity: DashboardActivityItem[]; isManager: boolean };
};

export interface SummaryRepository {
  /** The dashboards' figures from the big lists for one date range. */
  overview(range: SummaryRange, options?: MockAsyncOptions): Promise<DashboardOverview>;
  /** Confirmed, Pending, Overall and the period's confirmed value for the sales the person may see, in one scope. */
  sales(query: SummaryRange & { scope?: ListPageQuery["scope"] }, options?: MockAsyncOptions): Promise<SalesSummary>;
  /** The Finance queue size and the verified, adjusted amounts of a period. */
  receipts(query: SummaryRange, options?: MockAsyncOptions): Promise<ReceiptsSummary>;
  /** Payment Status rows, with receivables over every finalized contract. */
  collections(query: ListPageQuery, options?: MockAsyncOptions): Promise<CollectionPage>;
}
