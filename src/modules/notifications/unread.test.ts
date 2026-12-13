import { describe, expect, it } from "vitest";
import type { AuditEventView } from "@/modules/audit/types";
import { formatBadgeCount, isUnreadEvent, unreadEvents, unreadByRecord, recordKey, retainReadIds } from "./unread";

it("groups all unread events by exact type and ID, including those past the bell preview", () => {
  const rows = Array.from({ length: 31 }, (_, index) => ({ id: `e${index}`, entityType: "customer" as const, entityId: "same" }));
  const grouped = unreadByRecord([...rows, { id: "other", entityType: "contract", entityId: "same" }, { id: "missing", entityType: "customer", entityId: "" }]);
  expect(grouped.get(recordKey("customer", "same"))).toHaveLength(31);
  expect(grouped.get(recordKey("contract", "same"))).toEqual(["other"]);
  expect(grouped.size).toBe(2);
});

it("keeps every loaded read event across refresh, ahead of out-of-feed markers", () => {
  const feed = Array.from({ length: 2000 }, (_, index) => ({ id: `loaded-${index}` }));
  const read = new Set([...feed.map(({ id }) => id), "outside-feed"]);
  const restored = new Set(JSON.parse(JSON.stringify(retainReadIds(read, feed))));
  expect(restored.size).toBe(2000);
  expect(restored.has("loaded-0")).toBe(true);
  expect(restored.has("outside-feed")).toBe(false);
});

const event = (id: string, actorId = "other"): Pick<AuditEventView, "id" | "actorId"> => ({ id, actorId });

describe("notification unread state", () => {
  it("never marks the viewer's own action or an already read event as unread", () => {
    const read = new Set(["read-1"]);
    expect(isUnreadEvent(event("e1", "me"), "me", read)).toBe(false);
    expect(isUnreadEvent(event("read-1"), "me", read)).toBe(false);
    expect(isUnreadEvent(event("e2"), "me", read)).toBe(true);
  });

  it("keeps every unread event instead of capping the underlying count", () => {
    const events = Array.from({ length: 150 }, (_, index) => event(`e-${index}`));
    expect(unreadEvents(events, "me", new Set())).toHaveLength(150);
  });

  it("shows exact counts through 99 and 99+ from 100", () => {
    expect(formatBadgeCount(0)).toBe("0");
    expect(formatBadgeCount(1)).toBe("1");
    expect(formatBadgeCount(99)).toBe("99");
    expect(formatBadgeCount(100)).toBe("99+");
    expect(formatBadgeCount(250)).toBe("99+");
  });
});
