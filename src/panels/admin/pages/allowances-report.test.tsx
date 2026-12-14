import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import type { LeaderPayrollView } from "@/data/contracts/leader-payroll";
import { json, renderWithApi } from "@/test/api-harness";
import { LeaderAllowancesReportPanel } from "./allowances-report";

const path = "/api/v1/commissions/payroll";
type Row = LeaderPayrollView["rows"][number];
const leader: Row = {
  memberId: "leader-1", memberName: "Rosa Cruz", position: "SM",
  status: "Released", netCentavos: 123300, confirmedCentavos: 0, balanceCentavos: 123300,
  deductionsCentavos: 100, adjustmentsCentavos: -50, carriedEarlyBaCentavos: 0, corrections: [], excessEarlyBaCentavos: 0, issues: [], advances: [], sources: [],
  result: { baCentavos: 100000, paCentavos: 20000, pbCentavos: 3450 },
  qualifying: { days: 10, teamTcpCentavos: 0, collectionsCentavos: 0, assumedCreditCentavos: 0 },
  extended: { days: 0, teamTcpCentavos: 0, collectionsCentavos: 0, assumedCreditCentavos: 0 },
  payments: [],
};
const paid: Row = {
  ...leader, memberId: "leader-2", memberName: "Mateo Reyes", position: "SSM",
  netCentavos: 50000, confirmedCentavos: 50000, balanceCentavos: 0,
  deductionsCentavos: 0, adjustmentsCentavos: 0,
  result: { baCentavos: 50000, paCentavos: 0, pbCentavos: 0 },
  status: "Paid",
};

function register(month: string, rows: Row[] = [leader, paid]): LeaderPayrollView {
  return {
    month, rows, issues: [], lifecycle: "released", liveEnabled: false,
    canPrepare: false, canApprove: false, canWithhold: false, canRecordPayment: false,
    canConfirmPayment: false, canRequestEarly: false, canApproveEarly: false, canCorrect: false, canViewProof: false,
  };
}

afterEach(cleanup);

describe("Leader allowances report", () => {
  it("shows the read-only register with totals and the existing exports", async () => {
    renderWithApi(<LeaderAllowancesReportPanel />, "dev-admin", (url) => {
      if (url.pathname === path) return json(register(url.searchParams.get("month")!));
    });

    expect(await screen.findByText("Rosa Cruz")).toBeInTheDocument();
    const table = screen.getByRole("table", { name: "Leader allowances register" });
    expect(within(table).getByText("Mateo Reyes")).toBeInTheDocument();
    const total = within(table).getByRole("row", { name: /Total/ });
    expect(within(total).getByText("₱1,500.00")).toBeInTheDocument();
    expect(within(total).getByText("₱1,733.00")).toBeInTheDocument();
    expect(screen.getByText("View and export only. Prepare, approve and payment actions stay in Commissions → Leader Allowances.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /prepare payroll|approve payroll|withhold|record payment|correct payroll/i })).toBeNull();

    const month = (screen.getByLabelText("Payroll month") as HTMLInputElement).value;
    expect(screen.getByRole("link", { name: "CSV" })).toHaveAttribute("href", `${path}/export?month=${month}&format=csv`);
    expect(screen.getByRole("link", { name: "XLSX" })).toHaveAttribute("href", `${path}/export?month=${month}&format=xlsx`);
    expect(screen.getByRole("link", { name: "PDF" })).toHaveAttribute("href", `${path}/export?month=${month}&format=pdf`);
    expect(screen.getByRole("link", { name: "Print" })).toHaveAttribute("href", `${path}/export?month=${month}&format=print`);
  });

  it("switches months without carrying the previous register or its export", async () => {
    renderWithApi(<LeaderAllowancesReportPanel />, "dev-admin", (url) => {
      if (url.pathname === path) return json(register(url.searchParams.get("month")!, url.searchParams.get("month") === "2020-02" ? [] : [leader]));
    });

    await screen.findByText("Rosa Cruz");
    fireEvent.change(screen.getByLabelText("Payroll month"), { target: { value: "2020-02" } });
    expect(await screen.findByText("No leader allowances for this month.")).toBeInTheDocument();
    expect(screen.queryByText("Rosa Cruz")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "CSV" })).toHaveAttribute("href", `${path}/export?month=2020-02&format=csv`);
  });
});
