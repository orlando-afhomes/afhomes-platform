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

export type PurgeFilter = {
  module?: string;
  entityType?: string;
  action?: string;
  actorId?: string;
  from?: string;
  to?: string;
};

export type PurgeCustomerInput = { customerId: string; confirmation: string; reason: string };
export type PurgeAuditInput = { filter: PurgeFilter; confirmation: string; reason: string };
