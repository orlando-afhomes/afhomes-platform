/** What a signed-in member may see. Anything not listed here never leaves the server (docs/implementation/member-portal). */

export type PortalTier = "bronze" | "silver" | "gold";
export type PortalLanguage = "en" | "fil";

/** Why the card cannot be used now; null when it can. Cancelled, replaced and transferred cards have no access at all. */
export type PortalNotice = "hold" | "suspended" | "expired" | null;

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
};

export type PortalPoints = {
  /** unavailable: the contract has no gift terms, so the member should call. waiting: nothing has arrived yet. */
  state: "unavailable" | "waiting" | "ready";
  weekday: number;
  weekend: number;
  total: number;
  /** Date of the first gift while it has not arrived; an estimate while `estimated` is true. */
  firstPointsOn: string | null;
  /** The first gift still needs counted spending. False when it reached its goal, needs none (a granted exception), or there is none to wait for. */
  goalNeeded: boolean;
  estimated: boolean;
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
  kind: "received" | "carried" | "transferred" | "expired";
  weekday: number;
  weekend: number;
  year: number | null;
};

export type PortalPurchase = {
  id: string;
  date: string;
  place: string | null;
  /** The part of the bill that counts, before refunds. */
  amountCentavos: number;
  refundedCentavos: number;
  status: "counted" | "checking" | "not_counted";
};

export type PortalOverview = {
  member: PortalMember;
  notice: PortalNotice;
  points: PortalPoints;
  gifts: PortalGift[];
  /** The gift year running today, or null. */
  currentYear: number | null;
  /** Newest first. */
  events: PortalEvent[];
  /** Newest first. */
  purchases: PortalPurchase[];
};

/** App access of one membership as staff see it. Never contains the code, the PIN or a hash. */
export type AppAccessState = {
  state: "none" | "code_given" | "code_expired" | "open" | "locked";
  codeExpiresAt: string | null;
  openedAt: string | null;
};

export type AppCodeResult = { code: string; expiresAt: string };
