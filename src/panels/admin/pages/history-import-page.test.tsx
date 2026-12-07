import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { ReceiptImportBatch } from "@/modules/imports/receipt-import";
import { json, renderWithApi } from "@/test/api-harness";
import { HistoryImportPanel } from "./history-import-page";

afterEach(cleanup);

const batch: ReceiptImportBatch = {
  id: "batch-1",
  fileName: "qa-receipts.xlsx",
  createdAt: "2026-12-06",
  createdBy: "dev-admin",
  status: "pending_signoff",
  totalRows: 2,
  receipts: [],
  skipped: [],
  decidedBy: null,
  decidedAt: null,
  decisionReason: null,
  selfSignedOff: false,
};

function renderPanel(batches: ReceiptImportBatch[], identityId = "dev-super-admin") {
  return renderWithApi(<HistoryImportPanel />, identityId, (url) => {
    if (url.pathname === "/api/v1/history-import") return json({ items: batches });
    if (url.pathname === "/api/v1/payments") return json({ items: [], nextCursor: null });
    return undefined;
  });
}

describe("receipt history import panel", () => {
  it("shows the import steps, one Export, and the empty state when there are no batches", async () => {
    renderPanel([]);

    expect(await screen.findByRole("heading", { name: /Get the Template/ })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Upload and Review/ })).toBeInTheDocument();
    expect(screen.getByText("Drag and drop your file here")).toBeInTheDocument();
    expect(await screen.findByText("No receipt history yet")).toBeInTheDocument();
    expect(screen.getByText("Upload a receipt file above to create the first batch. It counts only after an Administrator confirms it.")).toBeInTheDocument();
    const exports = screen.getAllByRole("button", { name: /Export/i });
    expect(exports).toHaveLength(1);
    expect(exports[0]).toBeDisabled();
  });

  it("shows the batch row and no empty state when a batch exists", async () => {
    renderPanel([batch]);

    expect(await screen.findByText("batch-1")).toBeInTheDocument();
    expect(screen.getByText("Waiting for confirmation")).toBeInTheDocument();
    expect(screen.queryByText("No receipt history yet")).toBeNull();
    expect(screen.getByRole("button", { name: /Export/i })).toBeEnabled();
  });

  it("shows the Access Restricted note without the manage operation", async () => {
    renderPanel([], "dev-clerk");

    expect(await screen.findByText("Access Restricted")).toBeInTheDocument();
    expect(screen.getByText("Importing old records is limited to the Administrator and the Super Administrator.")).toBeInTheDocument();
    expect(screen.queryByText("No receipt history yet")).toBeNull();
  });
});
