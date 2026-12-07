import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CUSTOMER_IMPORT_COLUMNS } from "@/modules/customers/import";
import { downloadXlsx } from "@/shared/lib/spreadsheet";
import { json, renderWithApi } from "@/test/api-harness";
import { CustomerGrowthReportPanel } from "./customer-growth-report-page";

vi.mock("@/shared/lib/spreadsheet", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/shared/lib/spreadsheet")>();
  return { ...actual, downloadXlsx: vi.fn(), downloadCsv: vi.fn() };
});

const customer = {
  id: "cust-1",
  customerNumber: "C-001",
  firstName: "Ana",
  middleName: "Reyes",
  lastName: "Santos",
  suffix: null,
  displayName: "Ana Santos",
  status: "draft",
  vipPlan: "B1",
  paymentSchemeId: "scheme-1",
  contractClassification: "S",
  acquisitionChannel: "Walk-In",
  createdAt: "2026-12-01T00:00:00.000Z",
  submittedAt: null,
  restricted: false,
};

const older = { ...customer, id: "cust-3", customerNumber: "C-003", firstName: "Old", middleName: "Record", lastName: "Customer", displayName: "Old Customer", createdAt: "2020-01-15T00:00:00.000Z" };

const restricted = { ...customer, id: "cust-2", customerNumber: "C-002", displayName: "Restricted Customer", restricted: true };

function renderReport(identityId: string, exportBodies: unknown[] = []) {
  return renderWithApi(<CustomerGrowthReportPanel />, identityId, (url, init) => {
    if (url.pathname === "/api/v1/customers" && init?.method !== "POST") {
      return json({ items: [customer, older, restricted], nextCursor: null });
    }
    if (url.pathname === "/api/v1/payment-schemes") {
      return json({ items: [{ id: "scheme-1", label: "4-Month Installment" }] });
    }
    if (url.pathname === "/api/v1/customers/export" && init?.method === "POST") {
      exportBodies.push(JSON.parse(String(init.body)));
      return json({ items: [customer, older, restricted] });
    }
    return undefined;
  });
}

async function openExportMenu() {
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: /Export/ }));
  return user;
}

afterEach(cleanup);

beforeEach(() => {
  vi.mocked(downloadXlsx).mockClear();
});

describe("Customer Growth full customer export", () => {
  it("shows the full-data items to a Super Administrator", async () => {
    renderReport("dev-super-admin");
    await openExportMenu();

    expect(await screen.findByRole("menuitem", { name: "Full customer data — Excel" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Full customer data — CSV" })).toBeInTheDocument();
    expect(screen.getByText("All fields, import format, up to 5,000 rows. Ignores the date range.")).toBeInTheDocument();
  });

  it("hides the full-data items from a Reports-only role", async () => {
    renderReport("dev-finance");
    await openExportMenu();

    expect(await screen.findByRole("menuitem", { name: "Excel" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Full customer data — Excel" })).toBeNull();
    expect(screen.queryByText("All fields, import format, up to 5,000 rows. Ignores the date range.")).toBeNull();
  });

  it("exports the import columns and status when Full Excel is chosen", async () => {
    const exportBodies: unknown[] = [];
    renderReport("dev-super-admin", exportBodies);
    const user = await openExportMenu();
    await user.click(await screen.findByRole("menuitem", { name: "Full customer data — Excel" }));

    await waitFor(() => expect(downloadXlsx).toHaveBeenCalledTimes(1));
    // The date range does not apply: the customer created in 2020 is named too. Restricted records never are.
    expect(exportBodies).toEqual([{ format: "xlsx", count: 2, ids: ["cust-1", "cust-3"] }]);
    const [fileName, sheets] = vi.mocked(downloadXlsx).mock.calls[0];
    expect(fileName).toMatch(/^customers-full-\d{4}-\d{2}-\d{2}\.xlsx$/);
    const rows = (sheets as Array<{ rows: string[][] }>)[0].rows;
    expect(rows[0]).toEqual([...CUSTOMER_IMPORT_COLUMNS, "Status"]);
    expect(rows.slice(1).map((row) => row.slice(0, 4))).toEqual([["C-001", "Ana", "Reyes", "Santos"], ["C-003", "Old", "Record", "Customer"]]);
  });
});
