import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { CommissionMovement } from "@/modules/reports/commission-movement";
import { json, renderWithApi } from "@/test/api-harness";
import { useCommissionGraphs } from "./commission-graphs";

const movement: CommissionMovement = {
  from: "2026-01-01", to: "2026-02-28",
  teams: [{ id: "svd-1", name: "Ana Svd" }],
  people: [{ id: "m-1", name: "Ben Sm" }, { id: "m-2", name: "Cara Ost" }],
  rows: [
    { month: "2026-01", svdId: "svd-1", recipientId: "m-1", role: "DSC", position: "SM", approvedCentavos: 1_000_000, paidCentavos: 0 },
    { month: "2026-02", svdId: null, recipientId: "m-2", role: "DRI", position: "OST", approvedCentavos: 500_000, paidCentavos: 250_000 },
  ],
};

const CommissionGraphs = () => useCommissionGraphs(true).section;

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

describe("Commission graphs", () => {
  it("keeps Approved and Paid apart by month and team, and splits Approved into shares", async () => {
    renderWithApi(<CommissionGraphs />, "dev-admin", (url) => (url.pathname === "/api/v1/reports/commissions" ? json(movement) : undefined));
    const monthly = await screen.findByRole("table", { name: "Monthly Commissions: data" });
    expect(within(monthly).getByRole("row", { name: /Feb 2026/ })).toHaveTextContent("₱5,000.00₱2,500.00");
    const compare = screen.getByRole("table", { name: "Approved vs Paid: data" });
    expect(within(compare).getByRole("row", { name: /Ana Svd/ })).toHaveTextContent("₱10,000.00₱0.00");
    expect(within(compare).getByRole("row", { name: /No team/ })).toHaveTextContent("₱5,000.00₱2,500.00");
    expect(within(screen.getByRole("table", { name: "Commission Shares: data" })).getByRole("row", { name: /Ana Svd/ })).toHaveTextContent("₱10,000.00");
  });

  it("ranks the top 10 people by Approved alone", async () => {
    // Person 0 has the least approved but the most when Paid is wrongly added.
    const people = Array.from({ length: 11 }, (_, index) => ({ id: `p-${index}`, name: `Person ${index}` }));
    const rows = people.map(({ id }, index) => ({ month: "2026-01", svdId: null, recipientId: id, role: "DSC" as const, position: "SM", approvedCentavos: index === 0 ? 90 : 100 + index, paidCentavos: index === 0 ? 90 : 0 }));
    renderWithApi(<CommissionGraphs />, "dev-admin", (url) => (url.pathname === "/api/v1/reports/commissions" ? json({ ...movement, teams: [], people, rows }) : undefined));
    const user = userEvent.setup();
    await screen.findByRole("table", { name: "Approved vs Paid: data" });
    await user.click(screen.getByRole("combobox", { name: "Compare by" }));
    await user.click(await screen.findByRole("option", { name: "Compare top 10 people" }));
    const compare = screen.getByRole("table", { name: "Approved vs Paid: data" });
    expect(within(compare).getAllByRole("row")).toHaveLength(11);
    expect(within(compare).queryByRole("row", { name: /Person 0/ })).toBeNull();
    expect(screen.getByText(/Top 10 by Approved/)).toBeInTheDocument();
  });

  it("offers all four views and never adds Paid into a pie", async () => {
    renderWithApi(<CommissionGraphs />, "dev-admin", (url) => (url.pathname === "/api/v1/reports/commissions" ? json(movement) : undefined));
    const user = userEvent.setup();
    await screen.findByRole("table", { name: "Monthly Commissions: data" });
    for (const title of ["Monthly Commissions", "Approved vs Paid", "Commission Shares"]) {
      const views = screen.getByRole("radiogroup", { name: `${title} view` });
      expect(within(views).getAllByRole("radio").map((item) => item.textContent), title).toEqual(["Bar", "Line", "Pie", "Table"]);
      await user.click(within(views).getByRole("radio", { name: "Pie" }));
    }
    const monthly = screen.getByRole("table", { name: "Monthly Commissions: data" });
    expect(within(monthly).getByRole("row", { name: /Feb 2026/ })).toHaveTextContent(/₱5,000\.00$/);
    expect(within(monthly).queryByRole("columnheader", { name: "Paid" })).toBeNull();
    await user.click(within(screen.getByRole("radiogroup", { name: "Approved vs Paid view" })).getByRole("radio", { name: "Line" }));
    const lines = screen.getByRole("table", { name: "Approved vs Paid: data" });
    expect(within(lines).getByRole("columnheader", { name: "Ana Svd" })).toBeInTheDocument();
    expect(within(lines).getByRole("row", { name: /Jan 2026/ })).toHaveTextContent("₱10,000.00₱0.00");
  });

  it("says when property commissions are in the figures", async () => {
    renderWithApi(<CommissionGraphs />, "dev-admin", (url) => (url.pathname === "/api/v1/reports/commissions" ? json({ ...movement, property: true }) : undefined));
    expect(await screen.findByRole("heading", { name: "Graphs (VIP and property commissions)" })).toBeInTheDocument();
  });
});
