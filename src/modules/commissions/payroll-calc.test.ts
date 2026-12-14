import { describe, expect, it } from "vitest";
import { calculatePayroll, type PayrollInput, type PayrollMember, type PayrollSale } from "./payroll-calc";

const director: PayrollMember = {
  id: "svd", parentId: null, position: "SVD", contractStartDate: "2026-01-01",
  appointmentDate: "2026-01-01", engagementEndDate: null, suspensionDate: null,
};
const manager: PayrollMember = { ...director, id: "sm", parentId: "svd", position: "SM" };
const seller: PayrollMember = { id: "ost", parentId: "sm", position: "OST" };
const sale: PayrollSale = {
  id: "vip", product: "VIP", saleDate: "2026-08-01", closedDealDate: "2026-09-03",
  tcpCentavos: 10_000, sellerMemberId: "ost", referrerMemberId: null,
};
const base: PayrollInput = { month: "2026-09", members: [director, manager, seller], vacancies: [], sales: [sale], collections: [] };
const receipt = (id: string, saleId: string, date: string, amountCentavos: number) => ({ id, saleId, date, amountCentavos });

describe("calculatePayroll", () => {
  it("returns every leader and counts own production once in the team union", () => {
    const result = calculatePayroll({ ...base, sales: [{ ...sale, sellerMemberId: "sm", referrerMemberId: "ost" }, {
      ...sale, id: "own", sellerMemberId: "sm", referrerMemberId: "sm",
    }], members: [...base.members, { ...director, id: "ssm", position: "SSM", parentId: "svd" }] });
    expect(result.blockers).toEqual([]);
    expect(result.leaders.map(({ memberId, extended }) => [memberId, extended.ownTcpCentavos, extended.teamTcpCentavos])).toEqual([
      ["svd", 0, 20_000], ["sm", 20_000, 20_000], ["ssm", 0, 0],
    ]);
  });

  it("keeps older and pending deal receipts separate from the current Closed Deal TCP", () => {
    const result = calculatePayroll({ ...base, sales: [sale, { ...sale, id: "old", closedDealDate: "2026-08-23" },
      { ...sale, id: "pending", closedDealDate: null }], collections: [
      receipt("p1", "vip", "2026-08-31T16:00:00Z", 500), receipt("p2", "old", "2026-09-02", 1_000),
      receipt("p3", "pending", "2026-09-30", 2_000), receipt("p4", "vip", "2026-09-30T16:00:00Z", 4_000),
      receipt("adj", "old", "2026-09-02", -100),
    ] });
    expect(result.blockers).toEqual([]);
    expect(result.leaders[1].extended).toMatchObject({ teamTcpCentavos: 10_000, collectionsCentavos: 3_400 });
    expect(result.leaders[1].entries.map(({ sourceId }) => sourceId).sort()).toEqual(["adj", "p1", "p2", "p3", "vip"]);
  });

  it("credits inherited VIP at 40% and IGP at 20%, instead of full receipts or historical TCP", () => {
    const result = calculatePayroll({ ...base, members: [director, { ...manager, appointmentDate: "2026-09-01" }, seller],
      sales: [sale, { ...sale, id: "igp", product: "IGP", closedDealDate: "2026-08-25" }], collections: [
        receipt("p1", "vip", "2026-09-10", 1_000), receipt("p2", "igp", "2026-09-10", 3_000),
      ] });
    expect(result.leaders[1].extended).toMatchObject({ teamTcpCentavos: 0, collectionsCentavos: 0, assumedCreditCentavos: 1_000 });
    expect(result.leaders[0].extended).toMatchObject({ teamTcpCentavos: 10_000, collectionsCentavos: 4_000, assumedCreditCentavos: 0 });
    expect(result.leaders[1].entries).toMatchObject([{ sourceId: "p1", rateBp: 4_000 }, { sourceId: "p2", rateBp: 2_000 }]);
  });

  it("uses engagement and vacancy dates for days and events, while preserving the current upline roll-up", () => {
    const result = calculatePayroll({ ...base, members: [director, { ...manager, contractStartDate: "2026-08-16", appointmentDate: "2026-09-03",
      engagementEndDate: "2026-09-20", suspensionDate: "2026-09-20" }, seller], vacancies: [
      { seatMemberId: "sm", startDate: "2026-09-05", filledOn: "2026-09-09" },
    ], sales: [{ ...sale, saleDate: "2026-09-03", closedDealDate: "2026-09-06" }], collections: [
      receipt("vacant", "vip", "2026-09-05", 1_000), receipt("return", "vip", "2026-09-09", 2_000),
      receipt("before-suspension", "vip", "2026-09-19", 3_000), receipt("suspended", "vip", "2026-09-20", 4_000),
    ] });
    expect(result.leaders[1].qualifying).toMatchObject({ days: 9, teamTcpCentavos: 0, collectionsCentavos: 2_000 });
    expect(result.leaders[1].extended).toMatchObject({ days: 4, collectionsCentavos: 3_000 });
    expect(result.leaders[0].extended).toMatchObject({ days: 30, teamTcpCentavos: 10_000, collectionsCentavos: 10_000 });
  });

  it("uses configured amounts and targets and keeps the engagement end day eligible", () => {
    const result = calculatePayroll({ ...base, members: [{ ...manager, parentId: null, contractStartDate: "2026-09-01",
      engagementEndDate: "2026-09-15", overrides: { ba: 9_003 } }, seller], terms: { SM: {
      baTarget: 2_000, paTarget: 2_000, pbTarget: 2_000, ba: 6_000, pa: 4_000, pbRateBp: 1_000,
    } }, sales: [{ ...sale, saleDate: "2026-09-01" }],
    collections: [receipt("last", "vip", "2026-09-15", 1_000), receipt("late", "vip", "2026-09-16", 5_000)] });
    expect(result.leaders[0].qualifying).toMatchObject({ days: 15, collectionsCentavos: 1_000 });
    expect(result.leaders[0].result).toEqual({ baCentavos: 4_502, paCentavos: 2_000, pbCentavos: 250 });
  });

  it("discounts a departed originator's account only for the first eligible upline", () => {
    const origin = { ...seller, engagementEndDate: "2026-09-02" };
    const result = calculatePayroll({ ...base, members: [director, manager, origin], sales: [{ ...sale, closedDealDate: "2026-08-25" }],
      collections: [receipt("inherited", "vip", "2026-09-10", 1_000)] });
    expect(result.leaders[1].extended).toMatchObject({ teamTcpCentavos: 0, collectionsCentavos: 0, assumedCreditCentavos: 400 });
    expect(result.leaders[0].extended).toMatchObject({ teamTcpCentavos: 0, collectionsCentavos: 1_000, assumedCreditCentavos: 0 });
  });

  it("takes pre-issuance receipt events and accepts a seat filled as soon as the vacancy began", () => {
    const result = calculatePayroll({ ...base, sales: [{ ...sale, saleDate: "2026-09-03" }],
      vacancies: [{ seatMemberId: "sm", startDate: "2026-09-01", filledOn: "2026-09-01" }],
      collections: [receipt("reservation", "vip", "2026-09-01", 1_000)] });
    expect(result.blockers).toEqual([]);
    expect(result.leaders[1].extended).toMatchObject({ days: 30, collectionsCentavos: 1_000 });
  });

  it("excludes inclusive suspension periods and resumes on the next day", () => {
    const result = calculatePayroll({ ...base, members: [director, { ...manager, suspensionDate: undefined,
      suspensionPeriods: [{ startDate: "2026-09-02", endDate: "2026-09-04" }, { startDate: "2026-09-30", endDate: null }],
    }, seller], collections: [receipt("last-suspended", "vip", "2026-09-04", 100), receipt("resumed", "vip", "2026-09-05", 200)] });
    expect(result.leaders[1].blockers).toEqual([]);
    expect(result.leaders[1].extended).toMatchObject({ days: 26, teamTcpCentavos: 0, collectionsCentavos: 200 });
  });

  it("nets signed adjustments before rounding inherited credits and blocks negative net collections", () => {
    const input = { ...base, members: [director, { ...manager, appointmentDate: "2026-09-01" }, seller] };
    const result = calculatePayroll({ ...input, inheritedRateBp: { VIP: 5_000 }, collections: [
      receipt("first", "vip", "2026-09-05", 3), receipt("second", "vip", "2026-09-06", 3), receipt("adjust", "vip", "2026-09-07", -1),
    ] });
    expect(result.leaders[1].extended.assumedCreditCentavos).toBe(2);
    const negative = calculatePayroll({ ...input, collections: [receipt("adjust", "vip", "2026-09-07", -1)] });
    for (const leader of negative.leaders) {
      expect(leader.result).toBeNull();
      expect(leader.blockers).toContainEqual({ code: "negative_net_collections", sourceId: leader.memberId });
    }
  });

  it("blocks incomplete source data instead of returning a payable number", () => {
    const result = calculatePayroll({ ...base, members: [director, { ...manager, appointmentDate: undefined, suspensionDate: undefined }, seller],
      sales: [{ ...sale, saleDate: undefined }], collections: [receipt("orphan", "missing", "2026-09-01", 1_000)] });
    expect(result.blockers).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: "missing_sale_date", sourceId: "vip" }),
      expect.objectContaining({ code: "missing_sale", sourceId: "orphan" }),
    ]));
    expect(result.leaders[1].blockers.map(({ code }) => code)).toEqual(expect.arrayContaining(["missing_appointment", "unknown_suspension"]));
    expect(result.leaders.every(({ result }) => result === null)).toBe(true);
  });
});
