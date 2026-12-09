import type { PurgeFilter, PurgePreview, PurgeRecordView, PurgeSettings, PurgeType } from "@/modules/data-cleanup/types";

export interface DataCleanupRepository {
  getSettings(): Promise<PurgeSettings>;
  setTestingMode(testingMode: boolean): Promise<PurgeSettings>;
  preview(input: { type: PurgeType; customerId?: string; paymentId?: string; saleId?: string; memberId?: string; staffId?: string; ids?: string[]; filter?: PurgeFilter }): Promise<PurgePreview>;
  purge(input: { type: PurgeType; customerId?: string; paymentId?: string; saleId?: string; memberId?: string; staffId?: string; ids?: string[]; filter?: PurgeFilter; confirmation: string; reason: string }): Promise<PurgeRecordView>;
  listRecords(): Promise<PurgeRecordView[]>;
}
