import type { PosUploadInput, PosUploadResult } from "./pos-upload";
import type { LatePaymentAction, LatePaymentRow } from "./late-payment";
import type { MockAsyncOptions } from "@/data/contracts/async-options";
import type { PointsUseLine } from "@/modules/customer-portal/points-use";
import type { ReceiptDeclineReason } from "@/modules/customer-portal/receipts";
import type { MemberReceipt } from "@/modules/customer-portal/types";
import type { PointsLedger, ResortSpend, SpendRefund, WaiverRequest } from "@/modules/stay-points/types";

export type MembershipPoints = {
  membershipId: string;
  customerName: string;
  productCode: string;
  cardId: string | null;
  status: string;
  financialHold: boolean;
  cardClaimDate?: string | null;
  spends: ResortSpend[];
  refunds: SpendRefund[];
  waivers: WaiverRequest[];
  ledger: PointsLedger | null;
  /** Points of the card this one replaced, held until the Upgrade Agreement. */
  heldFromOldCard?: number;
  /** Points kept, used, given back or lost on stays and counter slips, newest first. */
  uses?: PointsUseLine[];
};

export type StayPointsAction =
  | { action: "enter"; membershipId: string; venueId: string; date: string; reference?: string; grossCentavos: number; excludedCentavos: number; holder: "primary" | "supplementary"; scannedCode?: string; receiptId?: string; description: string }
  | { action: "approve"; spendId: string }
  /** Refuses a bill that is not approved yet. The bill stays in history as voided and counts for nothing. */
  | { action: "decline"; spendId: string; reason: string }
  | { action: "decline-receipt"; receiptId: string; reason: ReceiptDeclineReason }
  | { action: "refund"; spendId: string; date: string; amountCentavos: number; reason: string }
  | { action: "request-waiver"; membershipId: string; tranche: number; date: string; ground: WaiverRequest["ground"]; supportingReference: string }
  | { action: "decide-waiver"; waiverId: string; granted: boolean; releaseDate: string | null; reason: string };

export type StayPointsOverview = {
  memberships: MembershipPoints[];
  venues: { id: string; name: string; type: import("@/modules/settings/lists").OutletType }[];
};

export interface StayPointsRepository {
  uploadPos(input: PosUploadInput, options?: MockAsyncOptions): Promise<PosUploadResult>;
  latePayments(options?: MockAsyncOptions): Promise<LatePaymentRow[]>;
  lateAction(input: LatePaymentAction, options?: MockAsyncOptions): Promise<LatePaymentRow>;
  list(options?: MockAsyncOptions): Promise<MembershipPoints[]>;
  venues(options?: MockAsyncOptions): Promise<StayPointsOverview["venues"]>;
  /** Receipts members sent from their app. */
  memberReceipts(options?: MockAsyncOptions): Promise<MemberReceipt[]>;
  act(action: StayPointsAction, options?: MockAsyncOptions): Promise<MembershipPoints>;
}
