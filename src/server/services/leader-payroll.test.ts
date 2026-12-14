// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { getDevIdentity } from "@/data/seed/dev-identities";
import { payrollPosition, type PayrollLedger } from "@/modules/commissions/payroll-ledger";
import { payrollRegisterTotals, runPayrollCommand, payrollView } from "./leader-payroll";

const { states, memberId } = vi.hoisted(() => ({ states: new Map<string, { version: number; state: { ledger: PayrollLedger; released?: boolean } }>(), memberId: "aa".repeat(16) }));
vi.mock("./common", async (load) => ({ ...await load<typeof import("./common")>(), today: () => "2027-03-01" }));
vi.mock("./payroll-store", () => ({
  readPayroll: async (month: string) => structuredClone(states.get(month)),
  readPayrollMonthLock: async () => ({ closedAt: "2027-03-01" }),
  writePayroll: async (_actor: unknown, month: string, _version: number | undefined, state: { ledger: PayrollLedger }) => { states.set(month, { version: 1, state }); },
}));
vi.mock("@/server/repositories/records", async (load) => ({ ...await load<typeof import("@/server/repositories/records")>(), loadCommissionClawbacks: async () => [] }));
vi.mock("./payroll-sources", () => ({ buildPayrollSources: async () => ({ names: new Map([[memberId, "Leader"]]), signedDates: new Map(), calculation: {
  blockers: [], leaders: [{ memberId, position: "SM", blockers: [], entries: [], result: { baCentavos: 10, paCentavos: 30, pbCentavos: 20 } }],
} }) }));
vi.mock("./payroll-evidence", () => ({ assertPayrollEvidence: async () => {} }));

const actor = { userId: "finance", identity: getDevIdentity("dev-finance"), portal: "admin", accountStatus: "active" } as const;
const admin = { ...actor, userId: "admin", identity: getDevIdentity("dev-admin") };
afterEach(() => { states.clear(); vi.unstubAllEnvs(); });

it("applies prior excess only to next-month BA when a different administrator releases it", async () => {
  vi.stubEnv("AFHOMES_LEADER_PAYROLL_LIVE", "true");
  const month = "2027-01";
  const base = { month, memberId, actorId: "finance", date: "2027-02-01" };
  states.set(month, { version: 1, state: { released: true, ledger: [
    { ...base, type: "prepare", id: "prepared", baCentavos: 100, paCentavos: 0, pbCentavos: 0 },
    { ...base, type: "release", id: "released", actorId: "admin" },
    { ...base, type: "record", id: "advance", installment: 1, baCentavos: 119, paCentavos: 0, pbCentavos: 0, paidOn: "2027-01-15", reference: "early-ba", proofId: "proof" },
    { ...base, type: "confirm", id: "confirmed", paymentId: "advance", actorId: "admin" },
  ] } });
  const target = "2027-02";
  expect((await payrollView(actor, target)).rows[0]).toMatchObject({ carriedEarlyBaCentavos: 10, netCentavos: 50 });
  await runPayrollCommand(actor, { action: "prepare", month: target });
  await runPayrollCommand(admin, { action: "approve", month: target });
  expect(payrollPosition(states.get(target)!.state.ledger, { memberId, month: target })?.available).toEqual({ baCentavos: 10, paCentavos: 30, pbCentavos: 20 });
  expect(payrollPosition(states.get(month)!.state.ledger, { memberId, month })?.overpaidBaCentavos).toBe(19);
});

it("refuses pre-2027 payroll even when the live switches are on", async () => {
  vi.stubEnv("AFHOMES_LEADER_PAYROLL_LIVE", "true");
  vi.stubEnv("AFHOMES_LEADER_PAYROLL_EARLY_BA", "true");
  const month = "2026-12";
  await expect(runPayrollCommand(actor, { action: "prepare", month })).rejects.toMatchObject({ code: "before_payroll_start" });
});

it("sums every register column for the export total row", () => {
  expect(payrollRegisterTotals([
    { result: { baCentavos: 100, paCentavos: 30, pbCentavos: 20 }, deductionsCentavos: 10, adjustmentsCentavos: -5, netCentavos: 135, confirmedCentavos: 0, balanceCentavos: 135 },
    { result: { baCentavos: 200, paCentavos: 40, pbCentavos: 5 }, deductionsCentavos: 0, adjustmentsCentavos: 2, netCentavos: 247, confirmedCentavos: 100, balanceCentavos: 147 },
  ])).toEqual({
    baCentavos: 300, paCentavos: 70, pbCentavos: 25, deductionsCentavos: 10,
    adjustmentsCentavos: -3, netCentavos: 382, confirmedCentavos: 100, balanceCentavos: 282,
  });
});
