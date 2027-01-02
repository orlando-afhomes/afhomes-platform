import { cleanup, configure, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { json, renderWithApi, type ApiHandler } from "@/test/api-harness";
import { DepartmentsPage } from "./departments-page";
import { RolesPage } from "./roles-page";
import { StaffPage } from "./staff-page";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
// These screens query large tables; jsdom needs more than the 1s default.
configure({ asyncUtilTimeout: 10_000 });

const department = { id: "dept-1", name: "Operations", code: "OPS", status: "active" };
const role = { id: "role-1", name: "Coordinator", departmentId: department.id, moduleIds: [], status: "active" };
const employee = { id: "staff-1", displayName: "Example Employee", email: "employee@example.test", accountId: "linked", status: "active" };
const linked = { id: "linked", displayName: employee.displayName, email: employee.email, roleIds: [], status: "pending" };
const standalone = { ...linked, id: "standalone", displayName: "Example Account" };
const policy = { canEdit: true, canDelete: true, canManageRoles: true, canResetPassword: true, allowedStatuses: ["active"], assignableRoles: [], revocableRoles: [] };
let permanentDelete = true;
let settingsRequested = false;
const api: ApiHandler = (url) => {
  if (url.pathname === "/api/v1/data-cleanup/settings") { settingsRequested = true; return json({ testingMode: permanentDelete, updatedAt: null }); }
  switch (url.pathname) {
    case "/api/v1/departments": return json({ items: [department] });
    case "/api/v1/roles": return json({ items: [role] });
    case "/api/v1/role-access": return json({ roles: [] });
    case "/api/v1/custom-roles": return json({ roles: [{ id: "custom-1", name: "Coordinator", grants: [], status: "active", version: 1, assignedCount: 0, editable: true }], requests: [] });
    case "/api/v1/roles/options": return json({ items: [{ ...role, manageable: true }] });
    case "/api/v1/staff": return json({ items: [employee] });
    case "/api/v1/staff/policies": return json({ policies: { [employee.id]: { canDelete: true, linkedAccount: { id: linked.id, email: linked.email, status: linked.status, allowedStatuses: ["active"] } } } });
    case "/api/v1/accounts": return json({ items: [linked, standalone] });
    case "/api/v1/accounts/policies": return json({ policies: { accounts: { [linked.id]: { ...policy, linkedToStaff: true }, [standalone.id]: { ...policy, linkedToStaff: false } } } });
  }
};

const labels = (items: HTMLElement[]) => items.map((item) => item.textContent?.trim());

async function expectMatchingActions(name: string, title: string, expected: string[], hasClose = true) {
  const user = userEvent.setup();
  const trigger = await screen.findByRole("button", { name: `Actions for ${name}` });
  await user.click(trigger);
  const rowActions = labels(await screen.findAllByRole("menuitem"));
  await user.keyboard("{Escape}");
  await waitFor(() => expect(trigger).toHaveAttribute("aria-expanded", "false"));
  const row = (await screen.findByRole("button", { name: `Actions for ${name}` })).closest("tr")!;
  await user.click(within(row).getByText(name));
  const dialog = await screen.findByRole("dialog", { name: title });
  const footer = within(dialog.querySelector<HTMLElement>('[data-slot="dialog-footer"]')!);
  if (hasClose) expect(footer.getByRole("button", { name: "Close" })).toBeVisible();
  const detailActions = labels(footer.queryAllByRole("button").filter((button) => !["Close", "More actions"].includes(button.getAttribute("aria-label") ?? button.textContent?.trim() ?? "")));
  const more = footer.queryByRole("button", { name: "More actions" });
  if (more) {
    await user.click(more);
    detailActions.push(...labels(await screen.findAllByRole("menuitem")));
  }
  expect(detailActions).toEqual(expected);
  // The row menu groups and explains its actions; the set is the same.
  expect(rowActions.map((label) => label.replace("Erases linked records too", "")).sort()).toEqual([...detailActions].sort());
}

describe("Organization record actions", { timeout: 60_000 }, () => {
  beforeEach(() => { permanentDelete = true; settingsRequested = false; });

  it("matches department row and footer actions", async () => {
    renderWithApi(<DepartmentsPage embedded />, "dev-super-admin", api);
    await expectMatchingActions(department.name, department.name, ["Edit Department", "Delete Forever"]);
  });

  it("matches custom role row and footer actions", async () => {
    renderWithApi(<RolesPage embedded />, "dev-super-admin", api);
    await expectMatchingActions(role.name, role.name, ["Edit Role", "Deactivate Role"]);
  });

  it.each([
    ["Super Administrator", "View access", false],
    ["Finance", "Edit access", true],
  ] as const)("opens %s access from the system role's row menu", async (label, action, editable) => {
    renderWithApi(<RolesPage embedded />, "dev-super-admin", (url) => url.pathname === "/api/v1/role-access"
      ? json({ roles: [
        { role: "super_admin", label: "Super Administrator", locked: true, editable: false, saved: false, version: 0, grants: [], defaults: [] },
        { role: "finance", label: "Finance", locked: false, editable: true, saved: false, version: 0, grants: [], defaults: [] },
      ], requests: [] })
      : api(url));
    const table = within(await screen.findByRole("table", { name: "Roles" }));
    expect(table.getByRole("row", { name: /Coordinator.*Custom role/ })).toBeVisible();
    const system = within(table.getByRole("row", { name: new RegExp(`${label}.*System role`) }));
    expect(screen.queryByRole("region", { name: "Built-in roles" })).not.toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(system.getByRole("button", { name: `Actions for ${label}` }));
    expect(system.queryByRole("button", { name: new RegExp(action, "i"), hidden: true })).not.toBeInTheDocument();
    await user.click(await screen.findByRole("menuitem", { name: action }));
    const dialog = await screen.findByRole("dialog", { name: `${label} access` });
    if (editable) expect(within(dialog).getByRole("button", { name: "Save" })).toBeVisible();
    else expect(within(dialog).queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
  });

  it("matches employee row and profile footer actions across the overflow", async () => {
    renderWithApi(<StaffPage embedded />, "dev-super-admin", api);
    await expectMatchingActions(employee.displayName, "Employee Profile", ["Role Assignments", "Change Status", "Edit", "Activate", "Reset Password", "Delete Forever"], false);
  });

  it("keeps the Staff-only status shortcut in both action lists without granting permanent delete", async () => {
    renderWithApi(<StaffPage embedded />, "dev-hr", api);
    await expectMatchingActions(employee.displayName, "Employee Profile", ["Edit", "Activate Account"], false);
  });

  it("says that the account status was saved", async () => {
    const user = userEvent.setup();
    const success = vi.spyOn(toast, "success");
    const sent: unknown[] = [];
    renderWithApi(<StaffPage embedded />, "dev-super-admin", (url, init) => {
      if (init?.method && init.method !== "GET" && url.pathname.startsWith("/api/v1/accounts/")) { sent.push(JSON.parse(String(init.body))); return json({ account: { ...standalone, status: "active" } }); }
      return api(url, init);
    });
    await user.click(await screen.findByRole("button", { name: `Actions for ${standalone.displayName}` }));
    await user.click(await screen.findByRole("menuitem", { name: /Change Status/ }));
    const dialog = within(await screen.findByRole("dialog", { name: "Account Status" }));
    await user.click(dialog.getByRole("radio", { name: /Active/ }));
    await user.click(dialog.getByRole("button", { name: /Save|Update/ }));
    await waitFor(() => expect(success).toHaveBeenCalledWith("Account status updated."));
    expect(sent).toHaveLength(1);
    expect(screen.queryByRole("dialog", { name: "Account Status" })).toBeNull();
    cleanup();
  });

  it("matches account-only row and footer actions across the overflow", async () => {
    renderWithApi(<StaffPage embedded />, "dev-super-admin", api);
    await expectMatchingActions(standalone.displayName, standalone.displayName, ["Edit Account", "Activate", "Role Assignments", "Change Status", "Reset Password", "Delete Forever"]);
  });

  it.each([
    ["department", () => <DepartmentsPage embedded />, department.name, department.name, ["Edit Department"]],
    ["custom role", () => <RolesPage embedded />, role.name, role.name, ["Edit Role", "Deactivate Role"]],
    ["employee", () => <StaffPage embedded />, employee.displayName, "Employee Profile", ["Role Assignments", "Change Status", "Edit", "Activate", "Reset Password"]],
    ["account", () => <StaffPage embedded />, standalone.displayName, standalone.displayName, ["Edit Account", "Activate", "Role Assignments", "Change Status", "Reset Password"]],
  ] as const)("omits permanent delete for a %s while the switch is off", async (kind, page, name, title, expected) => {
    permanentDelete = false;
    renderWithApi(page(), "dev-super-admin", api);
    if (kind !== "custom role") await waitFor(() => expect(settingsRequested).toBe(true));
    await expectMatchingActions(name, title, [...expected], title !== "Employee Profile");
    expect(screen.queryByRole("menuitem", { name: "Delete Forever" })).toBeNull();
  });
});
