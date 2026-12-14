import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import type { ReactNode } from "react";
import { useNotifications } from "@/shared/providers/notifications-provider";
import { ApiWrapper, json, stubApi } from "@/test/api-harness";
import { NotificationsProvider } from "../providers/notifications-provider";
import { useMarkRecordRead } from "./record-read";

afterEach(() => { cleanup(); localStorage.clear(); });

/** A memoized table captures the handler on its first render, before the feed arrives. */
it("marks a record read from a handler captured before the feed loaded", async () => {
  function wrapper({ children }: { children: ReactNode }) {
    return <ApiWrapper><NotificationsProvider>{children}</NotificationsProvider></ApiWrapper>;
  }
  stubApi("dev-super-admin", (url) => {
    if (url.pathname === "/api/v1/audit") {
      return json({ items: [{ id: "e1", entityType: "reference-entry", entityId: "ref-1", actorId: "other", action: "REFERENCE_ENTRY_CREATED", module: "organization" }], total: 1, page: 1, pageSize: 100 });
    }
    if (url.pathname === "/api/v1/reference-lists") return json({ items: [{ id: "ref-1" }] });
  });
  const { result } = renderHook(() => ({ markRead: useMarkRecordRead("reference-entry"), total: useNotifications().unreadTotal }), { wrapper });
  const captured = result.current.markRead;
  await waitFor(() => expect(result.current.total).toBe(1));
  act(() => captured("ref-1"));
  await waitFor(() => expect(result.current.total).toBe(0));
});
