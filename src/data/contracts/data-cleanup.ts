import type { CleanupCandidatePage, CleanupCandidateType, PurgePreview, PurgeRecordView, PurgeSettings, PurgeType } from "@/modules/data-cleanup/types";

type CleanupType = Exclude<PurgeType, "audit">;

export interface DataCleanupRepository {
  getSettings(): Promise<PurgeSettings>;
  setTestingMode(testingMode: boolean): Promise<PurgeSettings>;
  candidates(input: { type: CleanupCandidateType; search?: string; page?: number }): Promise<CleanupCandidatePage>;
  preview(input: { type: CleanupType; customerId?: string; paymentId?: string; saleId?: string; memberId?: string; staffId?: string; ids?: string[] }): Promise<PurgePreview>;
  purge(input: { type: CleanupType; customerId?: string; paymentId?: string; saleId?: string; memberId?: string; staffId?: string; ids?: string[]; confirmation: string; reason: string }): Promise<PurgeRecordView>;
  listRecords(): Promise<PurgeRecordView[]>;
  /** Removes delete notes themselves; the removal is not recorded anywhere (owner instruction 2026-12-10). */
  deleteRecords(input: { ids?: string[]; all?: boolean }): Promise<{ deleted: number }>;
}
