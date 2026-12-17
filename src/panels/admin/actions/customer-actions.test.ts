import { describe, expect, it, vi } from "vitest";
import type { Customer } from "@/modules/customers/types";
import { buildCustomerMenuProps, type CustomerMenuCallbacks, type CustomerMenuPerms } from "./customer-actions";

type Status = Customer["status"];

function customer(status: Status, restricted = false): Customer {
  return {
    id: `c-${status}${restricted ? "-r" : ""}`,
    displayName: "Juan Dela Cruz",
    branchId: "b1",
    ownerMemberId: "m1",
    status,
    restricted,
  };
}

const FULL_PERMS: CustomerMenuPerms = { canManage: true, canDraft: true, canDelete: true, canApprove: true, canPrepare: true, ownRecord: true };

function rowCb(): CustomerMenuCallbacks {
  return {
    onEdit: vi.fn(),
    onDiscard: vi.fn(),
    onDeleteRejected: vi.fn(),
    onApprove: vi.fn(),
    onSendBack: vi.fn(),
    onReject: vi.fn(),
    onPrepare: vi.fn(),
  };
}

function detailCb(): CustomerMenuCallbacks {
  return {
    onEdit: vi.fn(),
    onDiscard: vi.fn(),
    onDeleteRejected: vi.fn(),
    onApprove: vi.fn(),
    onSendBack: vi.fn(),
    onReject: vi.fn(),
    onPrepare: vi.fn(),
  };
}

function keysOf(props: { extraItems: { key: string }[] }): string[] {
  return props.extraItems.map((item) => item.key);
}

describe("buildCustomerMenuProps", () => {
  it("exposes discard and edit for an owned draft, with no review or prepare items", () => {
    const menu = buildCustomerMenuProps(customer("draft"), FULL_PERMS, rowCb());
    expect(menu.itemName).toBe("Juan Dela Cruz");
    expect(menu.onEdit).toBeDefined();
    expect(menu.onDelete).toBeDefined();
    expect(keysOf(menu)).toEqual(["edit"]);
    expect(menu.deleteLabel).toBe("Discard Draft");
    expect(menu.deleteTitle).toBe("Discard the draft for Juan Dela Cruz?");
    expect(menu.deleteDescription).toBe(
      "Only drafts can be discarded. Submitted, approved and sent back customers are never deleted.",
    );
  });

  it("gates edit and discard on ownership and rights", () => {
    // Restricted (downline summary) view: nothing editable.
    const restricted = buildCustomerMenuProps(customer("draft", true), { ...FULL_PERMS, ownRecord: false }, rowCb());
    expect(restricted.onEdit).toBeUndefined();
    expect(restricted.onDelete).toBeUndefined();
    // No rights at all: no edit, no discard, even on an owned draft.
    const none = buildCustomerMenuProps(customer("draft"), { canManage: false, canDraft: false, canDelete: false, canApprove: false, canPrepare: false, ownRecord: true }, rowCb());
    expect(none.onEdit).toBeUndefined();
    expect(none.onDelete).toBeUndefined();
    // Draft/edit right alone edits an owned draft but cannot discard it: the Delete box is the discard.
    const clerk = buildCustomerMenuProps(
      customer("draft"),
      { canManage: false, canDraft: true, canDelete: false, canApprove: false, canPrepare: false, ownRecord: true },
      rowCb(),
    );
    expect(clerk.onEdit).toBeDefined();
    expect(clerk.onDelete).toBeUndefined();
    const withDelete = buildCustomerMenuProps(
      customer("draft"),
      { canManage: false, canDraft: true, canDelete: true, canApprove: false, canPrepare: false, ownRecord: true },
      rowCb(),
    );
    expect(withDelete.onDelete).toBeDefined();
  });

  it("never offers edit on a rejected record, and offers permanent delete only with the approve right", () => {
    const cb = rowCb();
    const menu = buildCustomerMenuProps(customer("rejected"), FULL_PERMS, cb);
    expect(menu.onEdit).toBeUndefined();
    expect(menu.onDelete).toBe(cb.onDeleteRejected);
    expect(menu.deleteTitle).toBe("Permanently delete Juan Dela Cruz?");
    expect(menu.extraItems).toEqual([]);
    // A Clerk (manage and draft rights, no approve right) cannot delete it, and a restricted view cannot either.
    const clerk = buildCustomerMenuProps(customer("rejected"), { ...FULL_PERMS, canApprove: false }, rowCb());
    expect(clerk.onDelete).toBeUndefined();
    const restricted = buildCustomerMenuProps(customer("rejected", true), { ...FULL_PERMS, ownRecord: false }, rowCb());
    expect(restricted.onDelete).toBeUndefined();
  });

  it("keeps Delete visible but unavailable, with the reason, when a rejected application has a contract", () => {
    const cb = rowCb();
    const menu = buildCustomerMenuProps(customer("rejected"), { ...FULL_PERMS, hasContract: true }, cb);
    expect(menu.onDelete).toBeUndefined();
    expect(menu.deleteDisabledReason).toMatch(/contract attached/);
    // Without the approve right nothing is shown at all.
    const clerk = buildCustomerMenuProps(customer("rejected"), { ...FULL_PERMS, canApprove: false, hasContract: true }, cb);
    expect(clerk.onDelete).toBeUndefined();
    expect(clerk.deleteDisabledReason).toBeNull();
    // A draft ignores the contract flag.
    expect(buildCustomerMenuProps(customer("draft"), { ...FULL_PERMS, hasContract: true }, cb).deleteDisabledReason).toBeNull();
  });

  it("does not offer permanent delete on records that are not rejected", () => {
    const cb = rowCb();
    for (const status of ["submitted", "approved", "sent_back"] as const) {
      expect(buildCustomerMenuProps(customer(status), FULL_PERMS, cb).onDelete).toBeUndefined();
    }
  });

  it("offers approve (success), send back (warning) and reject (gray) on submitted with the approve right", () => {
    const menu = buildCustomerMenuProps(
      customer("submitted"),
      { canManage: false, canDraft: false, canDelete: false, canApprove: true, canPrepare: false, ownRecord: true },
      rowCb(),
    );
    expect(keysOf(menu)).toEqual(["approve", "send-back", "reject"]);
    expect(menu.extraItems.map((item) => item.label)).toEqual(["Approve", "Send Back", "Reject"]);
    expect(menu.extraItems.map((item) => item.variant ?? item.tone)).toEqual(["success", "warning", "gray"]);
    expect(menu.onEdit).toBeUndefined();
    expect(menu.onDelete).toBeUndefined();
  });

  it("hides review items without the approve right or off submitted status", () => {
    const noRight = buildCustomerMenuProps(customer("submitted"), { ...FULL_PERMS, canApprove: false }, rowCb());
    expect(keysOf(noRight)).toEqual(["prepare-contract", "edit"]);
    for (const status of ["draft", "approved", "sent_back", "rejected"] as const) {
      expect(keysOf(buildCustomerMenuProps(customer(status), FULL_PERMS, rowCb()))).not.toContain("approve");
    }
  });

  it("gates prepare contract on submitted/approved, ownership, and the prepare right", () => {
    const submitted = buildCustomerMenuProps(customer("submitted"), FULL_PERMS, rowCb());
    expect(keysOf(submitted)).toEqual(["approve", "send-back", "prepare-contract", "edit", "reject"]);
    const approved = buildCustomerMenuProps(customer("approved"), FULL_PERMS, rowCb());
    expect(keysOf(approved)).toEqual(["prepare-contract", "edit"]);
    const restricted = buildCustomerMenuProps(customer("submitted", true), { ...FULL_PERMS, ownRecord: false }, rowCb());
    expect(keysOf(restricted)).not.toContain("prepare-contract");
    const noRight = buildCustomerMenuProps(customer("submitted"), { ...FULL_PERMS, canPrepare: false }, rowCb());
    expect(keysOf(noRight)).not.toContain("prepare-contract");
  });

  it("opens the existing contract and offers a separate New Purchase, never a duplicate first contract", () => {
    const onOpenContract = vi.fn();
    const onNewPurchase = vi.fn();
    const menu = buildCustomerMenuProps(customer("approved"), { ...FULL_PERMS, hasContract: true }, { ...rowCb(), onOpenContract, onNewPurchase });
    expect(keysOf(menu)).toEqual(["open-contract", "new-purchase", "edit"]);
    expect(menu.extraItems[0]).toMatchObject({ label: "Open Contract", tone: "info", onClick: onOpenContract });
    expect(menu.extraItems[1]).toMatchObject({ label: "New Purchase", variant: "violet", onClick: onNewPurchase });
  });

  it("omits slots whose callbacks are not wired", () => {
    const menu = buildCustomerMenuProps(customer("submitted"), FULL_PERMS, {});
    expect(menu.onEdit).toBeUndefined();
    expect(menu.onDelete).toBeUndefined();
    expect(menu.extraItems).toEqual([]);
  });

  it("never offers a View full details slot", () => {
    expect("onView" in buildCustomerMenuProps(customer("draft"), FULL_PERMS, rowCb())).toBe(false);
  });

  it("gives the submitted customer actions distinct colors", () => {
    const menu = buildCustomerMenuProps(customer("submitted"), { ...FULL_PERMS, hasContract: true, canPurge: true }, {
      ...rowCb(), onOpenContract: vi.fn(), onNewPurchase: vi.fn(), onPurge: vi.fn(),
    });
    expect(menu.extraItems.map(({ key, variant, tone }) => [key, variant ?? tone])).toEqual([
      ["open-contract", "info"], ["approve", "success"], ["send-back", "warning"],
      ["new-purchase", "violet"], ["edit", "orange"], ["reject", "gray"], ["purge", "burgundy"],
    ]);
  });

  it("uses the detail page labels in the shared list", () => {
    const cb = { ...rowCb(), onPurge: vi.fn() };
    const labels = (status: Status, extra: Partial<CustomerMenuCallbacks> = {}, perms: Partial<CustomerMenuPerms> = {}) =>
      buildCustomerMenuProps(customer(status), { ...FULL_PERMS, canPurge: true, ...perms }, { ...cb, ...extra }).extraItems.map((item) => item.label);
    expect(labels("draft")).toEqual(["Edit Draft", "Permanent Delete"]);
    expect(labels("sent_back")).toEqual(["Fix And Resubmit", "Permanent Delete"]);
    expect(labels("approved", { onContinueContract: vi.fn(), onNewPurchase: vi.fn() }, { hasContract: true })).toEqual(["Continue Contract", "New Purchase", "Correct Data", "Permanent Delete"]);
    expect(labels("approved")).toEqual(["Prepare Contract", "Correct Data", "Permanent Delete"]);
  });

  it("exposes an identical action set to row and detail usages across statuses, restrictions and permission combos", () => {
    const statuses: Status[] = ["draft", "submitted", "approved", "sent_back", "rejected"];
    const permSets: CustomerMenuPerms[] = [
      { canManage: true, canDraft: false, canDelete: true, canApprove: false, canPrepare: false, ownRecord: true },
      { canManage: false, canDraft: true, canDelete: false, canApprove: false, canPrepare: false, ownRecord: true },
      { canManage: false, canDraft: false, canDelete: false, canApprove: true, canPrepare: false, ownRecord: true },
      { canManage: false, canDraft: false, canDelete: false, canApprove: false, canPrepare: true, ownRecord: true },
      { ...FULL_PERMS },
      { ...FULL_PERMS, ownRecord: false },
      { canManage: false, canDraft: false, canDelete: false, canApprove: false, canPrepare: false, ownRecord: true },
    ];
    for (const status of statuses) {
      for (const restricted of [false, true]) {
        for (const perms of permSets) {
          const effective: CustomerMenuPerms = { ...perms, ownRecord: perms.ownRecord && !restricted };
          const row = buildCustomerMenuProps(customer(status, restricted), effective, rowCb());
          const detail = buildCustomerMenuProps(customer(status, restricted), effective, detailCb());
          expect(keysOf(detail)).toEqual(keysOf(row));
          expect(detail.extraItems.map((item) => item.label)).toEqual(row.extraItems.map((item) => item.label));
          expect(detail.extraItems.map((item) => item.tone)).toEqual(row.extraItems.map((item) => item.tone));
          expect(detail.onEdit === undefined).toBe(row.onEdit === undefined);
          expect(detail.onDelete === undefined).toBe(row.onDelete === undefined);
          expect(detail.itemName).toBe(row.itemName);
          expect(detail.deleteTitle).toBe(row.deleteTitle);
        }
      }
    }
  });
});
