import type { LateSummary } from "@/modules/finance/rules";
import type { LateReview } from "@/modules/membership/types";

export type DateFixKind = "payment_date" | "due_date";

export type DateFixSide = { count: number; days: number; overLimit: boolean; fullSettlementDate: string | null; validUntil: string | null };

export type DateFixRequest = {
  id: string;
  kind: DateFixKind;
  status: "pending" | "approved" | "rejected";
  /** What is corrected, for example the receipt or installment name. */
  label: string;
  from: string | null;
  to: string;
  reason: string;
  proofReference: string;
  requestedBy: string;
  decision?: { actorId: string; date: string; note: string } | null;
  /** Shown before approval: what the correction changes. */
  effect?: { before: DateFixSide; after: DateFixSide } | null;
};

export type LatePaymentRow = {
  membershipId: string;
  contractId: string;
  customerName: string;
  cardId: string | null;
  late: LateSummary;
  review: LateReview | null;
  receipts: { id: string; label: string; paidDate: string; amountCentavos: number }[];
  dueDates: { seq: number; label: string; dueDate: string | null; amountCentavos: number }[];
  requests: DateFixRequest[];
};

export type LatePaymentAction =
  | { action: "request-fix"; membershipId: string; kind: DateFixKind; target: string; newDate: string; reason: string; proofReference: string }
  | { action: "decide-fix"; requestId: string; approved: boolean; note: string }
  | { action: "recheck"; membershipId: string }
  | { action: "confirm-loss"; membershipId: string; reason: string };
