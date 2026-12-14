// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { LeaderPayrollView } from "@/data/contracts/leader-payroll";

const state = vi.hoisted(() => ({ view: null as LeaderPayrollView | null }));

vi.mock("@/server/auth/actor", () => ({ requireActor: vi.fn(async () => ({ userId: "admin" })) }));
vi.mock("@/server/audit", () => ({ recordAudit: vi.fn(async () => undefined) }));
vi.mock("@/server/services/leader-payroll", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/services/leader-payroll")>();
  return { ...actual, payrollView: vi.fn(async () => state.view) };
});

import { GET } from "./route";

type Row = LeaderPayrollView["rows"][number];
const memberId = "a".repeat(32);
const leader: Row = {
  memberId, memberName: "Rosa Cruz", position: "SM",
  status: "Released", netCentavos: 12350, confirmedCentavos: 0, balanceCentavos: 12350,
  deductionsCentavos: 100, adjustmentsCentavos: -50, carriedEarlyBaCentavos: 0, corrections: [], excessEarlyBaCentavos: 0, issues: [], advances: [], sources: [],
  result: { baCentavos: 10000, paCentavos: 2000, pbCentavos: 500 },
  qualifying: { days: 10, teamTcpCentavos: 0, collectionsCentavos: 0, assumedCreditCentavos: 0 },
  extended: { days: 0, teamTcpCentavos: 0, collectionsCentavos: 0, assumedCreditCentavos: 0 },
  payments: [],
};
const paid: Row = {
  ...leader, memberId: "b".repeat(32), memberName: "Mateo Reyes", position: "SSM",
  status: "Paid", netCentavos: 5000, confirmedCentavos: 5000, balanceCentavos: 0,
  deductionsCentavos: 0, adjustmentsCentavos: 0,
  result: { baCentavos: 5000, paCentavos: 0, pbCentavos: 0 },
};
const view: LeaderPayrollView = {
  month: "2027-01", rows: [leader, paid], issues: [], lifecycle: "released", liveEnabled: true,
  canPrepare: false, canApprove: false, canWithhold: false, canRecordPayment: false,
  canConfirmPayment: false, canRequestEarly: false, canApproveEarly: false, canCorrect: false, canViewProof: false,
};

function request(query: string) {
  return new NextRequest(`http://localhost:3000/api/v1/commissions/payroll/export?${query}`, {
    headers: { cookie: "afhomes_session=test" },
  });
}

async function body(query: string) {
  const response = await GET(request(query));
  expect(response.status).toBe(200);
  return (await response.text()).replace(/^\uFEFF/, "");
}

afterEach(() => {
  state.view = null;
  vi.clearAllMocks();
});

describe("GET /api/v1/commissions/payroll/export", () => {
  it("adds the register totals row and keeps the audit count to leader rows", async () => {
    state.view = view;
    const csv = await body("month=2027-01&format=csv");
    const lines = csv.trimEnd().split("\r\n");
    expect(lines.at(-1)).toBe("Total,,,150,20,5,1,-0.5,173.5,50,123.5");
    expect(lines).toHaveLength(6);
    expect(csv).toContain("Leader Payroll Register");
  });

  it("does not add a totals row to a leader statement", async () => {
    state.view = view;
    const csv = await body(`month=2027-01&format=csv&memberId=${memberId}`);
    expect(csv).toContain("Leader Allowance Statement");
    expect(csv).not.toContain("\r\nTotal,");
  });

  it("does not add a totals row to a payment receipt", async () => {
    state.view = {
      ...view,
      rows: [{ ...leader, status: "Paid", confirmedCentavos: 12350, balanceCentavos: 0, payments: [
        { id: "payment-1", amountCentavos: 12350, paidOn: "2027-02-01", method: "cash", reference: "REF-1", proofId: "proof-1", confirmed: true },
      ] }],
    };
    const csv = await body(`month=2027-01&format=csv&memberId=${memberId}&paymentId=payment-1`);
    expect(csv).toContain("Leader Payroll Payment Receipt");
    expect(csv).not.toContain("\r\nTotal,");
  });
});
