import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import type { AuditEventView } from "@/modules/audit/types";
import { NotificationsContext } from "@/shared/providers/notifications-provider";
import { renderWithApi } from "@/test/api-harness";
import { NotificationsMenu } from "./notifications-menu";

const event: AuditEventView = {
  id: "event-1",
  timestamp: "2026-12-09T08:00:00Z",
  actorId: "staff-1",
  actorRoles: ["admin"],
  actorName: "Test Staff",
  module: "customers",
  action: "CUSTOMER_CREATED",
  entityType: "customer",
  entityId: "customer-1",
  entityLabel: "Test Customer",
  outcome: "success",
  displayReference: null,
  previousValue: null,
  newValue: null,
  reason: null,
  reasonRecorded: false,
  relatedRecordIds: [],
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("shows View all activity as a link without a native button warning", async () => {
  const consoleError = vi.spyOn(console, "error");
  const markRead = vi.fn();
  const user = userEvent.setup();
  renderWithApi(
    <NotificationsContext.Provider value={{
      unreadTotal: 1,
      unreadByNavKey: {},
      unreadByTab: {},
      events: [event],
      unreadIds: new Set([event.id]),
      denied: false,
      markRead,
      markAllRead: () => {},
    }}>
      <NotificationsMenu />
    </NotificationsContext.Provider>,
  );

  await user.click(await screen.findByRole("button", { name: "Notifications, 1 unread" }));

  expect(await screen.findByText("View all activity")).toHaveAttribute("href", "/admin/activity");
  expect(consoleError).not.toHaveBeenCalledWith(expect.stringContaining("expected a native <button>"));
  expect(screen.getByRole("link", { name: "View all activity" })).toHaveAttribute("href", "/admin/activity");
  await user.click(screen.getByRole("menuitem", { name: /Test Staff/ }));
  expect(markRead).not.toHaveBeenCalled();
});

it("shows the unread summary, marks all read, and shows the empty state", async () => {
  const markAllRead = vi.fn();
  const user = userEvent.setup();
  renderWithApi(
    <NotificationsContext.Provider value={{
      unreadTotal: 1,
      unreadByNavKey: {},
      unreadByTab: {},
      events: [event],
      unreadIds: new Set([event.id]),
      denied: false,
      markRead: vi.fn(),
      markAllRead,
    }}>
      <NotificationsMenu />
    </NotificationsContext.Provider>,
  );

  await user.click(await screen.findByRole("button", { name: "Notifications, 1 unread" }));
  expect(await screen.findByText("Latest account activity")).toBeVisible();
  expect(screen.getByText("1 unread")).toBeVisible();
  expect(screen.getByText("Customers")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Mark all read" }));
  expect(markAllRead).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(screen.queryByRole("menuitem", { name: /Test Staff/ })).toBeNull());

  await user.click(await screen.findByRole("button", { name: "Notifications, 1 unread" }));
  await user.click(await screen.findByRole("link", { name: "View all activity" }));
  await waitFor(() => expect(screen.queryByRole("menuitem", { name: /Test Staff/ })).toBeNull());

  cleanup();
  renderWithApi(
    <NotificationsContext.Provider value={{
      unreadTotal: 0,
      unreadByNavKey: {},
      unreadByTab: {},
      events: [],
      unreadIds: new Set(),
      denied: false,
      markRead: vi.fn(),
      markAllRead,
    }}>
      <NotificationsMenu />
    </NotificationsContext.Provider>,
  );
  await user.click(await screen.findByRole("button", { name: "Notifications, none unread" }));
  expect(await screen.findByText("New activity will show up here.")).toBeVisible();
  expect(screen.getByRole("button", { name: "Mark all read" })).toBeDisabled();
});
