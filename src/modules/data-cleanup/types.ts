/** Permanent Data Cleanup (owner decisions, 2026-12-09; Testing-mode gate removed 2026-12-13). Super Administrator only. */
export type PurgeType = "customer" | "audit" | "receipt" | "sale" | "member" | "staff" | "department" | "role" | "account" | "tierLevel" | "product" | "outlet" | "referenceEntry" | "igpUnit" | "igpProject";

/** Kept for the settings route; the Testing-mode switch was removed on 2026-12-13. */
export type PurgeSettings = { updatedAt: string | null };

export type PurgePreview = {
  type: PurgeType;
  recordIds: string[];
  recordLabel: string;
  counts: Record<string, number>;
  files: number;
  moneyCentavos: number;
  vipNumbers: string[];
  closedMonths: string[];
  warnings: string[];
  /** Ids that no longer exist (another cleanup already removed them), so a retry can drop them. */
  missingRecordIds?: string[];
};

export type PurgeRecordView = {
  id: string;
  occurredAt: string;
  recordType: string;
  recordIds: string[];
  filter: unknown;
  reason: string | null;
  rowsRemoved: Record<string, number>;
  filesRemoved: number;
  failures: string[];
  actorName: string | null;
};

export type PurgeCustomerInput = { customerId: string; confirmation: string; reason: string };
