import { cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { DropdownMenuItem } from "@/shared/ui/dropdown-menu";
import { recordKey } from "@/modules/notifications/unread";
import { NotificationsContext } from "@/shared/providers/notifications-provider";
import { renderWithApi } from "@/test/api-harness";
import { ReportExport, ReportTable, plainReportRange } from "./report-shell";

afterEach(cleanup);

describe("ReportExport", () => {
  it("renders extra items under a separator in the export menu", async () => {
    renderWithApi(
      <ReportExport
        report="Test Report"
        fileName="test-report"
        columns={[{ header: "Name", value: (row: string) => row }]}
        rows={["one"]}
        range={null}
        extraItems={<DropdownMenuItem>Full data</DropdownMenuItem>}
      />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /Export/ }));

    expect(await screen.findByRole("menuitem", { name: "Full data" })).toBeInTheDocument();
    expect(document.querySelector('[data-slot="dropdown-menu-separator"]')).not.toBeNull();
  });
});

describe("ReportTable", () => {
  it("marks and reads only the opened report row by its audit ID, not its table key", async () => {
    const read = new Set<string>();
    renderWithApi(
      <NotificationsContext.Provider value={{
        unreadTotal: 3,
        unreadByNavKey: {},
        unreadByTab: {},
        events: [],
        unreadIds: new Set(["sale-event", "other-sale-event", "payment-event"]),
        unreadRecords: new Map([
          [recordKey("sale", "first"), ["sale-event"]],
          [recordKey("sale", "second"), ["other-sale-event"]],
          [recordKey("payment", "unrelated"), ["payment-event"]],
        ]),
        recordFeedReady: true,
        denied: false,
        markRead: (id) => { read.add(id); },
        markRecordsRead: (ids) => { for (const id of ids) read.add(id); },
        markAllRead: () => {},
      }}>
        <ReportTable
          report="Sales Performance"
          fileName="sales-performance"
          range={null}
          columns={[{ header: "Customer", value: (row) => row.name }]}
          rows={[{ id: "first", name: "First" }, { id: "second", name: "Second" }, { id: "unrelated", name: "Third" }]}
          getRowId={(row) => `VIP-${row.id}`}
          unreadRecordType="sale"
          getUnreadRecordId={(row) => row.id}
          emptyText="No sales match."
        />
      </NotificationsContext.Provider>,
    );
    const first = screen.getByRole("row", { name: "Open details of First" });
    expect(first).toHaveAccessibleDescription("Unread");
    expect(screen.getByRole("row", { name: "Open details of Third" })).not.toHaveAccessibleDescription("Unread");
    expect(read.size).toBe(0);

    await userEvent.click(first);
    expect(await screen.findByRole("dialog", { name: "First" })).toBeInTheDocument();
    expect([...read]).toEqual(["sale-event"]);
  });
});

describe("plainReportRange", () => {
  it("keeps only the From and To dates out of the full report range", () => {
    const range = {
      from: "2026-01-01",
      to: "2026-01-28",
      dateFields: <span>date fields</span>,
      inRange: () => true,
      setDates: () => undefined,
    };
    expect(plainReportRange(range)).toEqual({ from: "2026-01-01", to: "2026-01-28" });
    expect(plainReportRange(null)).toBeNull();
  });
});
