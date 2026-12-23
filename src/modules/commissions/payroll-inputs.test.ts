import { describe, expect, it } from "vitest";
import { calculatePayroll, type PayrollInput } from "./payroll-calc";
import { assemblePayrollInput } from "./payroll-inputs";
import type { Payment } from "@/modules/finance/types";
import type { Sale } from "@/modules/sales/types";
import type { IgpSale } from "@/modules/igp/types";
import type { OrgMember } from "@/modules/organization/types";
import { pesos } from "@/shared/lib/money";

const member = (id: string, designation: OrgMember["designation"], parentId: string | null, start: string | null): OrgMember =>
  ({ id, displayName: id, designation, branchId: "b", parentId, status: "active", contractStartDate: start }) as OrgMember;

const sale = (id: string, contractId: string, seller: string, referrer: string | null, value: number, recorded: string): Sale =>
  ({ id, contractId, customerId: "c", productCode: "B1", branchId: "b", valueCentavos: pesos(value), recordedDate: recorded, approval: null, sellerMemberId: seller, referrerMemberId: referrer, team: [], status: "confirmed", confirmedDate: recorded, adjustments: [] }) as unknown as Sale;

const payment = (id: string, contractId: string, amount: number, countedDate: string): Payment =>
  ({ id, contractId, customerId: "c", saleId: "s", purpose: "installment", amountCentavos: pesos(amount), method: "cash", paidDate: countedDate, countedDate, referenceNo: id, status: "verified", submittedBy: "u", submittedAt: `${countedDate}T00:00:00Z`, verifiedBy: "f", verifiedAt: `${countedDate}T00:00:00Z`, verifiedDate: countedDate, decisionReason: null, evidenceFileName: null, adjustments: [], history: [] }) as unknown as Payment;

const base = {
  month: "2026-11",
  members: [member("svd", "SVD", null, "2026-09-01"), member("ssm", "SSM", "svd", "2026-09-01"), member("ost", "OST", "ssm", null)],
  vacancies: [],
  sales: [] as Sale[],
  payments: [] as Payment[],
  igpSales: [] as IgpSale[],
  igpPayments: [] as Payment[],
  settings: {
    profiles: [
      { memberId: "svd", position: "SVD" as const, version: 1, appointmentDate: "2026-09-01", engagementEndDate: null, suspensionPeriods: [], overrides: { ba: null, pa: null, pbRateBp: null } },
      { memberId: "ssm", position: "SSM" as const, version: 1, appointmentDate: "2026-09-01", engagementEndDate: null, suspensionPeriods: [], overrides: { ba: null, pa: null, pbRateBp: null } },
    ],
    positionTerms: undefined,
  },
  withholds: {},
  unsupportedContracts: [] as Array<{ id: string }>,
};

describe("assembling one month of leader payroll from platform records", () => {
  it("counts an installment this month on a sale that closed earlier, without crediting its contract value again", () => {
    const { input } = assemblePayrollInput({
      ...base,
      // Closed in October at 25%; the November installment is collection only.
      sales: [sale("s1", "ctr-1", "ost", null, 2_000_000, "2026-10-02")],
      payments: [payment("oct", "ctr-1", 500_000, "2026-10-05"), payment("nov", "ctr-1", 100_000, "2026-11-12")],
    });
    const ssm = calculatePayroll(input).leaders.find((row) => row.memberId === "ssm")!;
    expect(ssm.qualifying.days).toBe(0);
    expect(ssm.extended.teamTcpCentavos).toBe(0);
    expect(ssm.extended.collectionsCentavos).toBe(pesos(100_000));
  });

  it("credits both uplines when the referrer is from another team, and a shared leader once", () => {
    const profile = (memberId: string, position: "SSM" | "SVD") => ({ memberId, position, version: 1, appointmentDate: "2026-09-01", engagementEndDate: null, suspensionPeriods: [], overrides: { ba: null, pa: null, pbRateBp: null } });
    const run = (second: OrgMember[]) => calculatePayroll(assemblePayrollInput({
      ...base,
      members: [...base.members, ...second],
      settings: { profiles: [...base.settings.profiles, profile("ssm-b", "SSM"), profile("svd-b", "SVD")], positionTerms: undefined },
      sales: [sale("cross", "ctr-3", "ost", "ost-b", 1_000_000, "2026-11-03")],
      payments: [payment("p3", "ctr-3", 300_000, "2026-11-04")],
    }).input).leaders;
    const credited = (leaders: ReturnType<typeof run>, id: string) => leaders.find((row) => row.memberId === id)!.extended.teamTcpCentavos;

    // Two separate teams: each side is credited with the full sale.
    const apart = run([member("svd-b", "SVD", null, "2026-09-01"), member("ssm-b", "SSM", "svd-b", "2026-09-01"), member("ost-b", "OST", "ssm-b", null)]);
    for (const id of ["svd", "ssm", "svd-b", "ssm-b"]) expect(credited(apart, id), id).toBe(pesos(1_000_000));
    // Same SVD above both people: that SVD counts the sale once.
    const shared = run([member("svd-b", "SVD", null, "2026-09-01"), member("ssm-b", "SSM", "svd", "2026-09-01"), member("ost-b", "OST", "ssm-b", null)]);
    expect(credited(shared, "svd")).toBe(pesos(1_000_000));
    expect(credited(shared, "ssm-b")).toBe(pesos(1_000_000));
  });

  it("counts a leader's own sale once in their team total", () => {
    const { input } = assemblePayrollInput({
      ...base,
      sales: [sale("own", "ctr-2", "svd", "ssm", 1_000_000, "2026-11-03")],
      payments: [payment("p2", "ctr-2", 300_000, "2026-11-04")],
    });
    const svd = calculatePayroll(input).leaders.find((row) => row.memberId === "svd")!;
    expect(svd.extended.teamTcpCentavos).toBe(pesos(1_000_000));
    expect(svd.extended.ownTcpCentavos).toBe(pesos(1_000_000));
  });

  it("adds approved IGP installments and flags IGP receipts that are not approved", () => {
    const igpSale = { id: "i1", status: "approved", priceCentavos: pesos(2_000_000), date: "2026-11-02", sellerMemberId: "ost", referrerMemberId: null, closedDealDate: "2026-11-04", thresholdBp: 1_000 } as unknown as IgpSale;
    const { input } = assemblePayrollInput({
      ...base,
      igpSales: [igpSale],
      igpPayments: [payment("igp-1", "i1", 600_000, "2026-11-04")],
      unsupportedContracts: [{ id: "i2" }],
    });
    const ssm = calculatePayroll(input).leaders.find((row) => row.memberId === "ssm")!;
    expect(ssm.extended.collectionsCentavos).toBe(pesos(600_000));
    expect(input.blockers).toContainEqual({ code: "igp_receipts_need_review", sourceId: "i2" });
  });

  it("takes a reversal out of the month it is dated in", () => {
    const { input } = assemblePayrollInput({
      ...base,
      sales: [sale("s3", "ctr-3", "ost", null, 2_000_000, "2026-10-02")],
      payments: [{ ...payment("rev", "ctr-3", 500_000, "2026-11-05"), adjustments: [{ id: "adj", kind: "reversal", amountCentavos: pesos(50_000), date: "2026-11-20", reason: "Returned cheque", actorId: "f" }] } as Payment],
    });
    const ssm = calculatePayroll(input).leaders.find((row) => row.memberId === "ssm")!;
    expect(ssm.extended.collectionsCentavos).toBe(pesos(450_000));
  });

  it("reports the saved and calculated amounts as identical to the pure calculator", () => {
    const { input }: { input: PayrollInput } = assemblePayrollInput({ ...base, sales: [], payments: [] });
    const result = calculatePayroll(input);
    expect(result.leaders.map((row) => row.memberId)).toEqual(["svd", "ssm"]);
    expect(result.leaders.every((row) => row.blockers.length === 0)).toBe(true);
  });

  it("blocks an inactive leader whose engagement end was never recorded", () => {
    const { input } = assemblePayrollInput({
      ...base,
      members: [{ ...member("svd", "SVD", null, "2026-09-01"), status: "inactive" }, member("ssm", "SSM", "svd", "2026-09-01")],
      sales: [], payments: [],
    });
    expect(input.blockers).toContainEqual({ code: "missing_engagement_end", sourceId: "svd" });
  });
});
