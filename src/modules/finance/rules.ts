import type { Contract } from "@/modules/contracts/types";
import { addDaysToDate, diffCalendarDays, manilaDateOf, parseManilaDateOnly } from "@/shared/lib/dates";
import type { Payment, PaymentPurpose, ScheduleLineState } from "./types";
import { humanize } from "@/shared/lib/humanize";

const PURPOSE_RANK: Record<PaymentPurpose, number> = { reservation: 0, down_payment: 1, installment: 2, full: 3, credit_transfer: 4 };

/** Verified amount net of reversals and refunds. Only Verified payments count (07 section 9). */
export function netVerifiedCentavos(payment: Payment): number {
  if (payment.status !== "verified") return 0;
  return Math.max(0, payment.amountCentavos - adjustmentTotalCentavos(payment.adjustments));
}

export function totalVerifiedCentavos(payments: readonly Payment[]): number {
  return payments.reduce((total, payment) => total + netVerifiedCentavos(payment), 0);
}

/** Find a collection milestone in approval order while keeping its receipt date from moving backward. */
export function approvedCollectionMilestone(priceCentavos: number, payments: readonly Payment[], thresholdBp: number) {
  if (priceCentavos <= 0) return null;
  const ordered = payments.filter((payment) => payment.status === "verified" && payment.verifiedDate)
    .sort((a, b) => a.verifiedDate!.localeCompare(b.verifiedDate!) || (a.verifiedAt ?? "").localeCompare(b.verifiedAt ?? ""));
  let cumulative = 0;
  let date = "";
  let countedDate = "";
  for (const payment of ordered) {
    const net = netVerifiedCentavos(payment);
    if (net <= 0) continue;
    cumulative += net;
    if (payment.paidDate > date) date = payment.paidDate;
    const postingDate = payment.countedDate ?? payment.paidDate;
    if (postingDate > countedDate) countedDate = postingDate;
    if (cumulative * 10_000 >= priceCentavos * thresholdBp) return { payment, date, countedDate };
  }
  return null;
}

/** Balance = finalized contract snapshot price minus verified payments (07 section 11). Never the catalog price. */
export function outstandingBalanceCentavos(contract: Pick<Contract, "priceCentavos">, payments: readonly Payment[]): number {
  return Math.max(0, contract.priceCentavos - totalVerifiedCentavos(payments));
}

export function isFullySettled(contract: Pick<Contract, "priceCentavos">, payments: readonly Payment[]): boolean {
  return outstandingBalanceCentavos(contract, payments) === 0 && totalVerifiedCentavos(payments) > 0;
}

/** Whether verified payments reach the scheme's required initial payment (an interim rule, D25). */
export function meetsRequiredInitial(contract: Pick<Contract, "requiredInitialCentavos">, payments: readonly Payment[]): boolean {
  if (contract.requiredInitialCentavos == null) return false;
  return totalVerifiedCentavos(payments) >= contract.requiredInitialCentavos;
}

/**
 * Allocates verified money to the contract schedule in order and classifies each
 * line. A line past its due date and not fully allocated is Overdue; no
 * penalty or interest is ever computed (07 section 13).
 */
export function buildScheduleState(contract: Pick<Contract, "schedule">, payments: readonly Payment[], today: string): ScheduleLineState[] {
  let remaining = totalVerifiedCentavos(payments);
  // Verified money is applied reservation first, then down payment, installments, and a full payment (07 section 9).
  const ordered = [...contract.schedule].sort((a, b) => PURPOSE_RANK[a.purpose] - PURPOSE_RANK[b.purpose] || a.seq - b.seq);
  return ordered.map((line) => {
    const allocated = Math.min(line.amountCentavos, remaining);
    remaining -= allocated;
    let status: ScheduleLineState["status"];
    if (allocated >= line.amountCentavos) status = "paid";
    else if (line.dueDate && line.dueDate < today) status = "overdue";
    else if (line.dueDate && line.dueDate === today) status = "due";
    else status = allocated > 0 ? "partial" : "upcoming";
    return { seq: line.seq, label: line.label, amountCentavos: line.amountCentavos, dueDate: line.dueDate, allocatedCentavos: allocated, status };
  });
}

/** What falls due from today through `days` days from now (both included): the earliest date and the unpaid amount of every line in that window. */
export function dueWithin(contract: Pick<Contract, "schedule">, payments: readonly Payment[], today: string, days: number): { date: string; amountCentavos: number } | null {
  const last = addDaysToDate(today, days);
  if (!last) return null;
  const lines = buildScheduleState(contract, payments, today).filter((line) => line.status !== "paid" && line.dueDate && line.dueDate >= today && line.dueDate <= last);
  if (!lines.length) return null;
  return { date: lines.map((line) => line.dueDate!).sort()[0], amountCentavos: lines.reduce((sum, line) => sum + line.amountCentavos - line.allocatedCentavos, 0) };
}

/** Lateness kept from a payment schedule that was replaced (doc 07, 2026-12-27). Lines due on or before `through` are already counted. */
export type LateCarry = { count: number; days: number; through: string };

export type LateLine = { seq: number; label: string; dueDate: string; settledDate: string | null; days: number };

export type LateSummary = { count: number; days: number; lines: LateLine[]; noDueDate: string[] };

/** The signed Grant limit: more than three delayed payments, or more than ninety days in total. */
export const LATE_LIMIT = { count: 3, days: 90 } as const;

export const exceedsLateLimit = (summary: Pick<LateSummary, "count" | "days">): boolean =>
  summary.count > LATE_LIMIT.count || summary.days > LATE_LIMIT.days;

/**
 * Delayed installments and days of delay, using approved receipt dates. An installment is settled on the receipt date
 * of the payment that completes it; an unsettled one counts its days up to `asOf`.
 */
export function lateSummary(
  contract: Pick<Contract, "schedule"> & { lateCarry?: LateCarry }, payments: readonly Payment[], asOf: string,
): LateSummary {
  const received = payments.filter((payment) => netVerifiedCentavos(payment) > 0)
    .sort((a, b) => a.paidDate.localeCompare(b.paidDate) || (a.verifiedAt ?? "").localeCompare(b.verifiedAt ?? ""));
  const ordered = [...contract.schedule].sort((a, b) => PURPOSE_RANK[a.purpose] - PURPOSE_RANK[b.purpose] || a.seq - b.seq);
  const carry = contract.lateCarry;
  const lines: LateLine[] = [];
  const noDueDate: string[] = [];
  let needed = 0;
  let paid = 0;
  let index = 0;
  for (const line of ordered) {
    needed += line.amountCentavos;
    while (paid < needed && index < received.length) paid += netVerifiedCentavos(received[index++]);
    const settling = paid >= needed ? received[index - 1] : undefined;
    // Only installments count; the reservation fee never does (doc 07, 2026-12-27).
    if (line.purpose !== "installment") continue;
    if (!line.dueDate) {
      noDueDate.push(line.label);
      continue;
    }
    if (carry && line.dueDate <= carry.through) continue;
    // shortcut: money moved from a replaced card (credit transfer) has no receipt date of its own, so it is never late.
    if (settling?.purpose === "credit_transfer") continue;
    const settledDate = settling?.paidDate ?? null;
    const days = daysPastDue(line.dueDate, settledDate ?? asOf);
    if (days > 0) lines.push({ seq: line.seq, label: line.label, dueDate: line.dueDate, settledDate, days });
  }
  return {
    count: (carry?.count ?? 0) + lines.length,
    days: (carry?.days ?? 0) + lines.reduce((sum, line) => sum + line.days, 0),
    lines, noDueDate,
  };
}

/**
 * Remaining unpaid amount for a chosen payment purpose on the Submit Payment form.
 * Reservation and down payment use their schedule lines; Installment uses the next
 * unpaid installment; Full payment uses the contract's outstanding balance.
 * Returns null when the purpose is already fully paid, so the form clears Amount.
 */
export function unpaidAmountForPurpose(
  contract: Pick<Contract, "priceCentavos" | "schedule">,
  payments: readonly Payment[],
  purpose: PaymentPurpose,
  today: string,
): number | null {
  if (purpose === "full") {
    const balance = outstandingBalanceCentavos(contract, payments);
    return balance > 0 ? balance : null;
  }
  if (purpose === "credit_transfer") return null;
  const state = buildScheduleState(contract, payments, today);
  const remainingOf = (line: ScheduleLineState) => Math.max(0, line.amountCentavos - line.allocatedCentavos);
  if (purpose === "installment") {
    const next = state.find((line) => contract.schedule.some((item) => item.seq === line.seq && item.purpose === purpose) && line.status !== "paid");
    const remaining = next ? remainingOf(next) : 0;
    return remaining > 0 ? remaining : null;
  }
  const remaining = state
    .filter((line) => contract.schedule.some((item) => item.seq === line.seq && item.purpose === purpose))
    .reduce((total, line) => total + remainingOf(line), 0);
  return remaining > 0 ? remaining : null;
}

export type CollectionState = {
  verified: number;
  balance: number;
  /** Unpaid amount on lines past their due date. */
  overdue: number;
  nextDue: string | null;
  /** Whole calendar days since the oldest overdue line was due; 0 when nothing is overdue. */
  daysPastDue: number;
  /** Verified share of the contract price in whole percent, rounded down. */
  percent: number;
  state: "overdue" | "outstanding" | "settled";
};

/** Verified share of the contract price in whole percent, rounded down, for display only. */
export function collectionPercent(contract: Pick<Contract, "priceCentavos">, payments: readonly Payment[]): number {
  if (contract.priceCentavos <= 0) return 0;
  return Math.floor((totalVerifiedCentavos(payments) * 100) / contract.priceCentavos);
}

/** Whole calendar days from a due date to today (Asia/Manila); never negative. */
export function daysPastDue(dueDate: string, today: string): number {
  const due = parseManilaDateOnly(dueDate);
  const now = parseManilaDateOnly(today);
  return due && now ? Math.max(0, diffCalendarDays(due, now)) : 0;
}

/** Verified total, balance, overdue amount, next due date and state of one contract. Single source for Finance views. */
export function collectionStateFor(contract: Pick<Contract, "priceCentavos" | "schedule">, payments: readonly Payment[], today: string): CollectionState {
  const schedule = buildScheduleState(contract, payments, today);
  const overdue = schedule.filter((line) => line.status === "overdue").reduce((sum, line) => sum + (line.amountCentavos - line.allocatedCentavos), 0);
  const next = schedule.find((line) => line.status !== "paid" && line.dueDate);
  const balance = outstandingBalanceCentavos(contract, payments);
  const oldestOverdue = schedule.filter((line) => line.status === "overdue" && line.dueDate).map((line) => line.dueDate as string).sort()[0];
  return { verified: totalVerifiedCentavos(payments), balance, overdue, nextDue: next?.dueDate ?? null, daysPastDue: oldestOverdue ? daysPastDue(oldestOverdue, today) : 0, percent: collectionPercent(contract, payments), state: overdue > 0 ? "overdue" : balance === 0 ? "settled" : "outstanding" };
}

export function adjustmentTotalCentavos(adjustments: readonly { amountCentavos: number }[]): number {
  return adjustments.reduce((total, adjustment) => total + adjustment.amountCentavos, 0);
}

/** Gross verified, adjusted, and net amounts for a date range by accounting date. */
export function paymentCountedDate(payment: Pick<Payment, "status" | "countedDate" | "paidDate">): string | null {
  return payment.status === "verified" ? payment.countedDate ?? payment.paidDate : null;
}

export function periodCollections(payments: readonly Payment[], from: string, to: string): { gross: number; adjusted: number; net: number } {
  const inRange = (date: string | null | undefined) => Boolean(date) && manilaDateOf(date as string) >= from && manilaDateOf(date as string) <= to;
  const gross = payments.filter((payment) => inRange(paymentCountedDate(payment))).reduce((sum, payment) => sum + payment.amountCentavos, 0);
  const adjusted = adjustmentTotalCentavos(payments.flatMap((payment) => payment.adjustments).filter((adjustment) => inRange(adjustment.date)));
  return { gross, adjusted, net: gross - adjusted };
}

/**
 * Customer cash for the Receipts cards: money received from clients and money refunded or reversed.
 * A card level change moves verified money between contracts (credit_transfer payment, transfer_out adjustment);
 * that is the same money, so neither side counts here (doc 06 §9.3). The ledger still shows both entries.
 */
export function customerCollections(payments: readonly Payment[], from: string, to: string): { received: number; refunded: number; net: number } {
  const inRange = (date: string | null | undefined) => Boolean(date) && manilaDateOf(date as string) >= from && manilaDateOf(date as string) <= to;
  const received = payments
    .filter((payment) => payment.purpose !== "credit_transfer" && inRange(paymentCountedDate(payment)))
    .reduce((sum, payment) => sum + payment.amountCentavos, 0);
  const refunded = adjustmentTotalCentavos(payments.flatMap((payment) => payment.adjustments).filter((adjustment) => adjustment.kind !== "transfer_out" && inRange(adjustment.date)));
  return { received, refunded, net: received - refunded };
}

/** Whether adding this amount to the contract's verified payments would exceed its price (overpayment is blocked, D17). */
export function exceedsContractPrice(contract: Pick<Contract, "priceCentavos">, verifiedPayments: readonly Payment[], amountCentavos: number): boolean {
  return totalVerifiedCentavos(verifiedPayments) + amountCentavos > contract.priceCentavos;
}

export type LedgerEntry = {
  date: string;
  kind: "payment" | "reversal" | "refund" | "transfer_out";
  paymentId: string;
  label: string;
  /** Signed: payments add, reversals, refunds and transfers out subtract. */
  amountCentavos: number;
  /** Net verified money after this entry. */
  netCentavos: number;
  /** Contract balance after this entry. */
  balanceCentavos: number;
};

/** Chronological ledger of verified money and its adjustments with running net and balance. Originals are never rewritten. */
export function buildCollectionLedger(contract: Pick<Contract, "priceCentavos">, payments: readonly Payment[]): LedgerEntry[] {
  const KIND_ORDER = { payment: 0, reversal: 1, refund: 1, transfer_out: 1 } as const;
  const events: Omit<LedgerEntry, "netCentavos" | "balanceCentavos">[] = [];
  for (const payment of payments) {
    if (payment.status !== "verified") continue;
    const label = humanize(payment.purpose);
    events.push({ date: payment.verifiedDate ?? payment.paidDate, kind: "payment", paymentId: payment.id, label, amountCentavos: payment.amountCentavos });
    for (const adjustment of payment.adjustments) {
      const adjustmentLabel = adjustment.kind === "transfer_out" ? "Credit transfer" : label;
      events.push({ date: adjustment.date, kind: adjustment.kind, paymentId: payment.id, label: adjustmentLabel, amountCentavos: -adjustment.amountCentavos });
    }
  }
  events.sort((a, b) => a.date.localeCompare(b.date) || KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.paymentId.localeCompare(b.paymentId));
  let net = 0;
  return events.map((event) => {
    net += event.amountCentavos;
    return { ...event, netCentavos: net, balanceCentavos: Math.max(0, contract.priceCentavos - net) };
  });
}

/** A duplicate submission never becomes a second verified payment (07 section 9.2). */
export function findDuplicatePayment(
  payments: readonly Payment[],
  candidate: Pick<Payment, "contractId" | "amountCentavos" | "method" | "referenceNo" | "paidDate">,
): Payment | undefined {
  return payments.find(
    (existing) =>
      existing.contractId === candidate.contractId &&
      existing.status !== "rejected" &&
      existing.amountCentavos === candidate.amountCentavos &&
      existing.method === candidate.method &&
      existing.paidDate === candidate.paidDate &&
      (existing.referenceNo ?? "").trim().toLowerCase() === (candidate.referenceNo ?? "").trim().toLowerCase(),
  );
}

/**
 * The OR or bank reference number is unique across the whole system (07 section 9.2). Receipts are never
 * deleted, so every payment on record, whatever its status or contract, keeps its number taken.
 */
export function findReferenceConflict(payments: readonly Payment[], referenceNo: string | null | undefined, selfId?: string): Payment | undefined {
  const wanted = (referenceNo ?? "").trim().toLowerCase();
  if (!wanted) return undefined;
  return payments.find((existing) => existing.id !== selfId && (existing.referenceNo ?? "").trim().toLowerCase() === wanted);
}

/**
 * An entered OR or bank reference collides when it matches any payment's
 * system reference or issued-document number (07 section 9.2: the number is
 * unique across the whole system). Used by the unmatched-receipt intake (F6.5),
 * where the Clerk types the number from the paper receipt.
 */
export function findDocumentConflict(
  payments: readonly Pick<Payment, "id" | "referenceNo" | "documentNo">[],
  orNumber: string | null | undefined,
  selfId?: string,
): Pick<Payment, "id" | "referenceNo" | "documentNo"> | undefined {
  const wanted = (orNumber ?? "").trim().toLowerCase();
  if (!wanted) return undefined;
  return payments.find((existing) =>
    existing.id !== selfId && (
      (existing.referenceNo ?? "").trim().toLowerCase() === wanted ||
      (existing.documentNo ?? "").trim().toLowerCase() === wanted
    ),
  );
}

/** A hint for the approver only (07 section 9.1, F6.3): another open receipt on the same contract with the same amount and date. */
export function findSuggestedMatch(payments: readonly Payment[], payment: Pick<Payment, "id" | "contractId" | "amountCentavos" | "paidDate">): Payment | undefined {
  return payments.find(
    (existing) =>
      existing.id !== payment.id &&
      existing.contractId === payment.contractId &&
      (existing.status === "submitted" || existing.status === "under_review") &&
      existing.amountCentavos === payment.amountCentavos &&
      existing.paidDate === payment.paidDate,
  );
}

/** Remaining amount of a verified payment that may still be reversed or refunded. */
export function adjustableCentavos(payment: Payment): number {
  return netVerifiedCentavos(payment);
}
