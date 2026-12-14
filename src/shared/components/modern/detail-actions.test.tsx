import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { Check, Download, FileText, Printer, X } from "lucide-react";
import { DetailActions } from "./detail-actions";

afterEach(cleanup);

it("shows one or two actions right away as buttons, with no menu", async () => {
  const cancel = vi.fn();
  render(<DetailActions actions={[
    { key: "approve", label: "Approve Sale", next: true, icon: Check },
    { key: "cancel", label: "Cancel Sale", variant: "destructive", icon: X, onClick: cancel },
  ]} />);
  const primary = screen.getByRole("button", { name: "Approve Sale" });
  expect(primary.querySelector("svg")).not.toBeNull();
  expect(screen.queryByRole("button", { name: "More actions" })).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Cancel Sale" }));
  expect(cancel).toHaveBeenCalledOnce();
});

it("shows a lone action as a button", () => {
  render(<DetailActions actions={[{ key: "refund", label: "Refund", icon: Check }]} />);
  expect(screen.getByRole("button", { name: "Refund" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "More actions" })).toBeNull();
});

it("shows exactly two actions as buttons even when one prefers the menu", () => {
  render(<DetailActions actions={[
    { key: "refund", label: "Refund", variant: "warning", icon: Check },
    { key: "purge", label: "Delete permanently", variant: "destructive", icon: X, menu: true },
  ]} />);
  expect(screen.getByRole("button", { name: "Refund" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Delete permanently" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "More actions" })).toBeNull();
});

it("keeps the next step visible and runs a destructive action from the menu when there are three or more", async () => {
  const cancel = vi.fn();
  render(<DetailActions actions={[
    { key: "approve", label: "Approve Sale", next: true, icon: Check },
    { key: "download", label: "Download", icon: Download },
    { key: "cancel", label: "Cancel Sale", variant: "destructive", icon: X, onClick: cancel },
  ]} />);
  expect(screen.getByRole("button", { name: "Approve Sale" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Download" })).toBeVisible();
  expect(screen.queryByText("Cancel Sale")).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "More actions" }));
  const item = await screen.findByRole("menuitem", { name: "Cancel Sale" });
  expect(item.querySelector("svg")).not.toBeNull();
  await userEvent.click(item);
  expect(cancel).toHaveBeenCalledOnce();
});

it("shows at most two buttons and always puts a menu-only action in the menu", async () => {
  render(<DetailActions actions={[
    { key: "fix", label: "Request Fix", variant: "warning", icon: Check },
    { key: "reject", label: "Reject", variant: "destructive", icon: X },
    { key: "purge", label: "Delete permanently", variant: "destructive", icon: X, menu: true },
  ]} />);
  expect(screen.getByRole("button", { name: "Request Fix" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Reject" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Delete permanently" })).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "More actions" }));
  expect(await screen.findByRole("menuitem", { name: "Delete permanently" })).toBeInTheDocument();
});

it("keeps two header buttons and folds the rest, as on the Property Sales heading", async () => {
  render(<DetailActions header actions={[
    { key: "record", label: "Record Sale", next: true, icon: Check },
    { key: "accredit", label: "Record Accreditation", variant: "teal", icon: Check },
    { key: "rules", label: "Sale Rules", variant: "info", icon: Check },
    { key: "levels", label: "Card Levels", variant: "violet", icon: Check },
  ]} />);
  expect(screen.getByRole("button", { name: "Record Sale" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Record Accreditation" })).toBeVisible();
  await userEvent.click(screen.getByRole("button", { name: "More actions" }));
  expect((await screen.findAllByRole("menuitem")).map((item) => item.textContent)).toEqual(["Sale Rules", "Card Levels"]);
});

it("keeps a purpose color when a desktop action is shown in the overflow menu", async () => {
  render(<DetailActions actions={[
    { key: "print", label: "Print", next: true, variant: "info", icon: Printer },
    { key: "archive", label: "Archive", icon: Check },
    { key: "download", label: "Download", variant: "cyan", icon: Download },
    { key: "record", label: "Record Receipt", icon: FileText },
  ]} />);
  await userEvent.click(screen.getByRole("button", { name: "More actions" }));
  const download = await screen.findByRole("menuitem", { name: "Download" });
  const record = screen.getByRole("menuitem", { name: "Record Receipt" });
  expect(download).toHaveClass("tw:text-(--color-cyan)");
  expect(record).toHaveClass("tw:text-primary");
  expect(download.querySelector("svg")?.outerHTML).not.toBe(record.querySelector("svg")?.outerHTML);
});
