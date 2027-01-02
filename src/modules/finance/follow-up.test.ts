import { describe, expect, it } from "vitest";
import { callDue, followUpErrors, type FollowUpInput } from "./follow-up";
import { dueWithin } from "./rules";
import type { Payment } from "./types";

const today = "2027-01-29";
const note: FollowUpInput = { contactDate: today, result: "reached", note: "", nextCallDate: null };

describe("follow-up notes", () => {
  it("accepts a call made today and refuses wrong dates", () => {
    expect(followUpErrors(note, today)).toEqual({});
    expect(followUpErrors({ ...note, contactDate: "2027-01-30" }, today)).toEqual({ contactDate: "The contact date cannot be in the future." });
    expect(followUpErrors({ ...note, nextCallDate: "2027-01-28" }, today)).toEqual({ nextCallDate: "The next call date cannot be in the past." });
    expect(followUpErrors({ ...note, nextCallDate: today }, today)).toEqual({});
  });
  it("needs a note for Other and keeps notes short", () => {
    expect(followUpErrors({ ...note, result: "other", note: " " }, today).note).toBe("Write what happened.");
    expect(followUpErrors({ ...note, note: "x".repeat(501) }, today).note).toBe("Use 500 characters or fewer.");
  });
  it("reminds on the day and after, and a later note without a date clears it", () => {
    const latest = { contactDate: today, result: "promised", nextCallDate: today, recordedByName: "Finance" };
    expect(callDue(latest, today)).toBe(true);
    expect(callDue({ ...latest, nextCallDate: "2027-01-30" }, today)).toBe(false);
    expect(callDue({ ...latest, nextCallDate: null }, today)).toBe(false);
    expect(callDue(null, today)).toBe(false);
  });
});

describe("payments due soon", () => {
  const line = (seq: number, dueDate: string | null, amountCentavos = 10_000) => ({ seq, label: `Installment ${seq}`, purpose: "installment" as const, amountCentavos, dueDate });
  const paid = (amountCentavos: number) => ({ status: "verified", amountCentavos, adjustments: [] }) as unknown as Payment;
  const due = (lines: ReturnType<typeof line>[], payments: Payment[] = []) => dueWithin({ schedule: lines } as never, payments, today, 7);

  it("counts today and the seventh day, across a month end, but not the eighth", () => {
    expect(due([line(1, today)])).toEqual({ date: today, amountCentavos: 10_000 });
    expect(due([line(1, "2027-02-05")])).toEqual({ date: "2027-02-05", amountCentavos: 10_000 });
    expect(due([line(1, "2027-02-06")])).toBeNull();
  });
  it("leaves out overdue lines, lines with no date and paid lines", () => {
    expect(due([line(1, "2027-01-20"), line(2, "2027-02-01")])).toEqual({ date: "2027-02-01", amountCentavos: 10_000 });
    expect(due([line(1, null)])).toBeNull();
    expect(due([line(1, today)], [paid(10_000)])).toBeNull();
  });
  it("shows only the unpaid part and adds up lines in the same week", () => {
    expect(due([line(1, "2027-01-30"), line(2, "2027-02-02")], [paid(4_000)])).toEqual({ date: "2027-01-30", amountCentavos: 16_000 });
  });
});
