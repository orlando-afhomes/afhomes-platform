import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithApi } from "@/test/api-harness";
import { TaskDashboard } from "./task-dashboard";

const access = vi.hoisted(() => ({ ready: true, error: null as unknown, modules: new Set<string>(), operations: new Set<string>() }));
vi.mock("@/data/access-snapshot", () => ({ useAccessSnapshot: () => ({ ...access, can: (moduleId: string, action: string) => access.ready && action === "view" && access.modules.has(moduleId) }) }));

const give = (modules: string[], operations: string[], ready = true) => Object.assign(access, { modules: new Set(modules), operations: new Set(operations), ready });
const names = () => screen.queryAllByRole("link").map((link) => link.textContent);

afterEach(cleanup);

describe("the first page of a custom role", () => {
  it("links a cashier to the work", () => {
    give(["dashboard", "membership"], ["vip.counter.collect", "sales.viewAll"]);
    renderWithApi(<TaskDashboard />);
    expect(screen.getByRole("heading", { name: "Your Tasks" })).toBeInTheDocument();
    expect(names()).toEqual(["Ticket Window", "Collect Payment", "Activity"]);
    expect(screen.getByRole("link", { name: "Ticket Window" })).toHaveAttribute("href", "/admin/membership?tab=entrance");
  });

  it("shows the pages of a role without VIP work", () => {
    give(["dashboard", "customers"], []);
    renderWithApi(<TaskDashboard />);
    expect(screen.getByRole("heading", { name: "Your Pages" })).toBeInTheDocument();
    expect(names()).toContain("Customers");
  });

  it("says so when there is nothing, and only after the access is known", () => {
    give([], [], false);
    const { unmount } = renderWithApi(<TaskDashboard />);
    expect(screen.queryByText("No Dashboard Metrics")).not.toBeInTheDocument();
    unmount();
    give([], []);
    renderWithApi(<TaskDashboard />);
    expect(screen.getByText("No Dashboard Metrics")).toBeInTheDocument();
  });
});
