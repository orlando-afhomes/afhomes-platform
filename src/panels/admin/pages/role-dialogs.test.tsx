import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { BuiltInRoleAccess } from "@/data/contracts/role-access";
import { renderWithApi } from "@/test/api-harness";
import { BuiltInRoleAccessDialog, RoleDialogs } from "./role-dialogs";

const role: BuiltInRoleAccess = {
  role: "hr",
  label: "HR",
  locked: false,
  editable: true,
  saved: false,
  version: 0,
  grants: ["crud:dashboard:view", "crud:staff:view"],
  defaults: ["crud:dashboard:view", "crud:staff:view"],
};

afterEach(cleanup);

async function changeOneBox() {
  const user = userEvent.setup();
  const checkbox = await screen.findByRole("checkbox", { name: "Staff & Access: Create" });
  await waitFor(() => expect(checkbox).not.toBeDisabled());
  await user.click(checkbox);
  await waitFor(() => expect(screen.getByRole("button", { name: "Save" })).not.toBeDisabled());
  return user;
}

describe("designating VIP document printing", () => {
  it("lets a delegated editor tick Print VIP Documents only when their own access holds it", async () => {
    const { unmount } = renderWithApi(<RoleDialogs open editRole={null} viewRole={null} viewActions={[]} onCloseForm={() => undefined} onCloseView={() => undefined} />, "dev-super-admin");
    const box = await screen.findByRole("checkbox", { name: /Print VIP Documents/ });
    const locked = (element: HTMLElement) => element.getAttribute("aria-disabled") === "true" || element.hasAttribute("data-disabled");
    await waitFor(() => expect(locked(screen.getByRole("checkbox", { name: /Payout Early/ }))).toBe(false));
    expect(locked(box)).toBe(false);
    unmount();
    renderWithApi(<RoleDialogs open editRole={null} viewRole={null} viewActions={[]} onCloseForm={() => undefined} onCloseView={() => undefined} />, "dev-clerk");
    const clerkBox = await screen.findByRole("checkbox", { name: /Print VIP Documents/ });
    await waitFor(() => expect(locked(clerkBox)).toBe(true));
  });
});

describe("built-in role access dismissal", () => {
  it("asks before Escape discards a changed grid", async () => {
    const onClose = vi.fn();
    renderWithApi(<BuiltInRoleAccessDialog role={role} onClose={onClose} />, "dev-super-admin");
    const user = await changeOneBox();

    await user.keyboard("{Escape}");
    expect(await screen.findByText("Discard changes?")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Discard" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("asks before the close button discards a changed grid", async () => {
    const onClose = vi.fn();
    renderWithApi(<BuiltInRoleAccessDialog role={role} onClose={onClose} />, "dev-super-admin");
    const user = await changeOneBox();

    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(await screen.findByText("Discard changes?")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Discard" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
