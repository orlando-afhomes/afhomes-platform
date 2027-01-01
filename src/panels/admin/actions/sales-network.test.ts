import { describe, expect, it, vi } from "vitest";
import type { Designation, MemberStatus, OrgMember } from "@/modules/organization/types";
import type { AccreditationRecord } from "@/modules/accreditation/types";
import {
  buildMemberMenuProps,
  resolveRenewTarget,
  transferLabelFor,
  type MemberMenuCallbacks,
  type MemberMenuPerms,
} from "./sales-network";

type Member = Pick<OrgMember, "displayName" | "designation" | "status">;

function member(designation: Designation, status: MemberStatus): Member {
  return { displayName: "Maria Santos", designation, status };
}

const FULL_PERMS: MemberMenuPerms = {
  canManage: true,
  canTransfer: true,
  canChangeStatus: true,
  canReactivate: true,
  canEditAccreditation: true,
  canRenew: true,
  accreditationNone: false,
  renewalAllowed: false,
  canDelete: false,
  canPurge: false,
};

const NO_PERMS: MemberMenuPerms = {
  canManage: false,
  canTransfer: false,
  canChangeStatus: false,
  canReactivate: false,
  canEditAccreditation: false,
  canRenew: false,
  accreditationNone: false,
  renewalAllowed: false,
  canDelete: false,
  canPurge: false,
};

function rowCb(): MemberMenuCallbacks {
  return {
    onEdit: vi.fn(),
    onTransfer: vi.fn(),
    onChangeStatus: vi.fn(),
    onSetAccreditation: vi.fn(),
    onRenew: vi.fn(),
  };
}

function detailCb(): MemberMenuCallbacks {
  return {
    onEdit: vi.fn(),
    onTransfer: vi.fn(),
    onChangeStatus: vi.fn(),
    onSetAccreditation: vi.fn(),
    onRenew: vi.fn(),
  };
}

function keysOf(props: { extraItems: { key: string }[] }): string[] {
  return props.extraItems.map((item) => item.key);
}

function record(overrides: Partial<AccreditationRecord> = {}): AccreditationRecord {
  return {
    id: "acc-1",
    memberId: "mem-1",
    classification: "IST",
    adminStatus: "active",
    originalAccreditationDate: "2025-11-01",
    effectiveDate: "2025-11-01",
    expiryDate: "2026-11-30",
    aaNumber: "AAI26110001",
    history: [],
    ...overrides,
  };
}

describe("transferLabelFor", () => {
  it("sends OST to IST and everything else to OST", () => {
    expect(transferLabelFor("OST")).toBe("Make IST");
    expect(transferLabelFor("SSM")).toBe("Make OST");
    expect(transferLabelFor("SM")).toBe("Make OST");
    expect(transferLabelFor("SVD")).toBe("Make OST");
  });
});

describe("buildMemberMenuProps", () => {
  it("exposes Edit first, then the status toggle, for an active SSM with full rights", () => {
    const menu = buildMemberMenuProps(member("SSM", "active"), FULL_PERMS, rowCb());
    expect(menu.itemName).toBe("Maria Santos");
    expect("onView" in menu).toBe(false);
    expect(keysOf(menu)).toEqual(["edit", "transfer", "deactivate"]);
    expect(menu.extraItems.map((item) => item.label)).toEqual(["Edit", "Make OST", "Deactivate"]);
    expect(menu.extraItems.find((item) => item.key === "deactivate")?.variant).toBe("gray");
    expect(menu.extraItems[0]).toMatchObject({ icon: expect.anything(), variant: "info" });
  });

  it("puts Delete Forever after Remove Member, only with the purge permission", () => {
    const onDeletePermanently = vi.fn();
    const onDelete = vi.fn();
    const cb = { ...rowCb(), onDelete, onDeletePermanently };
    const allowed = { ...FULL_PERMS, canDelete: true, canPurge: true };
    const menu = buildMemberMenuProps(member("SM", "active"), allowed, cb);
    expect(menu.extraItems.map((item) => item.label)).toEqual([
      "Edit", "Make OST", "Deactivate", "Remove Member", "Delete Forever",
    ]);
    menu.extraItems.find((item) => item.key === "delete")?.onClick();
    menu.extraItems.at(-1)?.onClick();
    expect(onDelete).toHaveBeenCalledOnce();
    expect(onDeletePermanently).toHaveBeenCalledOnce();
    expect(keysOf(buildMemberMenuProps(member("SM", "active"), { ...allowed, canPurge: false }, cb))).not.toContain("purge");
    expect(keysOf(buildMemberMenuProps(member("SM", "active"), { ...allowed, canDelete: false }, cb))).not.toContain("delete");
  });

  it("offers reactivate (not danger) for inactive members when reactivation is allowed", () => {
    const menu = buildMemberMenuProps(member("SM", "inactive"), FULL_PERMS, rowCb());
    expect(keysOf(menu)).toEqual(["edit", "transfer", "reactivate"]);
    expect(menu.extraItems.find((item) => item.key === "reactivate")?.danger ?? false).toBe(false);
    expect(menu.extraItems.find((item) => item.key === "reactivate")?.variant).toBe("success");
  });

  it("hides the status toggle for inactive members without the reactivate right", () => {
    const menu = buildMemberMenuProps(member("SM", "inactive"), { ...FULL_PERMS, canReactivate: false }, rowCb());
    expect(keysOf(menu)).toEqual(["edit", "transfer"]);
  });

  it("hides the status toggle without the status right, even for active members", () => {
    const menu = buildMemberMenuProps(member("SM", "active"), { ...FULL_PERMS, canChangeStatus: false }, rowCb());
    expect(keysOf(menu)).toEqual(["edit", "transfer"]);
  });

  it("never offers transfer for SVD roots", () => {
    const menu = buildMemberMenuProps(member("SVD", "active"), FULL_PERMS, rowCb());
    expect(keysOf(menu)).toEqual(["edit", "deactivate"]);
  });

  it("hides transfer without the transfer right, with the OST label otherwise", () => {
    const noRight = buildMemberMenuProps(member("OST", "active"), { ...FULL_PERMS, canTransfer: false }, rowCb());
    expect(keysOf(noRight)).not.toContain("transfer");
    const ost = buildMemberMenuProps(member("OST", "active"), FULL_PERMS, rowCb());
    expect(ost.extraItems.find((item) => item.key === "transfer")?.label).toBe("Make IST");
  });

  it("gates edit on the manage right", () => {
    expect(keysOf(buildMemberMenuProps(member("SM", "active"), FULL_PERMS, rowCb()))).toContain("edit");
    expect(keysOf(buildMemberMenuProps(member("SM", "active"), { ...FULL_PERMS, canManage: false }, rowCb()))).not.toContain("edit");
  });

  it("offers set accreditation only with the edit right on a member with no record", () => {
    const menu = buildMemberMenuProps(member("OST", "active"), { ...FULL_PERMS, accreditationNone: true }, rowCb());
    expect(keysOf(menu)).toContain("set-accreditation");
    const hasRecord = buildMemberMenuProps(member("OST", "active"), FULL_PERMS, rowCb());
    expect(keysOf(hasRecord)).not.toContain("set-accreditation");
    const noRight = buildMemberMenuProps(member("OST", "active"), { ...FULL_PERMS, accreditationNone: true, canEditAccreditation: false }, rowCb());
    expect(keysOf(noRight)).not.toContain("set-accreditation");
  });

  it("offers the accreditation changes that fit the current status, only with the edit right", () => {
    const change = vi.fn();
    const cb = { ...rowCb(), onAccreditationChange: change };
    const pending = buildMemberMenuProps(member("OST", "active"), { ...FULL_PERMS, accreditationEditable: "pending" }, cb);
    expect(keysOf(pending)).toEqual(expect.arrayContaining(["accreditation-accredit", "accreditation-cancel"]));
    expect(keysOf(pending)).not.toContain("accreditation-revert");
    pending.extraItems.find((item) => item.key === "accreditation-accredit")?.onClick();
    expect(change).toHaveBeenCalledWith("active");
    const active = buildMemberMenuProps(member("OST", "active"), { ...FULL_PERMS, accreditationEditable: "active" }, cb);
    expect(keysOf(active)).toEqual(expect.arrayContaining(["accreditation-revert", "accreditation-cancel"]));
    expect(keysOf(active)).not.toContain("accreditation-accredit");
    expect(active.extraItems.find((item) => item.key === "accreditation-cancel")?.variant).toBe("violet");
    const noRight = buildMemberMenuProps(member("OST", "active"), { ...FULL_PERMS, canEditAccreditation: false, accreditationEditable: "active" }, cb);
    expect(keysOf(noRight).some((key) => key.startsWith("accreditation-"))).toBe(false);
    const locked = buildMemberMenuProps(member("OST", "active"), { ...FULL_PERMS, accreditationEditable: null }, cb);
    expect(keysOf(locked).some((key) => key.startsWith("accreditation-"))).toBe(false);
  });

  it("offers renew only with the renew right and an open window", () => {
    const open = buildMemberMenuProps(member("SSM", "active"), { ...FULL_PERMS, renewalAllowed: true }, rowCb());
    expect(keysOf(open)).toContain("renew-accreditation");
    expect(keysOf(buildMemberMenuProps(member("SSM", "active"), FULL_PERMS, rowCb()))).not.toContain("renew-accreditation");
    const noRight = buildMemberMenuProps(member("SSM", "active"), { ...FULL_PERMS, renewalAllowed: true, canRenew: false }, rowCb());
    expect(keysOf(noRight)).not.toContain("renew-accreditation");
  });

  it("offers Reset Password only when the person may reset this seller's sign-in", () => {
    const onResetPassword = vi.fn();
    const menu = buildMemberMenuProps(member("SM", "active"), { ...FULL_PERMS, canResetPassword: true }, { ...rowCb(), onResetPassword });
    expect(keysOf(menu)).toEqual(["edit", "transfer", "deactivate", "reset-password"]);
    menu.extraItems.find((item) => item.key === "reset-password")?.onClick();
    expect(onResetPassword).toHaveBeenCalledOnce();
    expect(keysOf(buildMemberMenuProps(member("SM", "active"), FULL_PERMS, { ...rowCb(), onResetPassword }))).not.toContain("reset-password");
  });

  it("uses at most two words and never repeats a color in one menu", () => {
    const cb = { ...rowCb(), onResetPassword: vi.fn(), onAccreditationChange: vi.fn(), onDelete: vi.fn(), onDeletePermanently: vi.fn() };
    for (const status of ["active", "inactive"] as const) {
      for (const accreditation of [{ accreditationNone: true }, { accreditationEditable: "pending" as const }, { accreditationEditable: "active" as const, renewalAllowed: true }]) {
        const { extraItems } = buildMemberMenuProps(member("OST", status), { ...FULL_PERMS, canDelete: true, canPurge: true, canResetPassword: true, ...accreditation }, cb);
        expect(extraItems.filter((item) => item.label.split(" ").length > 2)).toEqual([]);
        expect(new Set(extraItems.map((item) => item.variant)).size).toBe(extraItems.length);
      }
    }
  });

  it("omits slots whose callbacks are not wired", () => {
    const menu = buildMemberMenuProps(member("SSM", "active"), FULL_PERMS, {});
    expect(menu.extraItems).toEqual([]);
  });

  it("exposes an identical action set to table and detail usages per status and role combo", () => {
    const designations: Designation[] = ["SVD", "SSM", "SM", "OST"];
    const statuses: MemberStatus[] = ["active", "inactive", "suspended"];
    const permSets: MemberMenuPerms[] = [
      // Super admin: every gate open, renewal window open, no accreditation record.
      { ...FULL_PERMS, accreditationNone: true, renewalAllowed: true },
      // Super admin with an existing record and an open renewal window.
      { ...FULL_PERMS, accreditationNone: false, renewalAllowed: true },
      // Administrator: reactivates and renews but cannot set accreditation.
      { ...FULL_PERMS, canEditAccreditation: false, accreditationNone: true, renewalAllowed: true },
      // Manager: manage and transfer only.
      { ...NO_PERMS, canManage: true, canTransfer: true },
      // Status officer: status changes with reactivation.
      { ...NO_PERMS, canChangeStatus: true, canReactivate: true },
      // Status officer without reactivation.
      { ...NO_PERMS, canChangeStatus: true, canReactivate: false },
      // No rights at all.
      { ...NO_PERMS },
      // Full rights but renewal window closed.
      { ...FULL_PERMS, accreditationNone: false, renewalAllowed: false },
    ];
    for (const designation of designations) {
      for (const status of statuses) {
        for (const perms of permSets) {
          const row = buildMemberMenuProps(member(designation, status), perms, rowCb());
          const detail = { ...buildMemberMenuProps(member(designation, status), perms, detailCb()) };
          expect(keysOf(detail)).toEqual(keysOf(row));
          expect(detail.extraItems.map((item) => item.label)).toEqual(row.extraItems.map((item) => item.label));
          expect(detail.extraItems.map((item) => item.danger ?? false)).toEqual(row.extraItems.map((item) => item.danger ?? false));
          expect(detail.itemName).toBe(row.itemName);
        }
      }
    }
  });
});

describe("resolveRenewTarget", () => {
  it("opens renewal for an active approved record in the expiry month", () => {
    const { record: found, open } = resolveRenewTarget([record()], "2026-11-13");
    expect(found?.id).toBe("acc-1");
    expect(open).toBe(true);
  });

  it("holds papers received before the expiry month", () => {
    expect(resolveRenewTarget([record()], "2026-10-01").open).toBe(false);
  });

  it("stays open after the expiry month", () => {
    expect(resolveRenewTarget([record()], "2026-12-05").open).toBe(true);
  });

  it("never renews leavers, unapproved records, or records without an AA number or expiry", () => {
    expect(resolveRenewTarget([record({ adminStatus: "pending" })], "2026-11-13")).toEqual({ record: null, open: false });
    expect(resolveRenewTarget([record({ endDate: "2026-11-01" })], "2026-11-13")).toEqual({ record: null, open: false });
    expect(resolveRenewTarget([record({ aaNumber: null })], "2026-11-13")).toEqual({ record: null, open: false });
    expect(resolveRenewTarget([record({ expiryDate: null })], "2026-11-13")).toEqual({ record: null, open: false });
    expect(resolveRenewTarget([], "2026-11-13")).toEqual({ record: null, open: false });
    expect(resolveRenewTarget(undefined, "2026-11-13")).toEqual({ record: null, open: false });
  });
});
