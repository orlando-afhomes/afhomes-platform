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
function existingDetails(url: URL) {
  if (url.pathname === "/api/v1/customers/one") return json({ customer: { id: "one" } });
  if (url.pathname === "/api/v1/contracts/one") return json({ contract: { id: "one" } });
  if (url.pathname === "/api/v1/departments") return json({ items: [{ id: "finance" }] });
}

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
  renderWithApi(<UI />, "dev-admin", (url) => url.pathname.startsWith("/api/v1/audit") ? feed(items) : existingDetails(url));
  await waitFor(() => expect(screen.getAllByText("4:true")).toHaveLength(2));
  act(() => screen.getByRole("button", { name: "Open record" }).click());
  await waitFor(() => expect(screen.getAllByText("1:false")).toHaveLength(2));
  items = [{ ...events[1], id: "later" }, ...events];
  act(() => screen.getByRole("button", { name: "Refresh feed" }).click());
  await waitFor(() => expect(screen.getAllByText("2:true")).toHaveLength(2));
});

it("does not count payroll exports or paid commissions when another page is open", async () => {
  const items = [events[0],
    { ...events[0], id: "export", entityType: "leader-payroll-export", module: "commissions" },
    { ...events[0], id: "paid", entityType: "commission", entityId: "paid-commission", module: "commissions" },
    { ...events[0], id: "approved", entityType: "commission", entityId: "approved-commission", module: "commissions" },
  ];
  function wrapper({ children }: { children: ReactNode }) { return <ApiWrapper><NotificationsProvider>{children}</NotificationsProvider></ApiWrapper>; }
  stubApi("dev-super-admin", (url) => {
    if (url.pathname === "/api/v1/audit") return feed(items);
    if (url.pathname === "/api/v1/commissions") return json({ items: [
      { id: "paid-commission", status: "paid" }, { id: "approved-commission", status: "approved", payoutReleaseDate: null },
    ] });
    return existingDetails(url);
  });
  const { result } = renderHook(useNotifications, { wrapper });
  await waitFor(() => expect([...result.current.unreadIds]).toEqual(["create", "approved"]));
  expect(result.current.unreadTotal).toBe(2);
  expect(result.current.unreadByNavKey).toEqual({ customers: 1, commissions: 1 });
});

it("counts only the existing department when an unopened table has two events of the same type", async () => {
  const existing = { ...events[0], id: "present", entityType: "department", entityId: "finance", action: "DEPARTMENT_UPDATED", module: "organization" };
  function wrapper({ children }: { children: ReactNode }) { return <ApiWrapper><NotificationsProvider>{children}</NotificationsProvider></ApiWrapper>; }
  stubApi("dev-super-admin", (url) => {
    if (url.pathname === "/api/v1/audit") return feed([existing, { ...existing, id: "gone", entityId: "removed" }]);
    if (url.pathname === "/api/v1/departments") return json({ items: [{ id: "finance" }] });
  });
  const { result } = renderHook(useNotifications, { wrapper });
  await waitFor(() => expect([...result.current.unreadIds]).toEqual(["present"]));
  expect(result.current.unreadTotal).toBe(1);
  expect(result.current.unreadByNavKey).toEqual({ organization: 1 });
});

it("counts a record with an unopened detail view but not an export or an event without a row ID", async () => {
  const items = [
    { ...events[0], id: "dept", entityType: "department", entityId: "finance", action: "DEPARTMENT_UPDATED", module: "organization" },
    { ...events[0], id: "export", entityType: "customer-export", entityId: "csv", action: "CUSTOMERS_EXPORTED" },
    { ...events[0], id: "missing", entityId: "" },
  ];
  function wrapper({ children }: { children: ReactNode }) { return <ApiWrapper><NotificationsProvider>{children}</NotificationsProvider></ApiWrapper>; }
  stubApi("dev-super-admin", (url) => url.pathname === "/api/v1/audit" ? feed(items) : existingDetails(url));
  const { result } = renderHook(useNotifications, { wrapper });
  await waitFor(() => expect([...result.current.unreadIds]).toEqual(["dept"]));
  expect(result.current.events).toHaveLength(3);
  expect(result.current.unreadTotal).toBe(1);
  expect(result.current.unreadByNavKey).toEqual({ organization: 1 });
});

it("reads the whole feed in one request", async () => {
  const many = Array.from({ length: 250 }, (_, index) => ({ ...events[0], id: `event-${index}` }));
  const requests: string[] = [];
  function wrapper({ children }: { children: ReactNode }) { return <ApiWrapper><NotificationsProvider>{children}</NotificationsProvider></ApiWrapper>; }
  stubApi("dev-super-admin", (url) => {
    if (url.pathname === "/api/v1/audit") { requests.push(url.search); return feed(many); }
    return existingDetails(url);
  });
  const { result } = renderHook(useNotifications, { wrapper });
  await waitFor(() => expect(result.current.unreadTotal).toBe(250));
  expect(requests).toEqual(["?pageSize=2000&surface=activity&latest=true"]);
});

it("does not mark a record when Activity is denied", async () => {
  renderWithApi(<NotificationsProvider><Probe /><ReadOpenedRecord type="customer" id="one" /></NotificationsProvider>, "dev-admin", (url) => url.pathname.startsWith("/api/v1/audit") ? json({ error: { code: "forbidden", message: "Denied" } }, 403) : undefined);
  await waitFor(() => expect(screen.getByLabelText("unread state")).toHaveTextContent("denied"));
  expect(localStorage.length).toBe(0);
});

it("restores read marks on refresh without sharing them with another signed-in account", async () => {
  function wrapper({ children }: { children: ReactNode }) { return <ApiWrapper><NotificationsProvider>{children}</NotificationsProvider></ApiWrapper>; }
  const handler = (url: URL) => url.pathname.startsWith("/api/v1/audit") ? feed(events) : existingDetails(url);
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
