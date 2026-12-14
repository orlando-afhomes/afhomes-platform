import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { json, renderWithApi } from "@/test/api-harness";
import { IgpProjectsTab } from "./igp-projects";

vi.mock("next/navigation", () => ({ usePathname: () => "/admin/sales", useRouter: () => ({ push: vi.fn() }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("opens Edit Project directly from the row menu without offering permanent delete to an administrator", async () => {
  renderWithApi(<IgpProjectsTab adding={false} onAddingClose={() => {}} />, "dev-admin", (url) => {
    if (url.pathname === "/api/v1/igp-catalog") return json({ projects: [{ id: "project-1", name: "Test Project", location: null, status: "active", unitCount: 0, inUse: false }], units: [] });
  });
  fireEvent.click(await screen.findByRole("button", { name: "Actions for Test Project" }));
  const menu = await screen.findByRole("menu");
  expect(within(menu).getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Add Unit", "Edit Project", "Deactivate Project"]);
  fireEvent.click(within(menu).getByRole("menuitem", { name: "Edit Project" }));
  expect(await screen.findByRole("dialog", { name: "Edit Project" })).toBeInTheDocument();
  expect(screen.queryByRole("dialog", { name: "Test Project" })).not.toBeInTheDocument();
});
