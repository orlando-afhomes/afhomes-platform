import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { downloadCsv, downloadXlsx } from "@/shared/lib/spreadsheet";
import { DropdownMenuItem } from "@/shared/ui/dropdown-menu";
import { recordKey } from "@/modules/notifications/unread";
import { NotificationsContext } from "@/shared/providers/notifications-provider";
import { renderWithApi } from "@/test/api-harness";
import { createReportPdf, downloadReportPdf } from "../documents/report-output";
import { ReportExport, ReportTable, plainReportRange } from "./report-shell";

vi.mock("@/shared/lib/spreadsheet", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/shared/lib/spreadsheet")>();
  return { ...actual, downloadCsv: vi.fn(), downloadXlsx: vi.fn() };
});

vi.mock("../documents/report-output", () => ({
  createReportPdf: vi.fn(async () => new Blob()),
  downloadReportPdf: vi.fn(),
  ReportPdfPreview: () => null,
}));

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
});

describe("ReportExport totals", () => {
  const totals = [{ label: "Period Sales", value: "₱312,000.00", detail: "1 closed deal in period" }];

  function renderExport() {
    renderWithApi(
      <ReportExport
        report="Sales Performance"
        fileName="sales-performance"
        columns={[{ header: "Customer", value: (row: string) => row }]}
        rows={["Ana"]}
        range={null}
        totals={totals}
      />,
    );
    return userEvent.setup();
  }

  it("writes the totals to CSV, Excel and PDF, and the totals only once", async () => {
    const user = renderExport();
    await user.click(screen.getByRole("button", { name: /Export/ }));
    await user.click(await screen.findByRole("menuitem", { name: "CSV" }));
    await waitFor(() => expect(downloadCsv).toHaveBeenCalledTimes(1));
    expect(vi.mocked(downloadCsv).mock.calls[0][1]).toEqual([
      ["Measure", "Value", "Detail"],
      ["Period Sales", "₱312,000.00", "1 closed deal in period"],
      [],
      ["Customer"],
      ["Ana"],
    ]);

    await user.click(screen.getByRole("button", { name: /Export/ }));
    await user.click(await screen.findByRole("menuitem", { name: "Excel" }));
    await waitFor(() => expect(downloadXlsx).toHaveBeenCalledTimes(1));
    expect(vi.mocked(downloadXlsx).mock.calls[0][1]).toEqual([
      { name: "Summary", rows: [["Measure", "Value", "Detail"], ["Period Sales", "₱312,000.00", "1 closed deal in period"]] },
      { name: "Sales Performance", rows: [["Customer"], ["Ana"]] },
    ]);

    await user.click(screen.getByRole("button", { name: /Export/ }));
    await user.click(await screen.findByRole("menuitem", { name: "Download PDF" }));
    await waitFor(() => expect(createReportPdf).toHaveBeenCalledWith(expect.objectContaining({
      title: "Sales Performance",
      totals,
    })));
    expect(downloadReportPdf).toHaveBeenCalledTimes(1);
  });

  it("keeps the plain table when the report has no totals", async () => {
    renderWithApi(
      <ReportExport
        report="Sales Performance"
        fileName="sales-performance"
        columns={[{ header: "Customer", value: (row: string) => row }]}
        rows={["Ana"]}
        range={null}
      />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /Export/ }));
    await user.click(await screen.findByRole("menuitem", { name: "CSV" }));
    await waitFor(() => expect(downloadCsv).toHaveBeenCalledTimes(1));
    expect(vi.mocked(downloadCsv).mock.calls[0][1]).toEqual([["Customer"], ["Ana"]]);
  });
});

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

describe("ReportExport graphs", () => {
  const data = { format: "count" as const, categoryLabel: "Team", categories: [{ key: "a", label: "Ana" }], series: [{ key: "r", label: "Reservations", color: "var(--graph-series-1)", values: [1] }] };
  const graphs = [
    { id: "one", title: "Monthly movement", type: "line" as const, data },
    { id: "two", title: "Reservations", type: "pie" as const, data },
  ];
  const open = async () => {
    renderWithApi(<ReportExport report="Teams" fileName="teams" columns={[{ header: "Team", value: (row: string) => row }]} rows={["Ana"]} range={null} graphs={graphs} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /Export/ }));
    await user.click(await screen.findByRole("menuitem", { name: "Download PDF" }));
    return user;
  };
  const sent = () => vi.mocked(createReportPdf).mock.calls[0][0].graphs?.map((graph) => graph.title);

  it("asks which graphs to include, all ticked and switched on at first", async () => {
    const user = await open();
    await user.click(await screen.findByRole("checkbox", { name: "Monthly movement" }));
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await waitFor(() => expect(createReportPdf).toHaveBeenCalledTimes(1));
    expect(sent()).toEqual(["Reservations"]);
  });

  it("leaves every graph out when Include graphs is off", async () => {
    const user = await open();
    await user.click(await screen.findByRole("switch", { name: "Include graphs" }));
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await waitFor(() => expect(createReportPdf).toHaveBeenCalledTimes(1));
    expect(sent()).toBeUndefined();
  });
});
