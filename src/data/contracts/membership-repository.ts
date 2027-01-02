import type { AppAccessState, AppCodeResult, CardScanResult } from "@/modules/customer-portal/types";
import type { VipActionInput, VipActionResult, VipArea, VipView } from "./vip-work";
import type { NoticeUploadResult, VipRequestAction, VipRequestResult, VipRequestsOverview } from "./vip-requests";
import type { CardAction, CardInfo, PosListFile, PosListStatus } from "@/data/contracts/card-service";
import type { MockAsyncOptions } from "@/data/contracts/async-options";
import type { CardClaimInput, CardServiceInput, Membership } from "@/modules/membership/types";

export type MembershipView = Membership & {
  customerName: string;
  productName: string;
  schemeLabel: string;
  replacementPlanName?: string;
  eligible: boolean;
  blockers: string[];
  /** Member app access; the server fills it only for staff who may give codes, null for everyone else. */
  appAccess?: AppAccessState | null;
  /** Why no app code may be given now, in words for staff; null when one may be given. */
  appCodeProblem?: string | null;
  /** The second cardholder of a Gold card and their own app access; filled only for the same staff, and only while that app is on. */
  familyName?: string | null;
  familyAccess?: AppAccessState | null;
};

/** Staff Customer Search card (copied from v2, UI21). Never public (owner ruling R11). */
export type CustomerLookupResult = {
  membershipId: string;
  customerName: string;
  customerNumber: string | null;
  productCode: Membership["productCode"];
  vipNumber: string | null;
  /** Last valid day; null until the card is claimed. */
  validUntil: string | null;
  weekdayPoints: number;
  weekendPoints: number;
  totalPoints: number;
};

export const CUSTOMER_LOOKUP_MIN_LENGTH = 2;
export const CUSTOMER_LOOKUP_MAX_RESULTS = 50;

export interface MembershipRepository {
  list(options?: MockAsyncOptions): Promise<MembershipView[]>;
  /**
   * Staff search for active VIP customers: partial, case-insensitive match on name, Customer ID,
   * VIP Number or email; at least 2 characters; active, unexpired memberships only; up to 50,
   * names that start with the term first. Needs `customers.lookup`.
   */
  lookupActiveVip(term: string, options?: MockAsyncOptions): Promise<CustomerLookupResult[]>;
  /** The card behind a scanned member QR code. It only finds the record. */
  scanCard(code: string, options?: MockAsyncOptions): Promise<CardScanResult>;
  /** Official activation: needs a finalized contract, Finance-verified full settlement and a valid RA. Never regenerates a Card ID. */
  activate(id: string, options?: MockAsyncOptions): Promise<MembershipView>;
  recordCardClaim(id: string, input?: CardClaimInput, options?: MockAsyncOptions): Promise<MembershipView>;
  cardInfo(id: string, options?: MockAsyncOptions): Promise<CardInfo>;
  cardAction(id: string, input: CardAction, options?: MockAsyncOptions): Promise<CardInfo>;
  posStatus(options?: MockAsyncOptions): Promise<PosListStatus>;
  exportPosList(options?: MockAsyncOptions): Promise<PosListFile>;
  vipArea(area: VipArea, options?: MockAsyncOptions): Promise<VipView>;
  vipAct(area: VipArea, input: VipActionInput, options?: MockAsyncOptions): Promise<VipActionResult>;
  vipRequests(options?: MockAsyncOptions): Promise<VipRequestsOverview>;
  vipRequestAction(input: VipRequestAction, options?: MockAsyncOptions): Promise<VipRequestResult>;
  uploadNotice(input: { file: File }): Promise<NoticeUploadResult>;
  serviceCard(id: string, input: CardServiceInput, options?: MockAsyncOptions): Promise<MembershipView>;
  /** Gives a new one-time member app code. It cancels the previous code, the PIN and every open member session. The code is shown once. */
  issueAppCode(id: string, input: { idChecked: true }): Promise<AppCodeResult>;
  /** The same for the second cardholder, who can only look. The main cardholder's access does not change. */
  issueFamilyCode(id: string, input: { idChecked: true }): Promise<AppCodeResult>;
  stopFamilyAccess(id: string, input: { reason: string }): Promise<{ ok: true }>;
}
