import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { TeamMovement } from "@/modules/reports/team-movement";
import { manilaToday } from "@/shared/lib/dates";
import { json, renderWithApi } from "@/test/api-harness";
import { TeamPerformance } from "./team-performance";

const report: TeamMovement = {
  from: "2026-12-01", to: "2026-12-31", igpCollectionsCentavos: 0,
  teams: [{ id: "svd-1", name: "Cyril Sample", designation: "SVD" }],
  rows: [{ month: "2026-11", svdId: "svd-1", ssmId: null, smId: null, closedDealCentavos: 1_000_000, collectionsCentavos: 200_000, currentCentavos: 200_000, previousCentavos: 0, reservations: 1 }, { month: "2026-12", svdId: "svd-1", ssmId: null, smId: null, closedDealCentavos: 51_600_000, collectionsCentavos: 60_547_300, currentCentavos: 16_160_000, previousCentavos: 44_387_300, reservations: 2 }],
};

const show = (identity: string, asked: string[] = []) => renderWithApi(<TeamPerformance />, identity, (url) => {
  if (url.pathname !== "/api/v1/reports/teams") return undefined;
  asked.push(url.search);
  return json(report);
});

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

describe("Dashboard Sales Performance", () => {
  it("opens on the current month for management, with the three figures and a link to the full report", async () => {
    for (const identity of ["dev-admin", "dev-finance"]) {
      const asked: string[] = [];
      show(identity, asked);
      const table = await screen.findByRole("table", { name: "Team Sales Performance: data" });
      expect(within(table).getByRole("row", { name: /Cyril Sample/ })).toHaveTextContent("₱516,000.00₱161,600.00₱443,873.00");
      expect(asked[0]).toContain(`from=${manilaToday().slice(0, 4)}-01-01`);
      expect(screen.getByRole("link", { name: "Teams Report" })).toHaveAttribute("href", "/admin/reports?tab=teams");
      expect(screen.getByRole("button", { name: /PDF\/Print/ })).toBeInTheDocument();
      cleanup();
    }
  });

  it("reads the month the viewer picks", async () => {
    const asked: string[] = [];
    show("dev-admin", asked);
    await screen.findByRole("table", { name: "Team Sales Performance: data" });
    fireEvent.change(screen.getByLabelText("Month"), { target: { value: "2026-02" } });
    await screen.findByText(/Feb 2026/);
    expect(asked.at(-1)).toBe("?from=2026-01-01&to=2026-02-28");
  });

  it("draws the month for bar and pie, and January to that month for the line, from one request", async () => {
    const asked: string[] = [];
    show("dev-admin", asked);
    const user = userEvent.setup();
    fireEvent.change(await screen.findByLabelText("Month"), { target: { value: "2026-12" } });
    const data = () => screen.getByRole("table", { name: "Team Sales Performance: data" });
    await screen.findByRole("table", { name: "Team Sales Performance: data" });
    const before = asked.length;
    expect(screen.queryByRole("combobox", { name: "Figure" })).toBeNull();
    await user.click(screen.getByRole("radio", { name: "Line" }));
    expect(within(data()).getByRole("row", { name: /Nov 2026/ })).toHaveTextContent("₱10,000.00₱2,000.00₱0.00");
    expect(within(data()).getByRole("row", { name: /Jan 2026/ })).toHaveTextContent("₱0.00");
    await user.click(screen.getByRole("radio", { name: "Pie" }));
    expect(screen.getByRole("combobox", { name: "Figure" })).toBeInTheDocument();
    expect(within(data()).getByRole("row", { name: /Cyril Sample/ })).toHaveTextContent("₱516,000.00");
    expect(asked).toHaveLength(before);
  });

  it("shows nothing and asks nothing for sellers and the clerk", async () => {
    for (const identity of ["dev-svd-a", "dev-clerk"]) {
      const asked: string[] = [];
      const { container } = show(identity, asked);
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(container).toBeEmptyDOMElement();
      expect(asked).toEqual([]);
      cleanup();
    }
  });
});
