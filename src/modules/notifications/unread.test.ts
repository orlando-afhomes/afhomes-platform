import { describe, expect, it } from "vitest";
import type { AuditEventView } from "@/modules/audit/types";
import { formatBadgeCount, isUnreadEvent, unreadEvents } from "./unread";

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
