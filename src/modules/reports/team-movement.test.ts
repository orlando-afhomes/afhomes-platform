import { describe, expect, it } from "vitest";
import type { Contract, GenealogyEntry } from "@/modules/contracts/types";
import type { Payment } from "@/modules/finance/types";
import type { IgpSale } from "@/modules/igp/types";
import type { Sale } from "@/modules/sales/types";
import { teamMovement, type TeamMovementInput } from "./team-movement";

const person = (memberId: string, designation: GenealogyEntry["designation"]) => ({ memberId, displayName: memberId.toUpperCase(), designation });
const teamA = [person("ost", "OST"), person("sm", "SM"), person("ssm", "SSM"), person("svd-a", "SVD")];
const teamB = [person("svd-b", "SVD")];

const contract = (id: string, extra: Partial<Contract> = {}) => ({
  id, genealogy: teamA, schedule: [{ seq: 1, label: "Reservation fee", purpose: "reservation", amountCentavos: 1_000, dueDate: null }], ...extra,
}) as unknown as Contract;

const payment = (id: string, contractId: string, amountCentavos: number, date: string, extra: Partial<Payment> = {}) => ({
  id, contractId, amountCentavos, purpose: "reservation", status: "verified", paidDate: date, verifiedDate: date, verifiedAt: `${date}T01:00:00Z`, adjustments: [], ...extra,
}) as unknown as Payment;

const sale = (contractId: string, team: GenealogyEntry[], adjustments: Array<[string, number]>) => ({
  contractId, team, adjustments: adjustments.map(([date, amountCentavos]) => ({ date, amountCentavos })),
}) as unknown as Sale;

const igpSale = (id: string, extra: Partial<IgpSale> = {}) => ({
  id, entry: "reservation", date: "2026-02-10", status: "approved", replacesId: null, genealogy: teamB, adjustments: [], ...extra,
}) as unknown as IgpSale;

const run = (input: Partial<TeamMovementInput>) => teamMovement({ from: "2026-01-01", to: "2026-12-31", sales: [], contracts: [], payments: [], igpSales: [], igpPayments: [], ...input });

describe("teamMovement", () => {
  it("counts Closed Deal TCP by dated adjustment under the recorded team, once", () => {
    const report = run({ sales: [sale("c1", teamA, [["2026-03-31", 500_000], ["2026-04-01", -500_000]]), sale("c2", teamB, [["2026-03-01", 200_000], ["2025-12-31", 9]])] });
    expect(report.rows).toEqual([
      { month: "2026-03", svdId: "svd-a", ssmId: "ssm", smId: "sm", closedDealCentavos: 500_000, collectionsCentavos: 0, currentCentavos: 0, previousCentavos: 0, reservations: 0 },
      { month: "2026-03", svdId: "svd-b", ssmId: null, smId: null, closedDealCentavos: 200_000, collectionsCentavos: 0, currentCentavos: 0, previousCentavos: 0, reservations: 0 },
      { month: "2026-04", svdId: "svd-a", ssmId: "ssm", smId: "sm", closedDealCentavos: -500_000, collectionsCentavos: 0, currentCentavos: 0, previousCentavos: 0, reservations: 0 },
    ]);
    expect(report.teams).toContainEqual({ id: "svd-a", name: "SVD-A", designation: "SVD" });
  });

  it("nets collections of refunds and ignores money moved by a card level change", () => {
    const report = run({
      contracts: [contract("old"), contract("new", { replacesContractId: "old" })],
      payments: [
        payment("p1", "old", 5_000, "2026-01-05", { adjustments: [{ kind: "transfer_out", amountCentavos: 5_000, date: "2026-02-01" }, { kind: "refund", amountCentavos: 1_000, date: "2026-03-02" }] as Payment["adjustments"] }),
        payment("p2", "new", 5_000, "2026-02-01", { purpose: "credit_transfer" }),
      ],
    });
    expect(report.rows.map((row) => [row.month, row.collectionsCentavos])).toEqual([["2026-01", 5_000], ["2026-03", -1_000]]);
    // The original reservation stays counted once; the replacement is not a new one.
    expect(report.rows.map((row) => row.reservations)).toEqual([1, 0]);
  });

  it("counts a reservation on the date approved receipts first cover the fee, and drops it if reversed", () => {
    const contracts = [contract("part"), contract("short"), contract("reversed")];
    const report = run({
      contracts,
      payments: [
        payment("a", "part", 400, "2026-01-20"), payment("b", "part", 600, "2026-02-03"),
        payment("c", "short", 999, "2026-01-20"),
        payment("d", "reversed", 1_000, "2026-01-20", { adjustments: [{ kind: "reversal", amountCentavos: 1_000, date: "2026-01-25" }] as Payment["adjustments"] }),
      ],
    });
    expect(report.rows.filter((row) => row.reservations).map((row) => [row.month, row.reservations])).toEqual([["2026-02", 1]]);
  });

  it("counts an IGP reservation on its Series Number date, not a Contract to Sell start", () => {
    const fee = (contractId: string) => payment(`fee-${contractId}`, contractId, 1_000, "2026-02-10");
    const report = run({
      igpSales: [
        igpSale("first", { status: "replaced" }),
        igpSale("reissued", { replacesId: "first", date: "2026-05-01", genealogy: teamA }),
        igpSale("cts", { entry: "cts" }),
        igpSale("unpaid"),
      ],
      igpPayments: [fee("reissued"), fee("cts")],
    });
    // The reissue is the same reservation, kept with the team that made it.
    expect(report.rows.filter((row) => row.reservations)).toEqual([
      { month: "2026-02", svdId: "svd-b", ssmId: null, smId: null, closedDealCentavos: 0, collectionsCentavos: 1_000, currentCentavos: 1_000, previousCentavos: 0, reservations: 1 },
    ]);
    expect(report.igpCollectionsCentavos).toBe(2_000);
  });

  it("puts records without an SVD in No team and respects the date range edges", () => {
    const report = run({ from: "2026-03-15", to: "2026-03-31", sales: [sale("c1", [], [["2026-03-14", 7], ["2026-03-15", 11], ["2026-04-01", 13]])] });
    expect(report.rows).toEqual([{ month: "2026-03", svdId: null, ssmId: null, smId: null, closedDealCentavos: 11, collectionsCentavos: 0, currentCentavos: 0, previousCentavos: 0, reservations: 0 }]);
  });

  it("splits each month's collections between that month's sales and earlier ones", () => {
    const split = run({
      sales: [
        sale("same", teamA, [["2026-12-20", 100]]),
        sale("older", teamA, [["2026-10-05", 100]]),
        // Reserved in November, Closed Deal in December: December money is Current.
        sale("late", teamA, [["2026-12-10", 100]]),
      ],
      contracts: [contract("same"), contract("older"), contract("late"), contract("open"), contract("held"), contract("up", { replacesContractId: "older" })],
      payments: [
        payment("s", "same", 1, "2026-12-01"),
        payment("o1", "older", 2, "2026-10-01"), payment("o2", "older", 4, "2026-12-02"),
        payment("l1", "late", 8, "2026-11-03"), payment("l2", "late", 16, "2026-12-03"),
        // Not yet a Closed Deal: the month of the first receipt is the sale's month.
        payment("n1", "open", 32, "2026-12-04"),
        payment("h1", "held", 64, "2026-11-04"), payment("h2", "held", 128, "2026-12-05"),
        // A card level change keeps the month of the sale it replaced.
        payment("u1", "up", 256, "2026-12-06", { purpose: "installment" }),
      ],
    });
    const of = (month: string) => split.rows.find((row) => row.month === month)!;
    expect(of("2026-12")).toMatchObject({ currentCentavos: 1 + 16 + 32, previousCentavos: 4 + 128 + 256, collectionsCentavos: 437 });
    expect(of("2026-11")).toMatchObject({ currentCentavos: 72, previousCentavos: 0 });
  });

  it("dates a refund by itself and splits IGP money the same way", () => {
    const split = run({
      sales: [sale("older", teamA, [["2026-01-05", 100]])],
      contracts: [contract("older")],
      payments: [payment("p", "older", 500, "2026-01-05", { adjustments: [{ kind: "refund", amountCentavos: 200, date: "2026-03-02" }] as Payment["adjustments"] })],
      igpSales: [igpSale("igp", { adjustments: [{ date: "2026-02-10", amountCentavos: 900 }] as IgpSale["adjustments"] })],
      igpPayments: [payment("i1", "igp", 40, "2026-02-10"), payment("i2", "igp", 70, "2026-03-04")],
    });
    const march = split.rows.filter((row) => row.month === "2026-03").sort((a, b) => String(a.svdId).localeCompare(String(b.svdId)));
    expect(march.map((row) => [row.currentCentavos, row.previousCentavos, row.collectionsCentavos])).toEqual([[0, -200, -200], [0, 70, 70]]);
    for (const row of split.rows) expect(row.currentCentavos + row.previousCentavos).toBe(row.collectionsCentavos);
  });
});
