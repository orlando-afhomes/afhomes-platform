import type { VipTierCode } from "@/modules/vip/types";

/** Membership states (06 section 5). Holds are separate flags, not states (D13 interim). */
export type MembershipStatus = "pending" | "active" | "expired" | "cancelled" | "suspended";

export type MembershipEvent = { at: string; actorId: string; event: string; note: string | null };

export type LateReview = {
  status: "held" | "lost" | "cleared";
  date: string;
  count: number;
  days: number;
  actorId: string;
  reason?: string;
};

/** The physical card: issue number, random QR codes and companion status (2026-12-27). */
/** Extra card years given under a signed notice (doc 06, 2026-12-27). */
export type CardExtension = { years: number; notice: string; date: string; requestId: string; from: string | null; to: string | null };

export type CardState = {
  extensions?: CardExtension[];
  /** Separate random codes for weekday and weekend points (2026-12-27). */
  pointsQr?: { weekday: string; weekend: string };
  issueNumber: number;
  stopped?: { date: string; condition: "lost" | "stolen" | "damaged"; actorId: string } | null;
  qr?: { primary: string; supplementary: string };
  /** Changed only by a misuse case (phase 10); absent means active. */
  companion?: { status: "active" | "suspended" | "removed"; until?: string };
};

export type CardClaimInput = { termsVersion?: string; signatureReference?: string };

export type CardServiceInput = {
  requestReference: string;
  approvalReference: string;
} & (
  | { kind: "replacement"; custody: "voided" | "recalled" }
  | { kind: "transfer"; nextCustomerId: string; holderNotified: boolean }
  | { kind: "inheritance"; nextCustomerId: string; inheritanceReference: string; acknowledgementReference: string }
);

export type CardServiceRecord = CardServiceInput & {
  previousCustomerId: string;
  date: string;
  actorId: string;
  entitlementVersion: number;
};

export type Membership = {
  id: string;
  /** Bumped by every save of its JSON lists; a save commits only if the version it read is still current (IR-8C34). */
  version?: number;
  customerId: string;
  contractId: string;
  productCode: VipTierCode;
  status: MembershipStatus;
  /** Official activation date in Asia/Manila. */
  activationDate: string | null;
  fullSettlementDate?: string | null;
  cardClaimDate?: string | null;
  cardClaimKind?: "actual" | "deemed";
  /** Terms of Use version the member accepted at claim, and where the signature is kept (both optional). */
  /** Late payment hold and its review (doc 09, 2026-12-27). */
  lateReview?: LateReview | null;
  cardState?: CardState | null;
  termsVersion?: string;
  signatureReference?: string;
  cardServices?: CardServiceRecord[];
  /** Last valid day; null until the card is claimed. */
  validityEndDate: string | null;
  /** The issued VIP Number used on the card. */
  cardId: string | null;
  raNumber: string | null;
  financialHold: boolean;
  /** Date the membership hold was lifted; tranches due during a hold release from the first open cycle (doc 09 §17.2). */
  restoredFromHoldOn?: string | null;
  /** The deemed Points Activation Date once it occurs, recorded as a business date (doc 09 §8.5). */
  deemedPadDate?: string | null;
  /** Set when an approved transfer closes unused points; later tranches continue for the new holder (doc 09 §18). */
  transferDate?: string | null;
  createdAt: string;
  history: MembershipEvent[];
};
