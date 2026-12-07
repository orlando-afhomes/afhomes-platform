import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Swal from "sweetalert2";
import { afterEach, describe, expect, it, vi } from "vitest";
import { json, renderWithApi } from "@/test/api-harness";
import { AccreditedSellerDialog } from "./sales-network-accredited-seller-dialog";

afterEach(() => {
  cleanup();
  Swal.close();
  vi.unstubAllGlobals();
});

function renderDialog(onClose = vi.fn()) {
  renderWithApi(<AccreditedSellerDialog mode="IST" open onClose={onClose} />, "dev-super-admin");
  return onClose;
}

describe("AccreditedSellerDialog existing employee", () => {
  it("fills the name and email from the employee and locks them", async () => {
    renderWithApi(<AccreditedSellerDialog mode="IST" open onClose={vi.fn()} />, "dev-super-admin", (url) => {
      if (url.pathname === "/api/v1/staff") {
        return json({ items: [{ id: "staff-1", displayName: "Ana Reyes", position: "Clerk", departmentId: "d", departmentRoleId: "r", status: "active", email: "ana@afhomes.com.ph", createdAt: "2026-01-01", avatarUrl: null, accountId: "acct-1" }] });
      }
      if (url.pathname === "/api/v1/accounts") {
        return json({ items: [{ id: "acct-1", displayName: "Ana Reyes", email: "ana@afhomes.com.ph", roleIds: ["clerk"], status: "active", departmentId: "d", createdAt: "2026-01-01" }] });
      }
      return undefined;
    });
    const user = userEvent.setup();
    expect(await screen.findByLabelText(/first name/i)).toBeEnabled();
    await user.click(await screen.findByRole("radio", { name: /existing employee/i }));
    await user.click(await screen.findByRole("combobox", { name: /existing employee/i }));
    await user.click(await screen.findByRole("option", { name: /Ana Reyes/ }));

    await waitFor(() => expect(screen.getByLabelText(/first name/i)).toHaveValue("Ana"));
    expect(screen.getByLabelText(/first name/i)).toBeDisabled();
    expect(screen.getByLabelText(/last name/i)).toHaveValue("Reyes");
    expect(screen.getByLabelText(/last name/i)).toBeDisabled();
    expect(screen.getByRole("textbox", { name: "Email" })).toBeDisabled();
    expect(screen.getByRole("combobox", { name: "Email domain" })).toBeDisabled();
  });

  it("does not offer a seller who has no staff record", async () => {
    renderWithApi(<AccreditedSellerDialog mode="IST" open onClose={vi.fn()} />, "dev-super-admin", (url) => {
      if (url.pathname === "/api/v1/staff") {
        return json({ items: [{ id: "staff-1", displayName: "Ana Reyes", position: "Clerk", departmentId: "d", departmentRoleId: "r", status: "active", email: "ana@afhomes.com.ph", createdAt: "2026-01-01", avatarUrl: null, accountId: "acct-1" }] });
      }
      if (url.pathname === "/api/v1/accounts") {
        return json({ items: [{ id: "acct-1", displayName: "Ana Reyes", email: "ana@afhomes.com.ph", roleIds: ["clerk"], status: "active", departmentId: "d", createdAt: "2026-01-01" }] });
      }
      if (url.pathname === "/api/v1/members") {
        return json({ items: [{ id: "mem-seller", displayName: "Manny Seller", designation: "SM", accountId: "acct-seller" }] });
      }
      return undefined;
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole("radio", { name: /existing employee/i }));
    await user.click(await screen.findByRole("combobox", { name: /existing employee/i }));

    expect(await screen.findByRole("option", { name: /Ana Reyes/ })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /Manny Seller/ })).toBeNull();
  });
});

describe("AccreditedSellerDialog closing", () => {
  it("closes at once when nothing was entered", async () => {
    const onClose = renderDialog();
    await userEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("asks before discarding typed details and keeps them when the user stays", async () => {
    const onClose = renderDialog();
    const user = userEvent.setup();
    const firstName = await screen.findByLabelText(/first name/i);
    await user.type(firstName, "Juan");
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    const alert = await screen.findByRole("alertdialog", { name: "Discard this form?" });
    expect(onClose).not.toHaveBeenCalled();
    await user.click(within(alert).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/first name/i)).toHaveValue("Juan");
  });

  it("closes after the user confirms the discard", async () => {
    const onClose = renderDialog();
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/first name/i), "Juan");
    await user.keyboard("{Escape}");
    const alert = await screen.findByRole("alertdialog", { name: "Discard this form?" });
    await user.click(within(alert).getByRole("button", { name: "Discard" }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it("does not close when the dim background is clicked", async () => {
    const onClose = renderDialog();
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/first name/i), "Juan");
    const overlay = document.querySelector('[data-slot="dialog-overlay"]') as HTMLElement;
    await user.click(overlay);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByLabelText(/first name/i)).toHaveValue("Juan");
  });
});
