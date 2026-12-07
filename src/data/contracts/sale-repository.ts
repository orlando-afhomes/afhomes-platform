import type { MockAsyncOptions } from "@/data/contracts/async-options";
import type { ListPageQuery, ListPageResult } from "@/data/contracts/list-page";
import type { Sale } from "@/modules/sales/types";
import type { ClosedMonth } from "@/modules/finance/month-close";

export type SaleView = Sale & { customerName: string; sellerName: string | null; schemeLabel: string; defaultEligible?: boolean };

export type VipCommissionCorrection = { referrerMemberId: string | null; dscRateBp?: number; driRateBp?: number; reason: string };

/** Sales are created by the contract workflow and approved separately. */
export interface SaleRepository {
  correctCommission(id: string, input: VipCommissionCorrection, options?: MockAsyncOptions): Promise<SaleView>;
  approve(id: string, options?: MockAsyncOptions): Promise<SaleView>;
  markDefaulted(id: string, reason: string, options?: MockAsyncOptions): Promise<SaleView>;
  listClosedMonths(options?: MockAsyncOptions): Promise<ClosedMonth[]>;
  closeMonth(month: string, options?: MockAsyncOptions): Promise<ClosedMonth>;
  list(options?: MockAsyncOptions): Promise<SaleView[]>;
  listPage(query: ListPageQuery, options?: MockAsyncOptions): Promise<ListPageResult<SaleView>>;
  /** Only the rows that belong to a period (a report's rows), all pages. */
  listPeriod(range: { from: string; to: string }, options?: MockAsyncOptions): Promise<SaleView[]>;
  getById(id: string, options?: MockAsyncOptions): Promise<SaleView | null>;
}
