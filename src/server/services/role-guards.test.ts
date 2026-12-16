// @vitest-environment node
import { describe, expect, it } from "vitest";
import { assertCanAssignSystemRole } from "@/server/auth/guards";
import type { Actor } from "@/server/auth/actor";

const actor: Actor = {
  userId: "requester", portal: "staff", accountStatus: "active",
  identity: {
    id: "requester", displayName: "Requester", status: "active", roles: ["admin"], memberId: null, branchId: null,
    roleAccess: { admin: ["crud:dashboard:view"], hr: ["crud:dashboard:view"] },
  },
};

describe("System role delegation", () => {
  it("uses a saved narrower grid instead of requiring the default HR modules", () => {
    expect(() => assertCanAssignSystemRole(actor, "hr")).not.toThrow();
  });

  it("requires the actual action in the saved grid, not just access to the module", () => {
    const viewOnly: Actor = {
      ...actor, identity: { ...actor.identity, roleAccess: { admin: ["crud:customers:view"], hr: ["crud:customers:edit"] } },
    };
    expect(() => assertCanAssignSystemRole(viewOnly, "hr")).toThrow(expect.objectContaining({ code: "outside_scope" }));
  });
});
