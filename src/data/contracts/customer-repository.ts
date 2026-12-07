import type { MockAsyncOptions } from "@/data/contracts/async-options";
import type { ListPageQuery, ListPageResult } from "@/data/contracts/list-page";
import type { CustomerImportJob, CustomerImportRecord } from "@/modules/customers/import";
import type { Customer, CustomerDraftInput } from "@/modules/customers/types";

/** Stable ID ordering; cursors belong to the current identity's visible collection. */
export type CustomerPageQuery = ListPageQuery;
/** With `page`, the server also sends the status counts and, per customer, the open contract and whether any contract exists. */
export type CustomerPage = ListPageResult<Customer> & { contractLinks?: Record<string, { openContractId: string | null; hasContract: boolean }> };

export interface CustomerRepository {
  list(options?: MockAsyncOptions): Promise<Customer[]>;
  /** Additive cursor API for future large directories; list() remains compatible. Page sizes are 1–100. */
  listPage(query: CustomerPageQuery, options?: MockAsyncOptions): Promise<CustomerPage>;
  /** Only the rows that belong to a period (a report's rows), all pages. */
  listPeriod(range: { from: string; to: string }, options?: MockAsyncOptions): Promise<Customer[]>;
  getById(id: string, options?: MockAsyncOptions): Promise<Customer | null>;
  /** The next automatic Customer ID, and whether `check` already belongs to a customer other than `selfId`. */
  numberPreview(query: { check?: string; selfId?: string }, options?: MockAsyncOptions): Promise<{ next: string | null; taken: boolean }>;
  createDraft(input: CustomerDraftInput, options?: MockAsyncOptions): Promise<Customer>;
  updateDraft(id: string, input: CustomerDraftInput, options?: MockAsyncOptions): Promise<Customer>;
  discardDraft(id: string, options?: MockAsyncOptions): Promise<void>;
  /** Validates the full Submit rules (04 section 10); a failed Submit keeps the draft and reports every error. */
  submit(id: string, input: CustomerDraftInput, options?: MockAsyncOptions): Promise<Customer>;
  /** Administrator or Super Administrator approves a submitted registration; needs an eligible closing seller (04 sections 5, 7.8, 10). */
  approve(id: string, options?: MockAsyncOptions): Promise<Customer>;
  /** Returns a submitted registration to the Clerk; a reason is required and nothing is deleted. */
  sendBack(id: string, reason: string, options?: MockAsyncOptions): Promise<Customer>;
  /** Rejects a submitted registration; a reason is required. The record is kept until an Administrator deletes it. */
  reject(id: string, reason: string, options?: MockAsyncOptions): Promise<Customer>;
  /** Permanently deletes a rejected application (owner ruling 2026-12-04); refused when a contract is attached. */
  deleteRejected(id: string, options?: MockAsyncOptions): Promise<void>;
  /** Audited data correction of a submitted customer (04 section 16). */
  correct(id: string, input: CustomerDraftInput, reason: string, options?: MockAsyncOptions): Promise<Customer>;
  /** Re-validates every record and creates drafts for ready rows only; possible duplicates are skipped for review. */
  importCustomers(input: { fileName: string; records: CustomerImportRecord[]; declaration: boolean }, options?: MockAsyncOptions): Promise<CustomerImportJob>;
  listImportJobs(options?: MockAsyncOptions): Promise<CustomerImportJob[]>;
  /** Audited export of the records visible to the identity (capped at 5,000). */
  exportCustomers(input: { format: "xlsx" | "csv" | "pdf"; count: number; ids?: string[] }, options?: MockAsyncOptions): Promise<Customer[]>;
}

/** Thrown by submit with field-level messages so the form can show them. */
export class CustomerValidationError extends Error {
  constructor(public readonly errors: Record<string, string | undefined>) {
    super("Review the highlighted fields.");
    this.name = "CustomerValidationError";
  }
}

/** The draft was saved but its ID image was not; the id lets the form continue from the saved draft. */
export class CustomerImageUploadError extends Error {
  constructor(public readonly customerId: string, message: string) {
    super(message);
    this.name = "CustomerImageUploadError";
  }
}
