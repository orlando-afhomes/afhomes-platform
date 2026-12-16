// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { DevIdentity, DevRole } from "@/modules/identity/types";
import type { Actor } from "@/server/auth/actor";
import { getDelegableOperations, hasOperationPermission, normalizeAccessGrants } from "@/modules/identity/permissions";
import { assertCanDelegateAccess } from "@/server/auth/guards";

const actor = (roles: DevRole[]): Actor => ({
  userId: "u", identity: { id: "u", displayName: "T", roles, memberId: null, branchId: null, status: "active" } satisfies DevIdentity,
}) as unknown as Actor;

describe("delegating the early payout permission", () => {
  it("lets an account that holds it hand it to a role, and refuses one that does not", () => {
    expect(() => assertCanDelegateAccess(actor(["admin"]), ["op:commission.payout.early", "customers"])).not.toThrow();
    expect(() => assertCanDelegateAccess(actor(["hr"]), ["op:commission.payout.early"])).toThrowError(/outside the acting account/);
  });

  it("lets a holder delegate any supported ordinary operation but not a Super Administrator-only one", () => {
    expect(() => assertCanDelegateAccess(actor(["super_admin"]), ["op:finance.refund"])).not.toThrow();
    expect(() => assertCanDelegateAccess(actor(["super_admin"]), ["op:data.purge"])).toThrowError(/Super Administrator/);
  });

  it("needs the permission to delegate a role that carries it", () => {
    const grants = ["op:commission.payout.early"];
    expect(() => assertCanDelegateAccess(actor(["admin"]), grants)).not.toThrow();
    expect(() => assertCanDelegateAccess(actor(["hr"]), grants)).toThrow();
  });
});

describe("designating VIP document printing", () => {
  const grant = "op:vip-documents.print";

  it("offers and preserves the special permission for Custom roles", () => {
    expect(getDelegableOperations([grant])).toEqual(["vip-documents.print"]);
    expect(normalizeAccessGrants([grant])).toEqual([grant]);
  });

  it("lets an account holding print permission assign it, while one without it cannot", () => {
    const superAdmin = actor(["super_admin"]);
    expect(hasOperationPermission(superAdmin.identity, "vip-documents.print")).toBe(true);
    expect(() => assertCanDelegateAccess(superAdmin, [grant])).not.toThrow();
    const admin = actor(["admin"]);
    expect(hasOperationPermission(admin.identity, "vip-documents.print")).toBe(false);
    expect(() => assertCanDelegateAccess(admin, [grant])).toThrowError(/outside the acting account/);
  });

  it("lets a print grant work without an IMS/SMD department restriction", () => {
    const printer = actor(["clerk"]);
    printer.identity = {
      ...printer.identity,
      staffId: "staff-1",
      customRoles: [{ id: "a".repeat(32), status: "active", grants: [grant] }],
    };
    expect(hasOperationPermission(printer.identity, "vip-documents.print")).toBe(true);
    expect(() => assertCanDelegateAccess(actor(["super_admin"]), [grant])).not.toThrow();
  });
});
