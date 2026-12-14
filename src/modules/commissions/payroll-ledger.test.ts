import { describe, expect, it } from "vitest";
import { appendPayroll, carriedEarlyBaExcess, payrollPosition, payrollReceipt, type PayrollCommand, type PayrollLedger } from "./payroll-ledger";

const period = { memberId: "leader", month: "2026-11" };
const finance = { actorId: "finance", date: "2026-12-01" };
const admin = { ...finance, actorId: "admin" };
const closed = { closedMonths: [period.month] };
const totals = { baCentavos: 101, paCentavos: 31, pbCentavos: 7 };
const prepare = { ...period, ...finance, id: "prepare", type: "prepare", ...totals } as const;
const release = { ...period, ...admin, id: "release", type: "release" } as const;
const payment = {
  ...period, ...finance, id: "payment", type: "record", reference: "BANK-001", proofId: "private-proof",
  paidOn: "2026-12-01", baCentavos: 70, paCentavos: 0, pbCentavos: 0,
} as const;
const confirmation = { ...admin, id: "confirm", type: "confirm", paymentId: payment.id } as const;

function run(...commands: PayrollCommand[]): PayrollLedger {
  return commands.reduce<PayrollLedger>((ledger, command) => appendPayroll(ledger, command, closed), []);
}

function early(ledger: PayrollLedger, installment: 1 | 2, cents: number, eligible: number): PayrollLedger {
  const date = installment === 1 ? "2026-11-14" : "2026-11-27";
  const context = { closedMonths: [], earlyBaEligibility: { ...period, installment, cumulativeCentavos: eligible } };
  const base = { ...period, installment, date };
  const recorded = appendPayroll(appendPayroll(appendPayroll(ledger, {
    ...base, actorId: "finance", id: `early-prepare-${installment}`, type: "prepare", baCentavos: cents, paCentavos: 0, pbCentavos: 0,
  }, context), {
    ...base, actorId: "admin", id: `early-release-${installment}`, type: "release",
  }, context), {
    ...payment, ...base, id: `early-record-${installment}`, reference: `early-bank-${installment}`, paidOn: date, baCentavos: cents,
  }, context);
  return appendPayroll(recorded, { ...confirmation, id: `early-confirm-${installment}`, paymentId: `early-record-${installment}`, date }, context);
}

describe("allowance payroll ledger", () => {
  it("requires a closed month and a different approver before recording monthly payroll", () => {
    expect(() => appendPayroll([], prepare, { closedMonths: [] })).toThrow(/closed month/i);
    const calculated = run(prepare);
    expect(payrollPosition(calculated, period)).toMatchObject({ status: "CALCULATED", due: totals });
    expect(() => appendPayroll(calculated, payment, closed)).toThrow(/release/i);
    expect(() => appendPayroll(calculated, { ...release, actorId: prepare.actorId }, closed)).toThrow(/different/i);
    const released = appendPayroll(calculated, release, closed);
    expect(payrollPosition(released, period)?.status).toBe("RELEASED");
    expect(() => appendPayroll(released, { ...prepare, id: "rewrite", baCentavos: 150 }, closed)).toThrow(/already prepared/i);
    expect(calculated).toHaveLength(1);
  });

  it("counts only verified external payments as paid and exposes a receipt only after confirmation", () => {
    const recorded = run(prepare, release, payment);
    expect(payrollPosition(recorded, period)).toMatchObject({ status: "RELEASED", paid: { baCentavos: 0 }, pending: { baCentavos: 70 } });
    expect(payrollReceipt(recorded, payment.id)).toBeNull();
    expect(() => appendPayroll(recorded, { ...confirmation, actorId: payment.actorId }, closed)).toThrow(/different/i);
    const partial = appendPayroll(recorded, confirmation, closed);
    expect(payrollPosition(partial, period)).toMatchObject({ status: "PARTIALLY_PAID", paid: { baCentavos: 70 }, outstanding: { baCentavos: 31, paCentavos: 31, pbCentavos: 7 } });
    expect(payrollReceipt(partial, payment.id)).toMatchObject({ paymentId: payment.id, reference: payment.reference, confirmedBy: "admin", baCentavos: 70 });
    const finalPayment = { ...payment, id: "balance", reference: "BANK-002", baCentavos: 31, paCentavos: 31, pbCentavos: 7 };
    const paid = appendPayroll(appendPayroll(partial, finalPayment, closed), { ...confirmation, id: "confirm-balance", paymentId: finalPayment.id }, closed);
    expect(payrollPosition(paid, period)).toMatchObject({ status: "PAID", paid: totals, outstanding: { baCentavos: 0, paCentavos: 0, pbCentavos: 0 } });
  });

  it("rejects invalid centavos, missing proof and over-allocation even while a payment is pending", () => {
    expect(() => run({ ...prepare, baCentavos: 0.1 })).toThrow(/centavos/i);
    expect(() => run({ ...prepare, baCentavos: Number.MAX_SAFE_INTEGER + 1 })).toThrow(/centavos/i);
    expect(() => run(prepare, release, { ...payment, proofId: " " })).toThrow(/proof/i);
    expect(() => run(prepare, release, { ...payment, paidOn: "2026-02-30" })).toThrow(/date/i);
    expect(() => run(prepare, release, { ...payment, paidOn: "2026-12-01 " })).toThrow(/date/i);
    expect(() => run(prepare, release, { ...payment, date: "2026-12-01 " })).toThrow(/date/i);
    expect(() => run(prepare, release, payment, { ...payment, id: "extra", reference: "BANK-002", baCentavos: 32 })).toThrow(/available/i);
    expect(() => run(prepare, release, { ...payment, baCentavos: 0, pbCentavos: 8 })).toThrow(/available/i);
  });

  it("treats retries as no-ops and rejects reused IDs or external references across payees", () => {
    const other = { memberId: "other", month: period.month };
    const confirmed = run(prepare, release, payment, confirmation, { ...prepare, ...other, id: "other-prepare" }, { ...release, ...other, id: "other-release" });
    expect(appendPayroll(confirmed, { ...payment }, closed)).toBe(confirmed);
    expect(appendPayroll(confirmed, { ...confirmation }, closed)).toBe(confirmed);
    expect(() => appendPayroll(confirmed, { ...payment, baCentavos: 71 }, closed)).toThrow(/idempotency/i);
    expect(() => appendPayroll(confirmed, { ...payment, ...other, id: "other-payment", reference: " bank-001 " }, closed)).toThrow(/reference/i);
    expect(() => appendPayroll(confirmed, { ...confirmation, id: "again" }, closed)).toThrow(/confirmed/i);
  });

  it("limits early payroll to two eligible BA-only installments against the cumulative eligibility", () => {
    const first = early([], 1, 61, 61);
    expect(() => early(first, 2, 40, 100)).toThrow(/eligibility/i);
    const both = early(first, 2, 39, 100);
    const repeated = { ...prepare, installment: 2, date: "2026-11-28", id: "new-early", baCentavos: 1, paCentavos: 0, pbCentavos: 0 } as const;
    expect(() => appendPayroll(both, repeated, { closedMonths: [], earlyBaEligibility: { ...period, installment: 2, cumulativeCentavos: 110 } })).toThrow(/already prepared/i);
    const advance = { ...prepare, installment: 1, date: "2026-11-14", baCentavos: 61, pbCentavos: 0 } as const;
    const november = { closedMonths: [], earlyBaEligibility: { ...period, installment: 1 as const, cumulativeCentavos: 61 } };
    expect(() => appendPayroll([], advance, november)).toThrow(/BA only/i);
    expect(() => appendPayroll([], { ...advance, paCentavos: 0 }, { closedMonths: [] })).toThrow(/eligibility/i);
    expect(() => appendPayroll([], { ...advance, paCentavos: 0 }, { ...november, ...closed })).toThrow(/open month/i);
  });

  it("flags early money above final BA without offsetting PA, PB or another pay period", () => {
    const earlyPaid = early(early([], 1, 61, 61), 2, 40, 101);
    const calculated = appendPayroll(earlyPaid, { ...prepare, baCentavos: 80 }, closed);
    const released = appendPayroll(calculated, release, closed);
    expect(payrollPosition(released, period)).toMatchObject({
      status: "PARTIALLY_PAID", due: { ...totals, baCentavos: 80 }, overpaidBaCentavos: 21,
      outstanding: { baCentavos: 0, paCentavos: 31, pbCentavos: 7 },
    });
    expect(() => appendPayroll(released, payment, closed)).toThrow(/available/i);
    const next = { ...period, month: "2026-12" };
    const nextPrepared = appendPayroll(released, { ...prepare, ...next, date: "2027-01-01", id: "next-prepare" }, { closedMonths: [period.month, next.month] });
    expect(payrollPosition(nextPrepared, next)?.outstanding).toEqual(totals);
  });

  it("reserves pending early BA at close and never lets it be paid again through the monthly release", () => {
    const base = { ...period, installment: 1, date: "2026-11-14" } as const;
    const context = { closedMonths: [], earlyBaEligibility: { ...period, installment: 1 as const, cumulativeCentavos: 70 } };
    let ledger = appendPayroll([], { ...prepare, ...base, baCentavos: 70, paCentavos: 0, pbCentavos: 0 }, context);
    ledger = appendPayroll(ledger, { ...release, ...base }, context);
    ledger = appendPayroll(ledger, { ...payment, ...base, paidOn: base.date }, context);
    ledger = appendPayroll(appendPayroll(ledger, { ...prepare, id: "monthly" }, closed), { ...release, id: "monthly-release" }, closed);
    expect(payrollPosition(ledger, period)).toMatchObject({ pending: { baCentavos: 70 }, available: { baCentavos: 31 } });
    expect(() => appendPayroll(ledger, { ...payment, id: "too-much", reference: "BANK-2", baCentavos: 32 }, closed)).toThrow(/available/i);
    ledger = appendPayroll(ledger, confirmation, closed);
    expect(payrollPosition(ledger, period)).toMatchObject({ paid: { baCentavos: 70 }, available: { baCentavos: 31 } });
  });

  it("records a signed correction in the next open month without changing or auto-netting the original figures", () => {
    const original = run(prepare, release);
    const correct = {
      ...period, ...admin, date: "2027-01-05", id: "correction", type: "correct", reference: "ADJ-1", reason: "Corrected review",
      baCentavos: -5, paCentavos: 0, pbCentavos: 0,
    } as const;
    const context = { closedMonths: [period.month, "2026-12"] };
    const corrected = appendPayroll(original, correct, context);
    expect(corrected.at(-1)).toMatchObject({ postingMonth: "2027-01", ...correct });
    expect(payrollPosition(corrected, period)).toEqual(payrollPosition(original, period));
    expect(appendPayroll(corrected, correct, context)).toBe(corrected);
    expect(() => appendPayroll(corrected, { ...correct, id: "duplicate" }, context)).toThrow(/reference/i);
  });

  it("carries only the previous month's early BA excess, and only into BA", () => {
    // The November final BA is the prepared BA (101). Two early BA installments total 120 and are confirmed,
    // so the early BA is 19 over the final BA. The early helper builds real prepare, release, record and confirm events.
    const over = early(early(run(prepare, release), 1, 60, 200), 2, 60, 200);
    expect(payrollPosition(over, period)?.overpaidBaCentavos).toBe(19);
    expect(carriedEarlyBaExcess(over, period.memberId, "2026-12")).toBe(19);
    expect(carriedEarlyBaExcess(over, period.memberId, "2026-11")).toBe(0);
    expect(carriedEarlyBaExcess(over, period.memberId, "2027-01")).toBe(0);
  });

  it("posts a correction into the next open month without changing the closed month's due", () => {
    const original = run(prepare, release);
    const corrected = appendPayroll(original, {
      ...period, ...admin, date: "2027-01-05", id: "correction", type: "correct", reference: "ADJ-2", reason: "Corrected review",
      baCentavos: -5, paCentavos: 0, pbCentavos: 0,
    } as const, { closedMonths: [period.month, "2026-12"] });
    const january = { memberId: period.memberId, month: "2027-01" };
    const preparedJanuary = appendPayroll(corrected, { ...january, ...finance, date: "2027-02-01", id: "january-prepare", type: "prepare", ...totals } as const, { closedMonths: [period.month, "2027-01"] });
    expect(payrollPosition(preparedJanuary, january)?.due).toEqual({ baCentavos: 96, paCentavos: 31, pbCentavos: 7 });
    expect(payrollPosition(preparedJanuary, period)?.due).toEqual(totals);
  });
});
