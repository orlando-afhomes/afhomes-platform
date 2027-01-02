import type { ReceiptDeclineReason } from "./receipts";

/** What a signed-in member may see. Anything not listed here never leaves the server (docs/implementation/member-portal). */

export type PortalTier = "bronze" | "silver" | "gold";
export type PortalLanguage = "en" | "fil";

/** Why the card cannot be used now; null when it can. Cancelled, replaced and transferred cards have no access at all. */
export type PortalNotice = "hold" | "suspended" | "expired" | null;
/** The same for the member's own pages, which also say that a lost, stolen or damaged card waits for its replacement. */
export type PortalCardNotice = PortalNotice | "stopped";

export type PortalMember = {
  firstName: string;
  displayName: string;
  vipNumber: string;
  tier: PortalTier;
  tierName: string;
  activatedOn: string | null;
  claimedOn: string | null;
  validUntil: string | null;
  /** Same-origin private address, or null. */
  photoUrl: string | null;
  /** Manila date this app was last opened with a code from staff. */
  appOpenedOn: string | null;
  /** The VIP discount in the member's own contract; null when the contract does not state one. */
  discountPercent: number | null;
};

export type PortalPoints = {
  /** unavailable: the contract has no gift terms, so the member should call. waiting: nothing has arrived yet. */
  state: "unavailable" | "waiting" | "ready";
  /** Points ready to use, without the ones in `claim`. */
  weekday: number;
  weekend: number;
  total: number;
  /** Date of the first gift while it has not arrived; an estimate while `estimated` is true. */
  firstPointsOn: string | null;
  /** The first gift still needs counted spending. False when it reached its goal, needs none (a granted exception), or there is none to wait for. */
  goalNeeded: boolean;
  estimated: boolean;
};

/**
 * Points that arrived and that the member has not tapped "Claim" on yet. Claiming is only the member's own step on the screen:
 * the points already belong to the member, and staff see and use them whether or not they were claimed (doc 09).
 */
export type PortalClaim = {
  weekday: number;
  weekend: number;
  total: number;
  /** The gift years they came from. */
  years: number[];
  /** The member asked the app to claim new points by itself. */
  auto: boolean;
};

export type PortalGiftStatus = "received" | "current" | "checking" | "on_hold" | "later" | "not_received" | "ended";

export type PortalGift = {
  year: number;
  /** First and last day on which a bill counts for this gift. */
  from: string;
  to: string;
  arrivesOn: string;
  estimated: boolean;
  status: PortalGiftStatus;
  /** False when the goal is reached, the gift has arrived, or staff granted an exception. */
  goalNeeded: boolean;
  minimumCentavos: number;
  approvedCentavos: number;
  /** Bills staff have not approved yet. */
  pendingCentavos: number;
  weekdayPoints: number;
  weekendPoints: number;
};

export type PortalEvent = {
  id: string;
  date: string;
  kind: "received" | "carried" | "transferred" | "expired" | "reserved" | "used" | "returned" | "lost" | "corrected";
  weekday: number;
  weekend: number;
  year: number | null;
  /** The room or counter, and the booking or slip number, of points kept, used, returned or lost. */
  place?: string;
  reference?: string;
};

export type PortalPurchase = {
  id: string;
  date: string;
  place: string | null;
  /** The receipt number in our records. */
  reference: string | null;
  /** The whole bill before any discount. */
  grossCentavos: number;
  /** Taxes, tips and other parts that do not count. */
  excludedCentavos: number;
  /** The part of the bill that counts, before refunds. */
  amountCentavos: number;
  refundedCentavos: number;
  status: "counted" | "checking" | "not_counted";
};

/** A paper receipt the member sent. Once staff save it, it is a purchase and leaves this list. */
export type PortalReceipt = {
  id: string;
  date: string;
  place: string | null;
  number: string;
  /** The whole bill before any discount, as the member typed it. */
  grossCentavos: number;
  status: "sent" | "declined";
  reason: ReceiptDeclineReason | null;
};

export type PortalOverview = {
  member: PortalMember;
  notice: PortalCardNotice;
  /** The text of the card QR code; null while the card cannot be used. */
  cardCode: string | null;
  points: PortalPoints;
  claim: PortalClaim;
  gifts: PortalGift[];
  /** The gift year running today, or null. */
  currentYear: number | null;
  /** Newest first. */
  events: PortalEvent[];
  /** Newest first. */
  purchases: PortalPurchase[];
  /** Newest first. */
  receipts: PortalReceipt[];
};

/**
 * What the second cardholder of a Gold card may see: the shared points, the gift years and their own QR code. No peso amounts, bills,
 * receipts, bookings or messages, and nothing about the main cardholder.
 */
export type FamilyOverview = {
  member: Pick<PortalMember, "firstName" | "displayName" | "vipNumber" | "tier" | "tierName" | "validUntil" | "discountPercent">;
  notice: PortalCardNotice;
  points: Pick<PortalPoints, "state" | "weekday" | "weekend" | "total">;
  gifts: Pick<PortalGift, "year" | "from" | "to" | "arrivesOn" | "estimated" | "status" | "weekdayPoints" | "weekendPoints">[];
  currentYear: number | null;
  /** The code printed for this person; null while the card cannot be used or no code was made yet. */
  qr: string | null;
};

/** What staff see after scanning a card QR code. Scanning only finds the card; staff still check the ID (doc 10). */
export type CardScanResult = {
  membershipId: string;
  customerName: string;
  customerNumber: string | null;
  productCode: string;
  vipNumber: string | null;
  validUntil: string | null;
  weekdayPoints: number;
  weekendPoints: number;
  totalPoints: number;
  notice: PortalNotice;
  discountPercent: number | null;
};

/** A receipt from a member as staff see it. */
export type MemberReceipt = {
  id: string;
  membershipId: string;
  customerName: string;
  vipNumber: string | null;
  venueId: string | null;
  venueName: string | null;
  date: string;
  grossCentavos: number;
  receiptNumber: string;
  sentAt: string;
  status: "sent" | "saved" | "declined";
  declineReason: ReceiptDeclineReason | null;
  /** Private address of the member's photo of the paper; null when none was sent. */
  photoUrl: string | null;
  /** The number is already on a bill or payment, so it cannot be saved again. */
  numberUsed: boolean;
  /** A bill of the same place, day and amount. Two real bills can look alike, so this only warns. */
  similarBill: { number: string | null; grossCentavos: number; otherCard: boolean } | null;
};

/** App access of one membership as staff see it. Never contains the code, the PIN or a hash. */
export type AppAccessState = {
  state: "none" | "code_given" | "code_expired" | "open" | "locked";
  codeExpiresAt: string | null;
  openedAt: string | null;
};

export type AppCodeResult = { code: string; expiresAt: string };
