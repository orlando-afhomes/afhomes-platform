import type { MockAsyncOptions } from "@/data/contracts/async-options";
import type { CommissionMovement } from "@/modules/reports/commission-movement";
import type { TeamMovement } from "@/modules/reports/team-movement";

export type ReportExportInput = {
  /** Report name, e.g. "Customer Growth". */
  report: string;
  format: "xlsx" | "csv" | "pdf" | "png";
  /** Inclusive date range of the report, or null when the report has no range. */
  range: { from: string; to: string } | null;
  rowCount: number;
};

/** Approved property (IGP) receipts of a period. `undated` approved receipts have no accounting date, so they are left out. */
export type PropertyPaymentsReport = {
  received: number; refunded: number; net: number; undated: number;
  rows: { id: string; countedDate: string | null; paidDate: string; customerName: string; property: string; seriesNumber: string; purpose: string; method: string; referenceNo: string | null; amountCentavos: number; refundedCentavos: number }[];
};

export interface ReportRepository {
  propertyPayments(range: { from: string; to: string }, options?: MockAsyncOptions): Promise<PropertyPaymentsReport>;
  /** Monthly team figures; management only. */
  teams(range: { from: string; to: string }, options?: MockAsyncOptions): Promise<TeamMovement>;
  /** Monthly VIP commission figures for the graphs; management only. */
  commissions(range: { from: string; to: string }, options?: MockAsyncOptions): Promise<CommissionMovement>;
  /** Audits one report export. Only the report name, format, range and row count are recorded, never row data. */
  recordExport(input: ReportExportInput, options?: MockAsyncOptions): Promise<void>;
}
