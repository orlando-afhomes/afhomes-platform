import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import type { LeaderPayrollView } from "@/data/contracts/leader-payroll";
import { json, renderWithApi } from "@/test/api-harness";
import { LeaderAllowancesReportPanel } from "./allowances-report";

const path = "/api/v1/commissions/payroll";
type Row = LeaderPayrollView["rows"][number];
const leader: Row = {
  memberId: "leader-1", memberName: "Rosa Cruz", position: "SM",
  status: "Released", override: null, netCentavos: 123300, confirmedCentavos: 0, balanceCentavos: 123300,
  deductionsCentavos: 100, adjustmentsCentavos: -50, carriedEarlyBaCentavos: 0, corrections: [], excessEarlyBaCentavos: 0, issues: [], advances: [], sources: [],
  result: { baCentavos: 100000, paCentavos: 20000, pbCentavos: 3450 },
  appliedTargets: { baTarget: 100_000, paTarget: 200_000, pbTarget: 300_000 }, rateEffectiveDate: "2027-01-01",
  qualifying: { days: 10, teamTcpCentavos: 0, collectionsCentavos: 4000, assumedCreditCentavos: 500 },
  extended: { days: 18, teamTcpCentavos: 0, collectionsCentavos: 7000, assumedCreditCentavos: 800 },
  payments: [],
};
const paid: Row = {
  ...leader, memberId: "leader-2", memberName: "Mateo Reyes", position: "SSM",
  netCentavos: 50000, confirmedCentavos: 50000, balanceCentavos: 0,
  deductionsCentavos: 0, adjustmentsCentavos: 0,
  result: { baCentavos: 50000, paCentavos: 0, pbCentavos: 0 },
  status: "Paid", appliedTargets: null, rateEffectiveDate: null,
};
const secondSm: Row = { ...leader, memberId: "leader-3", memberName: "Mia Santos", rateEffectiveDate: "2027-01-10" };

function register(month: string, rows: Row[] = [leader, paid]): LeaderPayrollView {
  return {
    month, rows, issues: [], positionRates: [
      { position: "SM", ba: 1_500_000, pa: 1_500_000, pbRateBp: 100, baTarget: 100_000, paTarget: 200_000, pbTarget: 300_000, effectiveDate: null },
    ], lifecycle: "released", liveEnabled: false,
    canPrepare: false, canApprove: false, canWithhold: false, canRecordPayment: false,
    canConfirmPayment: false, canRequestEarly: false, canApproveEarly: false, canCorrect: false, canViewProof: false,
  };
}

afterEach(cleanup);

describe("Leader allowances report", () => {
  it("shows each leader's amounts, targets and totals on a card, with search", async () => {
    renderWithApi(<LeaderAllowancesReportPanel />, "dev-admin", (url) => {
      if (url.pathname === path) return json(register(url.searchParams.get("month")!, [leader, paid, secondSm]));
    });

    const rosa = await screen.findByRole("region", { name: "Rosa Cruz" });
    expect(rosa).toHaveTextContent("Effective Jan 1, 2027");
    expect(rosa).toHaveTextContent("0 of 3 met");
    const [, ba, pa] = within(rosa).getAllByRole("row");
    expect(rosa).toHaveTextContent("₱1,234.50");
    expect(ba).toHaveTextContent("₱1,000");
    // Two paid periods: Basic has no test in the Qualifying Period.
    expect(ba).toHaveTextContent("Qualifying No test");
    expect(pa).toHaveTextContent(/Qualifying \d+%Extended \d+%/);
    expect(pa).toHaveTextContent("Not met");
    expect(screen.getByRole("region", { name: "Mateo Reyes" })).toHaveTextContent("Not recorded");
    const total = () => screen.getByRole("group", { name: /^Total before/ });
    expect(total()).toHaveTextContent("₱2,969");
    expect(total()).toHaveTextContent("3 of 3 leaders earned");
    expect(screen.getByText("3 of 3")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /prepare payroll|approve payroll|withhold|record payment|correct payroll/i })).toBeNull();

    const month = (screen.getByLabelText("Payroll Month") as HTMLInputElement).value;
    fireEvent.click(screen.getByRole("button", { name: /export allowances/i }));
    for (const format of ["CSV", "XLSX"]) {
      expect(await screen.findByRole("menuitem", { name: format })).toHaveAttribute("href", `${path}/export?month=${month}&format=${format.toLowerCase()}&scope=allowances`);
    }

    fireEvent.change(screen.getByRole("searchbox", { name: "Search leaders" }), { target: { value: "mia" } });
    expect(total()).toHaveTextContent("₱1,234.50");
    expect(screen.queryByText("Rosa Cruz")).not.toBeInTheDocument();
  });

  it("shows only rates, targets and effective date by position", async () => {
    renderWithApi(<LeaderAllowancesReportPanel />, "dev-admin", (url) => {
      if (url.pathname === path) return json(register(url.searchParams.get("month")!));
    });
    fireEvent.click(await screen.findByRole("button", { name: "By Position" }));

    const table = await screen.findByRole("table", { name: "By Position" });
    expect(within(table).getAllByRole("columnheader").map((item) => item.textContent))
      .toEqual(["Position", "Basic Allowance (BA)", "Performance Allowance (PA)", "Performance Bonus (PB)", "Effective Date"]);
    const sm = within(table).getByRole("row", { name: /^Sales Manager/ });
    expect(sm).toHaveTextContent("1%Target ₱3,000.00Not recorded");
    expect(screen.queryByRole("searchbox", { name: "Search leaders" })).not.toBeInTheDocument();
    expect(within(table).queryByText("Total")).not.toBeInTheDocument();
  });

  it("shows a reached condition as 100%, not more", async () => {
    const over: Row = { ...leader, qualifying: { days: 0, teamTcpCentavos: 0, collectionsCentavos: 0, assumedCreditCentavos: 0 },
      extended: { days: 28, teamTcpCentavos: 9_000_000, collectionsCentavos: 9_000_000, assumedCreditCentavos: 0 } };
    renderWithApi(<LeaderAllowancesReportPanel />, "dev-admin", (url) => {
      if (url.pathname === path) return json(register(url.searchParams.get("month")!, [over]));
    });

    const card = await screen.findByRole("region", { name: "Rosa Cruz" });
    expect(within(card).getAllByText("100%")).toHaveLength(6);
  });

  it("names a withheld or untested Basic Allowance instead of counting it as unmet", async () => {
    const zero = { days: 0, teamTcpCentavos: 0, collectionsCentavos: 0, assumedCreditCentavos: 0 };
    const untested: Row = { ...leader, qualifying: { ...zero, days: 28 }, extended: zero, result: { baCentavos: 1_500_000, paCentavos: 0, pbCentavos: 0 } };
    const withheld: Row = { ...leader, memberId: "leader-9", memberName: "Ana Diaz", withholdingReason: "Under review", qualifying: zero,
      extended: { days: 28, teamTcpCentavos: 9_000_000, collectionsCentavos: 9_000_000, assumedCreditCentavos: 0 }, result: { baCentavos: 0, paCentavos: 20000, pbCentavos: 3450 } };
    renderWithApi(<LeaderAllowancesReportPanel />, "dev-admin", (url) => {
      if (url.pathname === path) return json(register(url.searchParams.get("month")!, [untested, withheld]));
    });

    const rosa = await screen.findByRole("region", { name: "Rosa Cruz" });
    expect(within(rosa).getAllByRole("row")[1]).toHaveTextContent("No test");
    expect(rosa).toHaveTextContent("0 of 2 met");
    const ana = screen.getByRole("region", { name: "Ana Diaz" });
    expect(within(ana).getAllByRole("row")[1]).toHaveTextContent("Withheld");
    expect(ana).toHaveTextContent("2 of 2 met");
  });

  it("shows five leaders per page while the total covers all of them", async () => {
    const many = Array.from({ length: 7 }, (_, index): Row => ({ ...leader, memberId: `m-${index}`, memberName: `Leader ${index + 1}` }));
    renderWithApi(<LeaderAllowancesReportPanel />, "dev-admin", (url) => {
      if (url.pathname === path) return json(register(url.searchParams.get("month")!, many));
    });

    await screen.findByRole("region", { name: "Leader 1" });
    expect(screen.queryByRole("region", { name: "Leader 6" })).not.toBeInTheDocument();
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(scroll).toHaveBeenCalledWith({ block: "start" });
    expect(screen.getByRole("region", { name: "Leader 6" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Leader 1" })).not.toBeInTheDocument();
    expect(screen.getByRole("group", { name: /^Total before/ })).toHaveTextContent("7 of 7 leaders earned");
    fireEvent.change(screen.getByRole("searchbox", { name: "Search leaders" }), { target: { value: "Leader 2" } });
    expect(await screen.findByRole("region", { name: "Leader 2" })).toBeInTheDocument();
  });

  it("clears the table when switching to an empty saved month", async () => {
    renderWithApi(<LeaderAllowancesReportPanel />, "dev-admin", (url) => {
      if (url.pathname !== path) return;
      const month = url.searchParams.get("month")!;
      return json(month === "2020-02" ? { ...register(month, []), lifecycle: "closed" } : { ...register(month, [leader]), lifecycle: "draft" });
    });

    await screen.findByText("Rosa Cruz");
    fireEvent.change(screen.getByLabelText("Payroll Month"), { target: { value: "2020-02" } });
    expect(await screen.findByText("No leader allowances match.")).toBeInTheDocument();
    expect(screen.queryByText("Rosa Cruz")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /export allowances/i }));
    expect(await screen.findByRole("menuitem", { name: "CSV" })).toHaveAttribute("href", `${path}/export?month=2020-02&format=csv&scope=allowances`);
  });
});
