import { describe, expect, it } from "vitest";
import { auditActorClass, canSeeAuditEvent, isUnreadActivity, type AuditViewer } from "./event-access";

const modules = new Set(["staff", "departments", "roles", "accounts", "customers", "sales", "finance", "reports", "audit-logs"] as const);
const admin: AuditViewer = { id: "admin-1", roles: ["admin"], modules, oversight: false };
const superAdmin: AuditViewer = { id: "super-1", roles: ["super_admin"], modules, oversight: true };
const leader: AuditViewer = { id: "user-leader", roles: ["svd"], memberId: "leader", modules, oversight: false };
const seller: AuditViewer = { id: "user-seller", roles: ["ost"], memberId: "seller", modules, oversight: false };

const event = (overrides: Partial<Parameters<typeof canSeeAuditEvent>[1]> = {}) => ({
  actorId: "user-seller", actorClass: "operator", actorMemberId: "seller", module: "customers", action: "CUSTOMER_APPROVED", ...overrides,
});

describe("audit actor classification", () => {
  it("uses the strongest protected role and never infers a person from a missing role", () => {
    expect(auditActorClass(["ost", "admin", "super_admin"])).toBe("super_admin");
    expect(auditActorClass(["ost", "admin"])).toBe("admin");
    expect(auditActorClass(["clerk"])).toBe("operator");
    expect(auditActorClass(null)).toBe("unattributed");
  });
});

describe("one visibility policy for activity and audit history", () => {
  it("protects Super Administrator actions and legacy rows from every ordinary viewer", () => {
    const protectedEvent = event({ actorClass: "super_admin", actorId: null });
    expect(canSeeAuditEvent(admin, protectedEvent, "audit")).toBe(false);
    expect(canSeeAuditEvent(superAdmin, protectedEvent, "audit")).toBe(true);
    const legacy = event({ actorClass: null });
    expect(canSeeAuditEvent(admin, legacy, "audit")).toBe(false);
    expect(canSeeAuditEvent(superAdmin, legacy, "audit")).toBe(true);
  });

  it("hides peer Administrator activity but keeps the viewer's own", () => {
    expect(canSeeAuditEvent(admin, event({ actorClass: "admin", actorId: "admin-2" }), "audit")).toBe(false);
    expect(canSeeAuditEvent(admin, event({ actorClass: "admin", actorId: admin.id }), "audit")).toBe(true);
  });

  it("keeps security and Testing-mode deletes out of activity", () => {
    for (const action of ["ACCOUNT_PASSWORD_RESET", "LOGIN_FAILED", "DATA_CLEANUP_PURGED"]) {
      expect(canSeeAuditEvent(admin, event({ action }), "activity")).toBe(false);
    }
    expect(canSeeAuditEvent(admin, event({ action: "LOGIN_FAILED" }), "audit")).toBe(false);
    expect(canSeeAuditEvent({ ...admin, oversight: true }, event({ action: "LOGIN_FAILED" }), "security")).toBe(true);
    expect(canSeeAuditEvent(superAdmin, event({ action: "LOGIN_FAILED", actorClass: "operator" }), "security")).toBe(true);
  });

  it("shows a member's own app events to Administrators, and keeps sign-ins in the security view", () => {
    const member = { actorClass: "customer", actorId: null, module: "membership" };
    const viewer: AuditViewer = { ...admin, modules: new Set(["membership"] as const) };
    const photo = event({ ...member, action: "MEMBER_APP_PHOTO_CHANGED" });
    expect(canSeeAuditEvent(viewer, photo, "audit")).toBe(true);
    expect(canSeeAuditEvent(viewer, photo, "activity")).toBe(false);
    expect(canSeeAuditEvent({ ...viewer, roles: ["finance"] }, photo, "audit")).toBe(false);
    for (const action of ["MEMBER_APP_OPENED", "MEMBER_APP_SIGN_IN", "MEMBER_APP_LOCKED"]) {
      expect(canSeeAuditEvent(viewer, event({ ...member, action }), "activity")).toBe(false);
      expect(canSeeAuditEvent({ ...viewer, oversight: true }, event({ ...member, action }), "security")).toBe(true);
    }
    expect(canSeeAuditEvent(viewer, event({ module: "membership", action: "MEMBER_APP_CODE_GIVEN", actorClass: "operator" }), "activity")).toBe(true);
  });

  it("keeps a member's claims out of activity, and shows a sent receipt as work for staff", () => {
    const viewer: AuditViewer = { ...admin, modules: new Set(["membership", "stay-points"] as const) };
    const member = { actorClass: "customer", actorId: null, actorMemberId: null };
    for (const action of ["MEMBER_POINTS_CLAIMED", "MEMBER_AUTO_CLAIM_CHANGED"]) {
      const claim = event({ ...member, module: "membership", action });
      expect(canSeeAuditEvent(viewer, claim, "audit")).toBe(true);
      expect(canSeeAuditEvent(viewer, claim, "activity")).toBe(false);
      expect(isUnreadActivity(viewer, claim)).toBe(false);
    }
    const sent = event({ ...member, module: "stay-points", action: "MEMBER_RECEIPT_SENT" });
    expect(canSeeAuditEvent(viewer, sent, "activity")).toBe(true);
    expect(isUnreadActivity(viewer, sent)).toBe(true);
    expect(canSeeAuditEvent(admin, sent, "activity")).toBe(false);
    for (const action of ["MEMBER_RECEIPT_SAVED", "MEMBER_RECEIPT_DECLINED", "RESORT_BILL_DECLINED"]) expect(canSeeAuditEvent(viewer, event({ module: "stay-points", action }), "activity")).toBe(true);
  });

  it("shows verified public and system events to Administrators only", () => {
    expect(canSeeAuditEvent(admin, event({ actorClass: "public", actorId: null }), "activity")).toBe(true);
    expect(canSeeAuditEvent(admin, event({ actorClass: "system", actorId: null }), "activity")).toBe(true);
    const clerk: AuditViewer = { ...admin, roles: ["clerk"] };
    expect(canSeeAuditEvent(clerk, event({ actorClass: "public", actorId: null }), "activity")).toBe(false);
  });

  it("scopes seller actions to a continuously supervising leader", () => {
    expect(canSeeAuditEvent(leader, event({ supervised: true }), "activity")).toBe(true);
    expect(canSeeAuditEvent(leader, event({ supervised: false }), "activity")).toBe(false);
    expect(canSeeAuditEvent(leader, event({ supervised: true, actorMemberId: "peer" }), "activity")).toBe(true);
    const peer: AuditViewer = { ...leader, id: "user-peer", memberId: "peer" };
    // `supervised` is computed per viewer on the server; without it a peer sees nothing.
    expect(canSeeAuditEvent(peer, event({ supervised: false }), "activity")).toBe(false);
    expect(canSeeAuditEvent(seller, event({ actorId: seller.id }), "activity")).toBe(true);
    expect(canSeeAuditEvent(seller, event({ actorId: "user-other", actorMemberId: "other" }), "activity")).toBe(false);
  });

  it("applies the existing module (area) permission", () => {
    const financeOnly: AuditViewer = { ...admin, modules: new Set(["finance", "dashboard"] as const) };
    expect(canSeeAuditEvent(financeOnly, event({ module: "customers" }), "audit")).toBe(false);
    expect(canSeeAuditEvent(financeOnly, event({ module: "finance" }), "audit")).toBe(true);
    expect(canSeeAuditEvent(financeOnly, event({ module: "unknown-module" }), "audit")).toBe(false);
  });

  it("marks eligible actions as unread, including the viewer's own", () => {
    expect(isUnreadActivity(admin, event())).toBe(true);
    expect(isUnreadActivity(admin, event({ actorId: admin.id }))).toBe(true);
    expect(isUnreadActivity(admin, event({ action: "LOGIN_FAILED" }))).toBe(false);
  });
});
