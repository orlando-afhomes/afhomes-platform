import { describe, expect, it } from "vitest";
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { createElement } from "react";
import { NotificationsContext } from "@/shared/providers/notifications-provider";
import { useActionableRecords } from "./record-read";

describe("useActionableRecords", () => {
  it("does not loop when the caller passes an inline predicate", () => {
    let calls = 0;
    const setActionableRecords = () => { calls += 1; };
    const wrapper = ({ children }: { children: ReactNode }) => createElement(NotificationsContext.Provider, {
      value: { unreadTotal: 0, unreadByNavKey: {}, unreadByTab: {}, events: [], unreadIds: new Set(), denied: false, markRead: () => {}, markAllRead: () => {}, setActionableRecords } as never,
    }, children);
    const rows = [{ id: "a" }];
    const { rerender } = renderHook(() => useActionableRecords("customer", rows, ((row: { id: string }) => Boolean(row)) as never), { wrapper });
    for (let i = 0; i < 5; i += 1) rerender();
    expect(calls).toBeLessThanOrEqual(2);
  });
});
