import { cleanup, screen } from "@testing-library/react";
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
