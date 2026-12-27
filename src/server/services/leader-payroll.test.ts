// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/v1/commissions/payroll/route";
import { SESSION_COOKIE } from "@/server/auth/session-constants";
import { getDevIdentity } from "@/data/seed/dev-identities";
import type { PayrollRowView } from "@/data/contracts/leader-payroll";
import { calculatePayroll } from "@/modules/commissions/payroll-calc";
import { payrollPosition, type PayrollLedger } from "@/modules/commissions/payroll-ledger";
import { payrollHistory, payrollRegisterTotals, runPayrollCommand, payrollView } from "./leader-payroll";

type TestPayrollState = { ledger: PayrollLedger; released?: boolean; snapshot?: PayrollRowView[] };
const states = new Map<string, { version: number; state: TestPayrollState }>();
const memberId = "aa".repeat(16);
let baTarget = 100;
let ownRate: { ba: number | null; pa: number | null; pbRateBp: number | null } | null = null;
vi.mock("@/server/auth/actor", () => ({ requireActor: async (cookie: string) => cookie === "finance" ? actor : { ...actor, identity: getDevIdentity("dev-clerk") } }));
vi.mock("./common", async (load) => ({ ...await load<typeof import("./common")>(), today: () => "2027-03-01" }));
vi.mock("./payroll-store", () => ({
  readRateRevision: async () => 0,
  guardRateRevision: () => {},
  readPayroll: async (month: string) => structuredClone(states.get(month)),
  readPayrollMonthLock: async () => ({ closedAt: "2027-03-01" }),
  writePayroll: async (_actor: unknown, month: string, _version: number | undefined, state: { ledger: PayrollLedger }) => { states.set(month, { version: 1, state }); },
}));
vi.mock("@/server/repositories/records", async (load) => ({ ...await load<typeof import("@/server/repositories/records")>(), loadCommissionClawbacks: async () => [] }));
let recordReads = 0;
vi.mock("./payroll-sources", () => ({ loadPayrollRecords: async () => { recordReads += 1; return {}; }, buildPayrollSources: async (month: string) => ({
  names: new Map([[memberId, "Leader"]]), signedDates: new Map(), effectiveDate: () => (month >= "2027-01" ? "2027-01-01" : null), override: () => ownRate, calculation: calculatePayroll({
    month, vacancies: [],
    members: [{ id: memberId, position: "SM", parentId: null, contractStartDate: "2026-10-01", appointmentDate: "2026-10-01", engagementEndDate: null, suspensionPeriods: [] }],
    terms: { SM: { baTarget, paTarget: 150, pbTarget: 200, ba: 10, pa: 30, pbRateBp: 1000 } },
    sales: [
      { id: "own", product: "VIP", saleDate: "2026-10-02", closedDealDate: `${month}-01`, tcpCentavos: 200, sellerMemberId: memberId, referrerMemberId: null },
      { id: "inherited", product: "VIP", saleDate: "2026-09-01", closedDealDate: "2026-09-01", tcpCentavos: 200, sellerMemberId: null, referrerMemberId: null, inheritedMemberIds: [memberId] },
    ],
    collections: [
      { id: "cash", saleId: "own", date: `${month}-01`, amountCentavos: 60 },
      { id: "assumed", saleId: "inherited", date: `${month}-01`, amountCentavos: 50 },
    ],
  }),
}) }));
vi.mock("./payroll-evidence", () => ({ assertPayrollEvidence: async () => {} }));

const actor = { userId: "finance", identity: getDevIdentity("dev-finance"), portal: "admin", accountStatus: "active" } as const;
const admin = { ...actor, userId: "admin", identity: getDevIdentity("dev-admin") };
afterEach(() => { states.clear(); recordReads = 0; baTarget = 100; ownRate = null; vi.unstubAllEnvs(); });

it("exposes the draft targets and the same production inputs and amounts used in Leader Payroll", async () => {
  expect(await payrollView(actor, "2027-02")).toMatchObject({ lifecycle: "draft", rows: [{
    memberId, position: "SM", result: { baCentavos: 10, paCentavos: 30, pbCentavos: 20 },
    extended: { teamTcpCentavos: 200, collectionsCentavos: 60, assumedCreditCentavos: 20 },
    appliedTargets: { baTarget: 100, paTarget: 150, pbTarget: 200 }, rateEffectiveDate: "2027-01-01",
  }] });
  expect(states.size).toBe(0);
});

it("keeps the prepared and released targets even when current settings change", async () => {
  vi.stubEnv("AFHOMES_LEADER_PAYROLL_LIVE", "true");
  const month = "2027-02";
  await runPayrollCommand(actor, { action: "prepare", month });
  baTarget = 1_000;
  const frozen = { result: { baCentavos: 10, paCentavos: 30, pbCentavos: 20 },
    extended: { teamTcpCentavos: 200, collectionsCentavos: 60, assumedCreditCentavos: 20 },
    appliedTargets: { baTarget: 100, paTarget: 150, pbTarget: 200 }, rateEffectiveDate: "2027-01-01" };
  expect(await payrollView(actor, month)).toMatchObject({ lifecycle: "closed", rows: [frozen] });
  await runPayrollCommand(admin, { action: "approve", month });
  expect(await payrollView(actor, month)).toMatchObject({ lifecycle: "released", rows: [frozen] });
});

it("shows the leader's override, freezes it on prepare and leaves old snapshots without one", async () => {
  vi.stubEnv("AFHOMES_LEADER_PAYROLL_LIVE", "true");
  const month = "2027-02";
  ownRate = { ba: 5, pa: null, pbRateBp: null };
  expect(await payrollView(actor, month)).toMatchObject({ rows: [{ override: { ba: 5, pa: null, pbRateBp: null } }] });
  await runPayrollCommand(actor, { action: "prepare", month });
  ownRate = null;
  expect(await payrollView(actor, month)).toMatchObject({ lifecycle: "closed", rows: [{ override: { ba: 5 } }] });
  const [row] = states.get(month)!.state.snapshot!;
  Reflect.deleteProperty(row, "override");
  ownRate = { ba: 9, pa: null, pbRateBp: null };
  expect((await payrollView(actor, month)).rows[0].override).toBeNull();
});

it("does not substitute current targets or an effective date into a legacy snapshot", async () => {
  const month = "2027-02";
  const [row] = (await payrollView(actor, month)).rows;
  const legacyRow = { ...row, result: { baCentavos: 99, paCentavos: 0, pbCentavos: 0 } };
  Reflect.deleteProperty(legacyRow, "appliedTargets");
  Reflect.deleteProperty(legacyRow, "rateEffectiveDate");
  const stored = { version: 3, state: { ledger: [], snapshot: [legacyRow] } };
  states.set(month, stored);
  expect(await payrollView(actor, month)).toMatchObject({ lifecycle: "closed", rows: [{
    result: { baCentavos: 99, paCentavos: 0, pbCentavos: 0 }, appliedTargets: null, rateEffectiveDate: null,
  }] });
  expect(states.get(month)).toEqual(stored);
});

it("serves draft, saved and empty months through the authorized payroll read", async () => {
  const get = (month: string, role = "finance") => GET(new NextRequest(`http://localhost/api/v1/commissions/payroll?month=${month}`, {
    headers: { Cookie: `${SESSION_COOKIE}=${role}` },
  }), { params: Promise.resolve({}) });
  const month = "2027-02";
  expect((await get(month, "clerk")).status).toBe(403);
  expect(await (await get(month)).json()).toMatchObject({ month, lifecycle: "draft", rows: [{ memberId, rateEffectiveDate: "2027-01-01" }] });

  const [row] = (await payrollView(actor, month)).rows;
  states.set(month, { version: 1, state: { ledger: [], snapshot: [
    { ...row, rateEffectiveDate: "2027-01-01" },
    { ...row, memberId: "bb".repeat(16), rateEffectiveDate: "2027-01-15" },
  ] } });
  const saved = await get(month);
  expect(saved.status).toBe(200);
  expect(saved.headers.get("Cache-Control")).toBe("no-store");
  expect(await saved.json()).toMatchObject({ month, lifecycle: "closed", rows: [
    { rateEffectiveDate: "2027-01-01" }, { rateEffectiveDate: "2027-01-15" },
  ] });

  states.set("2027-01", { version: 1, state: { ledger: [], snapshot: [] } });
  expect(await (await get("2027-01")).json()).toMatchObject({ month: "2027-01", lifecycle: "closed", rows: [] });
});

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

it("answers the year's months with one read of the records, equal to each month's register", async () => {
  const snapshot = (await payrollView(actor, "2027-01")).rows.map((row) => ({ ...row, result: { baCentavos: 7, paCentavos: 0, pbCentavos: 0 } }));
  states.set("2027-01", { version: 1, state: { ledger: [], snapshot } });
  recordReads = 0;
  const { months } = await payrollHistory(actor, "2027-03");
  expect(months.map(({ month, lifecycle }) => [month, lifecycle])).toEqual([["2027-01", "closed"], ["2027-02", "draft"], ["2027-03", "draft"]]);
  expect(recordReads).toBe(1);
  for (const { month, rows } of months) {
    const register = await payrollView(actor, month);
    expect(rows).toEqual(register.rows.map(({ memberId: id, memberName, position, result }) => ({ memberId: id, memberName, position, result })));
  }
  await expect(payrollHistory({ ...actor, identity: getDevIdentity("dev-clerk") }, "2027-03")).rejects.toMatchObject({ status: 403 });
});
