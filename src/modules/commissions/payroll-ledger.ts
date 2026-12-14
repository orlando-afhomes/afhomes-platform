import { parseManilaDateOnly, startOfNextMonthDate } from "@/shared/lib/dates";
import type { AllowanceTotals } from "./allowances";

export type PayrollPeriod = Readonly<{ memberId: string; month: string }>;
type Installment = 1 | 2;
export type PayrollKey = PayrollPeriod & Readonly<{ installment?: Installment }>;
type Audit = { id: string; actorId: string; date: string };
type Prepare = PayrollKey & AllowanceTotals & { type: "prepare" };
type Release = PayrollKey & { type: "release" };
type RecordPayment = PayrollKey & AllowanceTotals & { type: "record"; reference: string; proofId: string; paidOn: string };
type Confirm = { type: "confirm"; paymentId: string };
type Correct = PayrollPeriod & AllowanceTotals & { type: "correct"; reference: string; reason: string };

export type PayrollCommand = Readonly<Audit & (Prepare | Release | RecordPayment | Confirm | Correct)>;
type Entry<K extends PayrollCommand["type"]> = Extract<PayrollCommand, { type: K }>;
export type PayrollEvent = Exclude<PayrollCommand, Entry<"correct">> | (Entry<"correct"> & Readonly<{ postingMonth: string }>);
export type PayrollLedger = readonly PayrollEvent[];

export type PayrollContext = Readonly<{
  closedMonths: readonly string[];
  /** Trusted allowance calculation through this installment's eligible cut-off, not an operator-entered amount. */
  earlyBaEligibility?: PayrollPeriod & Readonly<{ installment: Installment; cumulativeCentavos: number }>;
}>;

const fields = ["baCentavos", "paCentavos", "pbCentavos"] as const;
const zero: AllowanceTotals = { baCentavos: 0, paCentavos: 0, pbCentavos: 0 };

function amounts({ baCentavos, paCentavos, pbCentavos }: AllowanceTotals): AllowanceTotals {
  return { baCentavos, paCentavos, pbCentavos };
}

function hasMoney(totals: AllowanceTotals) {
  return fields.some((field) => totals[field] !== 0);
}

function samePeriod(a: PayrollPeriod, b: PayrollPeriod) {
  return a.memberId === b.memberId && a.month === b.month;
}

function sameKey(a: PayrollKey, b: PayrollKey) {
  return samePeriod(a, b) && a.installment === b.installment;
}

function matchesCommand(event: PayrollEvent, command: PayrollCommand) {
  const keys = Object.keys(event).filter((key) => key !== "postingMonth") as (keyof PayrollCommand)[];
  return keys.length === Object.keys(command).length && keys.every((key) => event[key] === command[key]);
}

function add(a: AllowanceTotals, b: AllowanceTotals): AllowanceTotals {
  return {
    baCentavos: a.baCentavos + b.baCentavos,
    paCentavos: a.paCentavos + b.paCentavos,
    pbCentavos: a.pbCentavos + b.pbCentavos,
  };
}

function balance(due: AllowanceTotals, used: AllowanceTotals): AllowanceTotals {
  return {
    baCentavos: Math.max(0, due.baCentavos - used.baCentavos),
    paCentavos: Math.max(0, due.paCentavos - used.paCentavos),
    pbCentavos: Math.max(0, due.pbCentavos - used.pbCentavos),
  };
}

export function payrollCorrections(ledger: PayrollLedger, month: string, memberId: string) {
  return ledger.filter((event): event is Entry<"correct"> & { postingMonth: string } =>
    event.type === "correct" && event.postingMonth === month && event.memberId === memberId);
}

/** The signed adjustment that belongs to one open month. It is never netted into the closed figures. */
export function payrollAdjustment(ledger: PayrollLedger, month: string, memberId: string): AllowanceTotals {
  return payrollCorrections(ledger, month, memberId).reduce((sum, event) => add(sum, event), { ...zero });
}

/** The first month after a closed period that has not itself been closed. */
export function payrollPostingMonth(month: string, closedMonths: readonly string[]): string {
  const closed = new Set(closedMonths);
  let postingMonth = nextMonth(month);
  while (closed.has(postingMonth)) postingMonth = nextMonth(postingMonth);
  return postingMonth;
}

/**
 * Early BA paid above the final BA of the month before `month` (owner decision 2026-12-14: deduct it from
 * the leader's next BA). Only that one preceding month is carried, so an excess is never carried twice.
 * It reduces BA only; PA and PB are never touched.
 */
export function carriedEarlyBaExcess(ledger: PayrollLedger, memberId: string, month: string): number {
  const previous = previousPayrollMonth(month);
  const earlier = payrollPosition(ledger, { memberId, month: previous });
  if (!earlier?.released) return 0;
  return earlier.overpaidBaCentavos;
}

export function previousPayrollMonth(month: string): string {
  const [year, number] = month.split("-").map(Number);
  const date = new Date(Date.UTC(year, number - 2, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function payrollPosition(ledger: PayrollLedger, key: PayrollKey) {
  const prepared = ledger.find((event): event is Entry<"prepare"> => event.type === "prepare" && sameKey(event, key));
  if (!prepared) return null;
  const released = ledger.find((event): event is Entry<"release"> => event.type === "release" && sameKey(event, key));
  const confirmed = new Set(ledger.flatMap((event) => event.type === "confirm" ? [event.paymentId] : []));
  let paid = { ...zero };
  let pending = { ...zero };
  for (const event of ledger) {
    // Final payroll includes both early BA installments; an installment view includes only itself.
    if (event.type !== "record" || !samePeriod(event, key) || (key.installment && !sameKey(event, key))) continue;
    if (confirmed.has(event.id)) paid = add(paid, event);
    else pending = add(pending, event);
  }
  const due = add(amounts(prepared), key.installment === undefined ? payrollAdjustment(ledger, key.month, key.memberId) : { ...zero });
  const outstanding = balance(due, paid);
  const available = balance(outstanding, pending);
  const status = !released ? "CALCULATED" : !hasMoney(paid) ? "RELEASED" : hasMoney(outstanding) ? "PARTIALLY_PAID" : "PAID";
  return { status, prepared, released, due, paid, pending, outstanding, available, overpaidBaCentavos: Math.max(0, paid.baCentavos - due.baCentavos) };
}

/** Role and evidence access checks belong in the adapter. Persist the new event atomically against the same ledger snapshot. */
export function appendPayroll(ledger: PayrollLedger, command: PayrollCommand, context: PayrollContext): PayrollLedger {
  const previous = ledger.find((event) => event.id === command.id);
  if (previous) {
    if (!matchesCommand(previous, command)) throw new Error("Payroll idempotency key is already in use.");
    return ledger;
  }
  if (!command.id.trim() || !command.actorId.trim() || !validDate(command.date)) throw new Error("Enter a payroll ID, actor and business date.");

  if (command.type === "confirm") {
    const payment = ledger.find((event): event is Entry<"record"> => event.type === "record" && event.id === command.paymentId);
    if (!payment) throw new Error("Record the external payment before confirmation.");
    if (ledger.some((event) => event.type === "confirm" && event.paymentId === payment.id)) throw new Error("Payment is already confirmed.");
    if (payment.actorId === command.actorId) throw new Error("A different person must confirm the payment.");
    if (command.date < payment.date) throw new Error("Confirmation date cannot precede recording.");
    return [...ledger, Object.freeze({ ...command })];
  }

  if (!command.memberId.trim() || !parseManilaDateOnly(`${command.month}-01`) || command.date.slice(0, 7) < command.month) {
    throw new Error("Enter a payroll member and a valid month.");
  }
  if (command.type !== "release" && fields.some((field) => !Number.isSafeInteger(command[field]) || (command.type !== "correct" && command[field] < 0))) {
    throw new Error("Enter valid whole centavos for each payroll component.");
  }
  if (command.type === "record" || command.type === "correct") {
    const reference = command.reference.trim().toUpperCase();
    if (!reference || ledger.some((event) => event.type === command.type && event.reference.trim().toUpperCase() === reference)) {
      throw new Error("Enter a unique reference.");
    }
    if (!hasMoney(command)) throw new Error("Enter a nonzero payroll amount.");
  }

  const closed = new Set(context.closedMonths);
  if (command.type === "correct") {
    if (!closed.has(command.month) || !payrollPosition(ledger, command)) throw new Error("Select an existing closed payroll month to correct.");
    if (!command.reason.trim()) throw new Error("Enter a correction reason.");
    const postingMonth = payrollPostingMonth(command.month, context.closedMonths);
    // Record the adjustment separately. It is not an automatic deduction or disbursement.
    return [...ledger, Object.freeze({ ...command, postingMonth })];
  }

  const { installment, month } = command;
  if (installment === undefined) {
    if (!closed.has(month)) throw new Error("Monthly payroll requires a closed month.");
  } else {
    if (installment !== 1 && installment !== 2) throw new Error("Only two early BA installments are allowed.");
    if (closed.has(month) || command.date.slice(0, 7) !== month) throw new Error("Early BA requires the matching open month.");
    if (command.type !== "release" && (command.paCentavos || command.pbCentavos)) throw new Error("Early payroll is BA only.");
  }

  const position = payrollPosition(ledger, command);
  switch (command.type) {
    case "prepare":
      if (position) throw new Error("Payroll is already prepared for this period.");
      if (installment !== undefined && !command.baCentavos) throw new Error("Enter a positive early BA amount.");
      break;
    case "release":
      if (!position || position.released) throw new Error("Only prepared, unreleased payroll may be released.");
      if (position.prepared.actorId === command.actorId) throw new Error("A different person must approve prepared payroll.");
      if (command.date < position.prepared.date) throw new Error("Release date cannot precede preparation.");
      break;
    case "record":
      if (!position?.released) throw new Error("Release payroll before recording a payment.");
      if (!command.proofId.trim()) throw new Error("External payment proof is required.");
      if (!validDate(command.paidOn) || command.paidOn > command.date || command.paidOn < position.released.date) {
        throw new Error("Payment date must be valid and between release and recording.");
      }
      if (fields.some((field) => command[field] > position.available[field])) throw new Error("Payment exceeds the available payroll balance.");
      if (installment !== undefined && ledger.some((event) => event.type === "record" && sameKey(event, command))) {
        throw new Error("An early BA installment can have only one external payment.");
      }
      break;
  }

  if (installment !== undefined) {
    const eligible = context.earlyBaEligibility;
    if (!eligible || !sameKey(eligible, command) || !Number.isSafeInteger(eligible.cumulativeCentavos) || eligible.cumulativeCentavos < 0) {
      throw new Error("Verified early BA eligibility is required for this installment.");
    }
    const ba = command.type === "release" ? position!.due.baCentavos : command.baCentavos;
    const reserved = ledger.reduce((sum, event) => event.type === "prepare" && samePeriod(event, command) && event.installment !== undefined && event.installment !== installment
      ? sum + BigInt(event.baCentavos) : sum, BigInt(0));
    if (reserved + BigInt(ba) > BigInt(eligible.cumulativeCentavos)) throw new Error("Early BA exceeds cumulative eligibility.");
  }

  return [...ledger, Object.freeze({ ...command })];
}

function validDate(date: string) {
  return date.length === 10 && parseManilaDateOnly(date) !== null;
}

function nextMonth(month: string): string {
  const next = startOfNextMonthDate(`${month}-01`)?.slice(0, 7);
  if (!next || next <= month) throw new Error("No supported open payroll month follows this period.");
  return next;
}

export function payrollReceipt(ledger: PayrollLedger, paymentId: string) {
  const payment = ledger.find((event): event is Entry<"record"> => event.type === "record" && event.id === paymentId);
  const confirmation = ledger.find((event): event is Entry<"confirm"> => event.type === "confirm" && event.paymentId === paymentId);
  if (!payment || !confirmation) return null;
  return {
    paymentId, memberId: payment.memberId, month: payment.month, installment: payment.installment,
    reference: payment.reference, paidOn: payment.paidOn, ...amounts(payment),
    confirmedBy: confirmation.actorId, confirmedOn: confirmation.date,
  };
}
