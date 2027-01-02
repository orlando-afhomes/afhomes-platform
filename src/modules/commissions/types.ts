import type { Designation } from "@/modules/organization/types";

/** Logical commission states (08 section 12). Approved is not Paid; Paid needs confirmed disbursement. */
export type CommissionStatus = "released" | "approved" | "on_hold" | "paid" | "cancelled";

export const COMMISSION_STATUS_LABELS: Readonly<Record<CommissionStatus, string>> = {
  released: "Qualified",
  approved: "Approved",
  on_hold: "Held",
  paid: "Paid",
  cancelled: "Cancelled",
};

export function commissionStatusLabel(status: string): string {
  return COMMISSION_STATUS_LABELS[status as CommissionStatus] ?? status;
}

export type CommissionProduct = "VIP" | "IGP";
export type CommissionRole = "DSC" | "DRI";

/** Plain words for the commission role codes (doc 08): DSC is the closing seller, DRI the referrer. Title case (owner instruction 2026-12-10). */
export const COMMISSION_ROLE_LABELS: Readonly<Record<CommissionRole, string>> = {
  DSC: "Closing Seller",
  DRI: "Referrer",
};

/** Display label of a stored commission role; unknown values pass through unchanged. */
/** How Finance can pay a commission out. A fixed list so every payout record uses the same names. */
export const PAYOUT_METHODS = ["Bank Transfer", "GCash", "Maya", "Cash", "Cheque"] as const;
export type PayoutMethod = (typeof PAYOUT_METHODS)[number];

export function commissionRoleLabel(role: string): string {
  return COMMISSION_ROLE_LABELS[role as CommissionRole] ?? role;
}
export type CommissionStage = "stage1" | "full";
export type FrozenCommissionRate = { memberId: string; role: CommissionRole; rateBp: number; effectiveFrom?: string | null; effectiveUntil?: string | null; source?: "override" | "schedule" | "adjusted"; issuedOn?: string };

/** A seller-specific approved override (doc 08 §9.2). It takes precedence over the dated schedule. */
export type CommissionRateSetting = FrozenCommissionRate & {
  product: CommissionProduct;
  /** Stored optimistic version, read for guarded override saves and removals. */
  version?: number;
};

/** One dated rate period for a product, position and commission role (doc 08 §9; doc 14 §8). Dates are inclusive Asia/Manila date-only values. */
export type CommissionRatePeriod = {
  id: string;
  product: CommissionProduct;
  designation: Designation;
  role: CommissionRole;
  rateBp: number;
  effectiveFrom: string;
  effectiveUntil: string | null;
  version: number;
};

export type CommissionRateKey = Pick<CommissionRatePeriod, "product" | "designation" | "role">;
export type CommissionRatePeriodDraft = Omit<CommissionRatePeriod, "id" | "version">;
export type CommissionRatePeriodInput = CommissionRatePeriodDraft & { id?: string };
export type CommissionRatePeriodCreateInput = CommissionRatePeriodDraft & { reason?: string };
export type CommissionRatePeriodEditInput = CommissionRatePeriodDraft & { version: number; reason?: string };
/** The DSC and DRI periods of one product and position, saved or removed together. */
export type CommissionRatePairEditInput = {
  periods: Array<{ id: string; version: number; rateBp: number }>;
  effectiveFrom: string;
  effectiveUntil: string | null;
  reason?: string;
};
export type CommissionRatePairRemoveInput = { periods: Array<{ id: string; version: number }>; reason?: string };
export type CommissionRatePeriodStatus = "active" | "scheduled" | "expired";
export type CommissionRateGap = { from: string; to: string | null };

export type ResolvedCommissionRate = {
  rateBp: number;
  source: "override" | "schedule";
  period: CommissionRatePeriod | null;
};
export type CommissionRateResolution = ResolvedCommissionRate | { blocker: string };

export type CommissionClawbackTrigger = "cancellation" | "rescission" | "downgrade" | "upgrade" | "default" | "returned_cheque";

export type CommissionClawback = {
  id: string;
  /** Bumped by every save of its JSON lists; a save commits only if the version it read is still current (IR-8C34). */
  version?: number;
  commissionId: string;
  saleId: string;
  recipientMemberId: string;
  trigger: CommissionClawbackTrigger;
  raisedDate: string;
  amountCentavos: number;
  recoveries: { date: string; amountCentavos: number; reference: string; actorId: string }[];
  writeOff: { date: string; actorId: string; reason: string } | null;
  refundDueCentavos?: number;
  /** The refund was paid to the seller. A record only: it changes no balance, payout list or month total. */
  refundPaid?: { date: string; method: string; reference: string; amountCentavos: number; actorId: string; actorName: string; at: string };
};

export type CommissionPayoutList = {
  id: string;
  month: string;
  entries: { commissionId: string; saleId: string; recipientMemberId: string; amountCentavos: number; recipientName?: string; recipientAaNumber?: string | null; saleLabel?: string }[];
  preparedBy: string;
  preparedAt: string;
  approvedBy: string | null;
  approvedAt: string | null;
  approvedCommissionIds?: string[];
  /** Paybacks taken out of this list's payouts when it was approved (owner decision 2026-11-22). Amounts in the entries stay gross. */
  offsets?: { recipientMemberId: string; clawbackId: string; amountCentavos: number }[];
};

export type CommissionPayout = {
  reference: string;
  method: string | null;
  payoutDate: string;
  /** Posting date assigned on confirmation, moved forward if the payout month is closed. */
  countedDate?: string;
  processedBy: string;
  initiatedAt: string;
  /** Set only when disbursement is confirmed; until then the commission is not Paid (08 section 15.4). */
  confirmedAt: string | null;
  evidenceFileName?: string | null;
  /** Proof content as a data URL, kept in the browser-scoped mock store for the viewer. */
  evidenceFileDataUrl?: string | null;
};

export type CommissionEvent = {
  at: string;
  actorId: string;
  event: string;
  note: string | null;
  /** Scheduled end date at issuance. Null means explicitly open-ended. */
  rateEffectiveUntil?: string | null;
  /** Property (IGP) only, on the release entry: already paid to the same person on the old number and taken out of this amount. */
  carriedCentavos?: number;
  /** Property (IGP) only, on the cancel entry: cancelled by a reissue, which calculates it again on the new number. */
  reissued?: true;
};

/** One record per released stage and DSC or DRI role. */
export type Commission = {
  id: string;
  saleId: string;
  contractId: string;
  recipientMemberId: string;
  recipientName: string;
  recipientDesignation: string;
  /** Contract price snapshot in centavos (08 section 10.2). */
  basisCentavos: number;
  /** The approved seller rate frozen at number issuance (1% = 100 basis points). */
  percentBp: number;
  /** Effective start of the scheduled rate frozen at issuance. Null for overrides or legacy rows without provenance. */
  rateEffectiveFrom?: string | null;
  rateSource?: "override" | "schedule" | "adjusted";
  rateIssuedOn?: string;
  amountCentavos: number;
  product?: CommissionProduct;
  role?: CommissionRole;
  stage?: CommissionStage;
  releaseDate?: string;
  previousPayouts?: (CommissionPayout & { voidedAt: string; voidedBy: string; reason: string })[];
  holdTrigger?: CommissionClawbackTrigger;
  releaseRestorable?: boolean;
  rereleaseAfter?: string;
  status: CommissionStatus;
  approvedBy: string;
  approvedAt: string;
  holdReason: string | null;
  payout: CommissionPayout | null;
  history: CommissionEvent[];
};
