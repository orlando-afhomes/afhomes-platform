import type { Contract } from "@/modules/contracts/types";
import { manilaDateOf, parseManilaDateOnly } from "@/shared/lib/dates";
import { approvedCollectionMilestone } from "./rules";
import type { Payment } from "./types";

export type Milestone = { key: string; label: string; date: string | null; note?: string };

/**
 * The distinct financial milestones of one contract, kept separate (07 sections 9 to 12):
 * recorded, verified, sale confirmed, commission release threshold, fully paid,
 * membership activated. Verification never activates a membership.
 * Dates are Asia/Manila business dates; null means not reached.
 */
export function deriveMilestones(input: {
  contract: Pick<Contract, "priceCentavos">;
  payments: readonly Payment[];
  saleConfirmedDate: string | null;
  activationDate: string | null;
  cardId: string | null;
  vipNumber?: string;
  vipNumberIssuedDate?: string;
  signedAgreementRecordedDate?: string;
  includePaymentReference?: boolean;
}): Milestone[] {
  const { contract, payments } = input;
  const recorded = payments.map((payment) => manilaDateOf(payment.submittedAt)).sort()[0] ?? null;
  const verified = payments.map((payment) => payment.verifiedDate).filter((date): date is string => Boolean(date)).sort()[0] ?? null;
  const stageOne = approvedCollectionMilestone(contract.priceCentavos, payments, 4_000);
  const fullPayment = approvedCollectionMilestone(contract.priceCentavos, payments, 10_000);
  const paymentReference = input.includePaymentReference ? stageOne?.payment.referenceNo : null;
  const vip = input.vipNumber;
  const encodedDate = vip && /^\d{11}[A-Z0-9]{2}[CT]\d{2}[SN]$/.test(vip) ? `20${vip.slice(0, 2)}-${vip.slice(2, 4)}-${vip.slice(4, 6)}` : null;
  const issueDate = input.vipNumberIssuedDate ?? (encodedDate && parseManilaDateOnly(encodedDate) ? encodedDate : null) ?? (input.cardId ? input.activationDate : null);
  return [
    { key: "recorded", label: "Payment Recorded", date: recorded },
    { key: "verified", label: "Payment Verified By Finance", date: verified },
    { key: "card", label: "VIP Number Issued", date: issueDate, note: vip ?? input.cardId ?? undefined },
    { key: "agreement", label: "Signed Reservation Agreement Recorded", date: input.signedAgreementRecordedDate ?? null },
    { key: "sale", label: "Sale Confirmed", date: input.saleConfirmedDate },
    { key: "release", label: "Stage 1 · 40% Collected", date: stageOne?.date ?? null, note: paymentReference ? `Payment reference ${paymentReference}` : undefined },
    { key: "paid", label: "Fully Paid", date: fullPayment?.date ?? null },
    { key: "activated", label: "Membership Activated", date: input.activationDate },
  ];
}
