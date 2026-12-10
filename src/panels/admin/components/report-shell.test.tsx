import { cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { DropdownMenuItem } from "@/shared/ui/dropdown-menu";
import { renderWithApi } from "@/test/api-harness";
import { ReportExport, plainReportRange } from "./report-shell";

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
