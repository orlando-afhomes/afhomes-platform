import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { BuiltInRoleAccess } from "@/data/contracts/role-access-repository";
import { renderWithApi } from "@/test/api-harness";
import { BuiltInRoleAccessDialog } from "./role-dialogs";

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
