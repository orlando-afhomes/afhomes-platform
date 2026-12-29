import { describe, expect, it } from "vitest";
import type { AuditEventView } from "@/modules/audit/types";
import { toActivityItems } from "./activity-feed";

const event = (id: string, entityType: string, action = "PAYMENT_VERIFIED") => ({ id, entityType, action, entityName: `REF-${id}`, timestamp: "2026-07-07T15:10:00+08:00" }) as AuditEventView;

describe("dashboard activity feed", () => {
  it("shows only what the Activity history holds, so a deleted entry is gone", () => {
    expect(toActivityItems([event("a", "payment")], () => true).map((item) => [item.id, item.label, item.reference])).toEqual([["a", "Payment Verified", "REF-a"]]);
    expect(toActivityItems([], () => true)).toEqual([]);
  });

  it("drops record kinds the dashboard does not show, then keeps the first five", () => {
    const events = [event("x", "account"), event("y", "sale"), ...["1", "2", "3", "4", "5", "6"].map((id) => event(id, "payment"))];
    expect(toActivityItems(events, (item) => item.kind === "payment").map((item) => item.id)).toEqual(["1", "2", "3", "4", "5"]);
  });
});
