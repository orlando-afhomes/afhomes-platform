import type { MockAsyncOptions } from "@/data/contracts/async-options";
import type { Commission, CommissionClawback, CommissionPayoutList, CommissionRatePairEditInput, CommissionRatePairRemoveInput, CommissionRatePeriod, CommissionRatePeriodCreateInput, CommissionRatePeriodEditInput, CommissionRateSetting } from "@/modules/commissions/types";
import type { AllowanceReview, AllowanceReviewInput } from "@/modules/commissions/allowances";
import type { AllowanceAssembly } from "@/modules/commissions/allowance-assembly";
import type { Designation } from "@/modules/organization/types";

export type CommissionRateView = CommissionRateSetting & { memberName: string };
export type CommissionRateDirectory = {
  members: { id: string; name: string; designation: Designation; status: string; eligibleProducts: Array<"VIP" | "IGP">; clawbackAddendumSignedDate: string | null; contractStartDate: string | null }[];
  rates: CommissionRateView[];
  periods: CommissionRatePeriod[];
};

export type CommissionView = Commission & {
  customerName: string;
  saleReference?: string;
  rateEffectivePeriod?: { from: string; until?: string | null };
  /** The recorded rate was corrected after issue, so no schedule period describes it. */
  rateAdjusted?: boolean;
  /** First date a payout may be recorded after the release month. */
  payoutReleaseDate: string | null;
  /** Property (IGP) only: paid to the same person on the old number and already taken out of the amount. */
  carriedCentavos?: number;
};

export interface CommissionRepository {
  rateDirectory(options?: MockAsyncOptions): Promise<CommissionRateDirectory>;
  setRate(input: CommissionRateSetting & { reason?: string }, options?: MockAsyncOptions): Promise<void>;
  removeRate(input: Pick<CommissionRateSetting, "memberId" | "product" | "role"> & { reason?: string }, options?: MockAsyncOptions): Promise<void>;
  createRatePeriod(input: CommissionRatePeriodCreateInput, options?: MockAsyncOptions): Promise<CommissionRatePeriod>;
  editRatePeriod(id: string, input: CommissionRatePeriodEditInput, options?: MockAsyncOptions): Promise<CommissionRatePeriod>;
  editRatePair(input: CommissionRatePairEditInput, options?: MockAsyncOptions): Promise<void>;
  removeRatePair(input: CommissionRatePairRemoveInput, options?: MockAsyncOptions): Promise<void>;
  removeRatePeriod(id: string, input: { version: number; reason?: string }, options?: MockAsyncOptions): Promise<void>;
  payoutLists(options?: MockAsyncOptions): Promise<CommissionPayoutList[]>;
  preparePayoutList(month: string, options?: MockAsyncOptions): Promise<CommissionPayoutList>;
  approvePayoutList(id: string, options?: MockAsyncOptions): Promise<CommissionPayoutList>;
  clawbacks(options?: MockAsyncOptions): Promise<CommissionClawback[]>;
  /** Administrator only, audited. Records the day an IST signed the Clawback Addendum, or clears it with null. Never an OST. */
  setClawbackAddendum(memberId: string, signedDate: string | null, options?: MockAsyncOptions): Promise<void>;
  /** Administrator only, audited. Records the day an IST's service contract starts (the Qualifying Period begins there), or clears it with null. Never an OST. */
  setContractStartDate(memberId: string, startDate: string | null, options?: MockAsyncOptions): Promise<void>;
  recordRecovery(id: string, input: { amountCentavos: number; reference: string }, options?: MockAsyncOptions): Promise<void>;
  writeOff(id: string, reason: string, options?: MockAsyncOptions): Promise<void>;
  /** The refund owed after a stopped sale was restored was paid to the seller, or that record was a mistake. */
  recordRefundPaid(id: string, input: { date: string; method: string; reference: string }): Promise<void>;
  undoRefundPaid(id: string, reason: string): Promise<void>;
  allowanceReviews(options?: MockAsyncOptions): Promise<{ reviews: AllowanceReview[]; members: { id: string; name: string; aaNumber: string | null; position: AllowanceReview["position"] }[] }>;
  /** Month figures per IST leader assembled from the month's business data (doc 08 section 15; F8.6). Read-only. */
  assembleAllowanceInputs(month: string, options?: MockAsyncOptions): Promise<AllowanceAssembly>;
  saveAllowanceReview(input: AllowanceReviewInput, options?: MockAsyncOptions): Promise<AllowanceReview>;
  list(options?: MockAsyncOptions): Promise<CommissionView[]>;
  adjust(id: string, percentBp: number, reason: string, options?: MockAsyncOptions): Promise<CommissionView>;
  resolveHold(id: string, action: "keep" | "cancel" | "restore", reason: string, options?: MockAsyncOptions): Promise<CommissionView>;
  cancel(id: string, reason: string, options?: MockAsyncOptions): Promise<CommissionView>;
  /** Records an initiated payout. Not Paid until disbursement is confirmed (08 section 15.4). */
  recordPayout(id: string, input: { reference: string; method?: string | null; payoutDate: string; evidenceFileName?: string; evidenceDataUrl?: string }, options?: MockAsyncOptions): Promise<CommissionView>;
  /** Pays an already-released commission at once, outside the month-end list (doc 08 amendment 2026-12-08). Returns the payback taken out first. */
  payEarly(id: string, input: { reference: string; method: string; payoutDate: string; reason: string; evidenceFileName?: string; evidenceDataUrl?: string }, options?: MockAsyncOptions): Promise<{ commission: CommissionView; paybackCentavos: number }>;
  /** Payout proof bytes for one open detail panel; never part of the commission lists. */
  payoutEvidence(id: string, options?: MockAsyncOptions): Promise<{ dataUrl: string | null; fileName: string | null }>;
  confirmPayout(id: string, options?: MockAsyncOptions): Promise<CommissionView>;
  voidPayout(id: string, reason: string, options?: MockAsyncOptions): Promise<CommissionView>;
}
