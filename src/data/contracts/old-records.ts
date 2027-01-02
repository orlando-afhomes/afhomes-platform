import type { OldBatchView, OldRecordsAction, OldRecordsOverview, OldRecordsResult } from "@/modules/history/types";

type Options = { signal?: AbortSignal };

/** Sellers and VIP sales from before this system (Sales > Old Records). */
export interface OldRecordsRepository {
  overview(options?: Options): Promise<OldRecordsOverview>;
  batch(id: string, options?: Options): Promise<OldBatchView>;
  act(input: OldRecordsAction): Promise<OldRecordsResult>;
}
