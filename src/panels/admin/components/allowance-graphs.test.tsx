import { afterEach, describe, expect, it } from "vitest";
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { LeaderPayrollHistory } from "@/data/contracts/leader-payroll";
import type { AllowanceReportRow } from "@/modules/commissions/allowance-report";
import { json, renderWithApi } from "@/test/api-harness";
import { useAllowanceGraphs } from "./allowance-graphs";

const row = (ba: number) => ({ memberId: "leader-1", memberName: "Rosa Cruz", position: "SM" as const, result: { baCentavos: ba, paCentavos: 20_000, pbCentavos: 5_000 } });
const history: LeaderPayrollHistory = { months: [
  { month: "2026-01", lifecycle: "closed", rows: [row(100_000)] },
  { month: "2026-02", lifecycle: "draft", rows: [row(200_000)] },
] };
const shown = [{ id: "leader-1", leader: "Rosa Cruz", position: "SM", result: row(200_000).result }] as unknown as AllowanceReportRow[];

function Graphs() {
  return useAllowanceGraphs({ month: "2026-02", rows: shown, position: "all", search: "", load: true }).section;
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("Leader allowance graphs", () => {
  it("reads every month in one request, marks an open month as an estimate and splits BA, PA and PB", async () => {
    const requests: string[] = [];
    renderWithApi(<Graphs />, "dev-admin", (url) => {
      if (!url.pathname.startsWith("/api/v1/commissions/payroll")) return undefined;
      requests.push(`${url.pathname}${url.search}`);
      return json(history);
    });
    const monthly = await screen.findByRole("table", { name: "Monthly allowances: data" }, { timeout: 5000 });
    expect(within(monthly).getByRole("row", { name: /Jan 2026/ })).toHaveTextContent("₱1,250.00₱1,000.00₱200.00₱50.00");
    expect(within(monthly).getByRole("row", { name: /Feb 2026 \(estimate\)/ })).toHaveTextContent("₱2,250.00");
    expect([...new Set(requests)]).toEqual(["/api/v1/commissions/payroll/history?month=2026-02"]);
    expect(within(screen.getByRole("table", { name: "Allowances by leader: data" })).getByRole("row", { name: /Rosa Cruz/ })).toHaveTextContent("₱2,000.00₱200.00₱50.00");
    expect(within(screen.getByRole("table", { name: "Share of BA, PA and PB: data" })).getByRole("row", { name: /^BA/ })).toHaveTextContent("₱2,000.00");
  });

  it("offers all four views, with each leader by month on the line and one share per leader on the pie", async () => {
    renderWithApi(<Graphs />, "dev-admin", (url) => (url.pathname.startsWith("/api/v1/commissions/payroll") ? json(history) : undefined));
    const user = userEvent.setup();
    await screen.findByRole("table", { name: "Monthly allowances: data" }, { timeout: 5000 });
    for (const title of ["Monthly allowances", "Allowances by leader", "Share of BA, PA and PB"]) {
      const views = screen.getByRole("radiogroup", { name: `${title} view` });
      expect(within(views).getAllByRole("radio").map((item) => item.textContent), title).toEqual(["Bar", "Line", "Pie", "Table"]);
    }
    const leaders = () => screen.getByRole("table", { name: "Allowances by leader: data" });
    const view = (name: string) => user.click(within(screen.getByRole("radiogroup", { name: "Allowances by leader view" })).getByRole("radio", { name }));
    await view("Line");
    expect(within(leaders()).getByRole("row", { name: /Jan 2026/ })).toHaveTextContent("₱1,250.00");
    await view("Pie");
    expect(within(leaders()).getByRole("row", { name: /Rosa Cruz/ })).toHaveTextContent("₱2,250.00");
    expect(screen.queryByRole("button", { name: /customize/i })).toBeNull();
  });
});
