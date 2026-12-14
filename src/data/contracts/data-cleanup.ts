import type { PurgePreview, PurgeRecordView, PurgeSettings, PurgeType } from "@/modules/data-cleanup/types";

export interface DataCleanupRepository {
  settings(signal?: AbortSignal): Promise<PurgeSettings>;
  setTestingMode(testingMode: boolean): Promise<PurgeSettings>;
  preview(input: { type: PurgeType; customerId?: string; paymentId?: string; saleId?: string; memberId?: string; staffId?: string; departmentId?: string; roleId?: string; accountId?: string; tierLevelId?: string; productCode?: string; outletId?: string; referenceEntryId?: string; igpUnitId?: string; igpProjectId?: string; ids?: string[] }): Promise<PurgePreview>;
  purge(input: { type: PurgeType; customerId?: string; paymentId?: string; saleId?: string; memberId?: string; staffId?: string; departmentId?: string; roleId?: string; accountId?: string; tierLevelId?: string; productCode?: string; outletId?: string; referenceEntryId?: string; igpUnitId?: string; igpProjectId?: string; ids?: string[]; confirmation: string; reason: string }): Promise<PurgeRecordView>;
  listRecords(): Promise<PurgeRecordView[]>;
  /** Removes delete notes themselves; the removal is not recorded anywhere (owner instruction 2026-12-10). */
  deleteRecords(input: { ids?: string[]; all?: boolean }): Promise<{ deleted: number }>;
}
