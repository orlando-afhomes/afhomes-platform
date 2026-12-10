/** Permanent Data Cleanup (owner decisions, 2026-12-09). Super Administrator only, Testing mode only. */
export type PurgeType = "customer" | "audit" | "receipt" | "sale" | "member" | "staff";

export type PurgeSettings = { testingMode: boolean; updatedAt: string | null };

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

/** One deletable record for the Data Cleanup list. */
export type CleanupCandidateType = Exclude<PurgeType, "audit">;
export type CleanupCandidate = { type: CleanupCandidateType; id: string; record: string; detail: string };
export type CleanupCandidatePage = { items: CleanupCandidate[]; hasMore: boolean; pageSize: number };
