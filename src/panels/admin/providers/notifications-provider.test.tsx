import { act, cleanup, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { queryKeys } from "@/data/query-keys";
import { useNotifications } from "@/shared/providers/notifications-provider";
import { ApiWrapper, json, renderWithApi, stubApi } from "@/test/api-harness";
import { NotificationsProvider } from "./notifications-provider";
import { ReadOpenedRecord, useUnreadRows } from "../notifications/record-read";

vi.mock("next/navigation", async (importOriginal) => ({
  ...await importOriginal<typeof import("next/navigation")>(),
  usePathname: () => "/admin/customers",
}));

const events = [
  { id: "create", entityType: "customer", entityId: "one", actorId: "other", action: "CUSTOMER_CREATED", module: "customers" },
  { id: "edit", entityType: "customer", entityId: "one", actorId: "other", action: "CUSTOMER_UPDATED", module: "customers" },
  { id: "approve", entityType: "customer", entityId: "one", actorId: "other", action: "CUSTOMER_APPROVED", module: "customers" },
  { id: "contract", entityType: "contract", entityId: "one", actorId: "other", action: "CONTRACT_CREATED", module: "contracts" },
];
const feed = (items: typeof events) => json({ items, total: items.length, page: 1, pageSize: 100 });

afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals(); });

function Probe() {
  const { denied, unreadTotal } = useNotifications();
  const unread = useUnreadRows("customer");
  return <output aria-label="unread state">{denied ? "denied" : `${unreadTotal}:${unread({ id: "one" })}`}</output>;
}

it("clears known create, update and approval events in both lists only after a successful open, leaving later arrivals alone", async () => {
  let items = events;
  function UI() {
    const [opened, setOpened] = useState(false);
    const queryClient = useQueryClient();
    return <NotificationsProvider><Probe /><Probe />{opened && <ReadOpenedRecord type="customer" id="one" />}<button onClick={() => setOpened(true)}>Open record</button><button onClick={() => void queryClient.invalidateQueries({ queryKey: queryKeys.audit.all })}>Refresh feed</button></NotificationsProvider>;
  }
  renderWithApi(<UI />, "dev-admin", (url) => url.pathname.startsWith("/api/v1/audit") ? feed(items) : undefined);
  await waitFor(() => expect(screen.getAllByText("4:true")).toHaveLength(2));
  act(() => screen.getByRole("button", { name: "Open record" }).click());
  await waitFor(() => expect(screen.getAllByText("1:false")).toHaveLength(2));
  items = [{ ...events[1], id: "later" }, ...events];
  act(() => screen.getByRole("button", { name: "Refresh feed" }).click());
  await waitFor(() => expect(screen.getAllByText("2:true")).toHaveLength(2));
});

it("does not mark a record when Activity is denied", async () => {
  renderWithApi(<NotificationsProvider><Probe /><ReadOpenedRecord type="customer" id="one" /></NotificationsProvider>, "dev-admin", (url) => url.pathname.startsWith("/api/v1/audit") ? json({ error: { code: "forbidden", message: "Denied" } }, 403) : undefined);
  await waitFor(() => expect(screen.getByLabelText("unread state")).toHaveTextContent("denied"));
  expect(localStorage.length).toBe(0);
});

it("restores read marks on refresh without sharing them with another signed-in account", async () => {
  function wrapper({ children }: { children: ReactNode }) { return <ApiWrapper><NotificationsProvider>{children}</NotificationsProvider></ApiWrapper>; }
  const handler = (url: URL) => url.pathname.startsWith("/api/v1/audit") ? feed(events) : undefined;
  stubApi("dev-admin", handler);
  const first = renderHook(useNotifications, { wrapper });
  await waitFor(() => expect(first.result.current.unreadTotal).toBe(4));
  act(() => first.result.current.markAllRead());
  first.unmount();
  const refreshed = renderHook(useNotifications, { wrapper });
  await waitFor(() => expect(refreshed.result.current.events).toHaveLength(4));
  expect(refreshed.result.current.unreadTotal).toBe(0);
  refreshed.unmount();
  stubApi("dev-super-admin", handler);
  const different = renderHook(useNotifications, { wrapper });
  await waitFor(() => expect(different.result.current.unreadTotal).toBe(4));
});
