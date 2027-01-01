import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { TeamMovement } from "@/modules/reports/team-movement";
import { manilaToday } from "@/shared/lib/dates";
import { json, renderWithApi } from "@/test/api-harness";
import { TeamsReportPanel } from "./teams-report";

const report: TeamMovement = {
  from: "2026-01-01", to: "2026-02-28", igpCollectionsCentavos: 500,
  teams: [
    { id: "svd-1", name: "Ana Svd", designation: "SVD" },
    { id: "svd-2", name: "Ben Svd", designation: "SVD" },
    { id: "ssm-1", name: "Cara Ssm", designation: "SSM" },
  ],
  rows: [
    { month: "2026-01", svdId: "svd-1", ssmId: "ssm-1", smId: null, closedDealCentavos: 39_000_000, collectionsCentavos: 10_000_000, currentCentavos: 7_000_000, previousCentavos: 3_000_000, reservations: 2 },
    { month: "2026-02", svdId: "svd-2", ssmId: null, smId: null, closedDealCentavos: 24_000_000, collectionsCentavos: 6_000_000, currentCentavos: 6_000_000, previousCentavos: 0, reservations: 1 },
  ],
};

const show = () => renderWithApi(<TeamsReportPanel />, "dev-admin", (url) => (url.pathname === "/api/v1/reports/teams" ? json(report) : undefined));
const table = (title: string) => screen.getByRole("table", { name: `${title}: data` });

// The sample report is from 2026, so the clock stays in 2026: these screens open on the current month or year.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-23T04:00:00Z"));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  localStorage.clear();
});

describe("Teams report", () => {
  it("shows the three figures by seller's team and opens the teams below an SVD", async () => {
    show();
    const compare = await screen.findByRole("table", { name: "Sales Performance: data" });
    expect(within(compare).getByRole("row", { name: /Ana Svd/ })).toHaveTextContent("₱390,000.00₱70,000.00₱30,000.00");
    expect(within(table("Reservations")).getByRole("row", { name: /Ben Svd/ })).toHaveTextContent("1");
    expect(within(table("Monthly movement")).getByRole("row", { name: /Feb 2026/ })).toHaveTextContent("₱240,000.00");
    expect(screen.getByText("Closed Deal TCP", { selector: "dt" }).nextElementSibling).toHaveTextContent("₱630,000.00");

    const user = userEvent.setup();
    await user.click(screen.getByRole("combobox", { name: "SVD team" }));
    await user.click(await screen.findByRole("option", { name: "Ana Svd" }));
    expect(within(table("Sales Performance")).getByRole("row", { name: /Cara Ssm/ })).toHaveTextContent("₱390,000.00");
    expect(screen.queryByRole("row", { name: /Ben Svd/ })).toBeNull();
  });

  it("offers bar, line, pie and table on every graph, with no customize panel and nothing hidden by old settings", async () => {
    localStorage.setItem("afhomes-graphs:dev-admin:teams", JSON.stringify({ hidden: ["reservations"], hiddenItems: ["svd-2"] }));
    show();
    await screen.findByRole("table", { name: "Reservations: data" });
    for (const title of ["Sales Performance", "Monthly movement", "Reservations"]) {
      const views = screen.getByRole("radiogroup", { name: `${title} view` });
      expect(within(views).getAllByRole("radio").map((item) => item.textContent), title).toEqual(["Bar", "Line", "Pie", "Table"]);
    }
    expect(screen.queryByRole("button", { name: /customize/i })).toBeNull();
    expect(within(table("Sales Performance")).getByRole("row", { name: /Ben Svd/ })).toBeInTheDocument();
  });

  it("shows each view's own numbers: months for the line, shares of one figure for the pie", async () => {
    show();
    const user = userEvent.setup();
    await screen.findByRole("table", { name: "Sales Performance: data" });
    const view = async (title: string, name: string) => user.click(within(screen.getByRole("radiogroup", { name: `${title} view` })).getByRole("radio", { name }));

    await view("Sales Performance", "Line");
    expect(within(table("Sales Performance")).getByRole("row", { name: /Jan 2026/ })).toHaveTextContent("₱390,000.00₱70,000.00₱30,000.00");
    await view("Sales Performance", "Pie");
    expect(within(table("Sales Performance")).getByRole("row", { name: /Ben Svd/ })).toHaveTextContent("₱240,000.00");
    await view("Reservations", "Line");
    expect(within(table("Reservations")).getByRole("row", { name: /Jan 2026/ })).toHaveTextContent("2");

    await user.click(screen.getByRole("combobox", { name: "Figure" }));
    await user.click(await screen.findByRole("option", { name: "Figure: Collected Previous Month/s" }));
    expect(within(table("Sales Performance")).getByRole("row", { name: /Ana Svd/ })).toHaveTextContent("₱30,000.00");

    // The choice of view is remembered for this account.
    cleanup();
    show();
    const views = await screen.findByRole("radiogroup", { name: "Sales Performance view" });
    expect(within(views).getByRole("radio", { name: "Pie" })).toBeChecked();
  });

  it("shows every SVD, SSM or SM team side by side, adding up to the same total", async () => {
    show();
    const user = userEvent.setup();
    await screen.findByRole("table", { name: "Sales Performance: data" });
    for (const [option, rows] of [["By SSM", ["Cara Ssm", "No SSM"]], ["By SM", ["No SM"]]] as const) {
      await user.click(screen.getByRole("combobox", { name: "Show by" }));
      await user.click(await screen.findByRole("option", { name: option }));
      const body = within(table("Sales Performance")).getAllByRole("row").slice(1);
      expect(body.map((row) => row.querySelector("th")?.textContent)).toEqual(rows);
      expect(screen.getByText("Closed Deal TCP", { selector: "dt" }).nextElementSibling).toHaveTextContent("₱630,000.00");
    }
  });

  it("jumps to the current month or year", async () => {
    show();
    const user = userEvent.setup();
    await screen.findByRole("table", { name: "Sales Performance: data" });
    await user.click(screen.getByRole("button", { name: "This month" }));
    expect((screen.getByLabelText("From") as HTMLInputElement).value).toBe(`${manilaToday().slice(0, 7)}-01`);
    await user.click(screen.getByRole("button", { name: "This year" }));
    expect((screen.getByLabelText("From") as HTMLInputElement).value).toBe(`${manilaToday().slice(0, 4)}-01-01`);
  });
});
