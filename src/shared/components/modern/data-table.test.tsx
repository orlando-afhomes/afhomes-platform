import { afterEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { DataTable, MAX_DATA_COLUMNS, type ColumnDef } from "./data-table";

type Row = { id: string };
const columnsOf = (count: number, extra: ColumnDef<Row, unknown>[] = []): ColumnDef<Row, unknown>[] => [
  ...Array.from({ length: count }, (_, index) => ({ id: `c${index}`, header: `Column ${index}`, cell: () => `v${index}` })),
  ...extra,
];
const data: Row[] = [{ id: "r1" }];

afterEach(() => cleanup());

describe("DataTable empty values and rows", () => {
  it("shows an em dash for null, undefined, empty and blank cells but keeps 0 and elements", () => {
    const columns: ColumnDef<Row, unknown>[] = [
      { id: "a", header: "A", cell: () => null },
      { id: "b", header: "B", cell: () => undefined },
      { id: "c", header: "C", cell: () => "" },
      { id: "d", header: "D", cell: () => "  " },
      { id: "e", header: "E", cell: () => 0 },
    ];
    render(<DataTable caption="Empties" data={data} columns={columns} getRowId={(row) => row.id} emptyText="None" />);
    const cells = screen.getAllByRole("cell").map((cell) => cell.textContent);
    expect(cells).toEqual(["—", "—", "—", "—", "0"]);
  });

  it("tints the whole clickable row on hover and opens it on click", () => {
    const onRowOpen = vi.fn();
    render(<DataTable caption="Rows" data={data} columns={columnsOf(1)} getRowId={(row) => row.id} emptyText="None" onRowOpen={onRowOpen} />);
    const row = screen.getAllByRole("row")[1];
    expect(row.className).toContain("tw:hover:bg-(--color-brand-soft)");
    expect(row.className).toContain("tw:cursor-pointer");
    fireEvent.click(row);
    expect(onRowOpen).toHaveBeenCalledWith(data[0]);
  });
});

it("shows the unread badge for a row whose menu lives in its own column", () => {
  const columns = columnsOf(1, [{ id: "actions", header: "Actions", cell: () => <button type="button">Menu</button> }]);
  render(<DataTable caption="Column menu" data={data} columns={columns} getRowId={(row) => row.id} emptyText="None" isRowUnread={() => true} rowHasActions={() => true} />);
  expect(screen.getAllByRole("row")[1]).toHaveAttribute("data-unread", "true");
});

function SelectionHarness() {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const rows = Array.from({ length: 11 }, (_, index) => ({ id: `r${index + 1}` }));
  return (
    <>
      <output aria-label="selected count">{selected.size}</output>
      <DataTable caption="Paged selection" data={rows} columns={columnsOf(1)} getRowId={(row) => row.id} emptyText="None" selection={{ selected, onChange: setSelected }} />
    </>
  );
}

it("labels an unread paginated row without adding a column or turning selection into an open", () => {
  const open = vi.fn();
  render(<DataTable data={Array.from({ length: 11 }, (_, index) => ({ id: `r${index + 1}` }))} columns={columnsOf(1)} getRowId={(row) => row.id} emptyText="None" getRowLabel={(row) => `Open ${row.id}`} onRowOpen={open} isRowUnread={(row) => row.id === "r11"} selection={{ selected: new Set(), onChange: () => {} }} />);
  expect(screen.queryByText("Unread")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Next page" }));
  const row = screen.getByRole("row", { name: "Open r11" });
  expect(row).toHaveAccessibleDescription("Unread");
  expect(row.querySelector('[data-unread-dot]')).toHaveClass("tw:bg-destructive");
  expect(screen.getAllByRole("columnheader")).toHaveLength(2);
  fireEvent.click(screen.getByRole("checkbox", { name: "Select Open r11" }));
  expect(open).not.toHaveBeenCalled();
  fireEvent.keyDown(row, { key: "Enter" });
  expect(open).toHaveBeenCalledWith({ id: "r11" });
});

describe("DataTable selection", () => {
  it("keeps the ticked rows when the table moves to the next page", () => {
    render(<SelectionHarness />);
    fireEvent.click(screen.getByRole("checkbox", { name: /select every selectable row on this page/i }));
    expect(screen.getByLabelText("selected count")).toHaveTextContent("10");

    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(screen.getByLabelText("selected count")).toHaveTextContent("10");

    fireEvent.click(screen.getAllByRole("checkbox")[1]);
    expect(screen.getByLabelText("selected count")).toHaveTextContent("11");
    expect(screen.getAllByRole("checkbox")[0]).toBeChecked();
  });
});

describe("DataTable column limit", () => {  it("renders up to 5 data columns plus the row menu", () => {
    render(<DataTable caption="Fine" data={data} columns={columnsOf(MAX_DATA_COLUMNS)} getRowId={(row) => row.id} emptyText="None" rowActions={() => "menu"} />);
    expect(screen.getAllByRole("columnheader")).toHaveLength(MAX_DATA_COLUMNS + 1);
    expect(screen.getByRole("columnheader", { name: "Actions" })).toHaveTextContent("Actions");
    expect(screen.getByRole("columnheader", { name: "Actions" }).querySelector(".tw\\:sr-only")).toBeNull();
  });

  it("does not count a column with id actions", () => {
    render(<DataTable caption="Fine" data={data} columns={columnsOf(MAX_DATA_COLUMNS, [{ id: "actions", header: "", cell: () => "menu" }])} getRowId={(row) => row.id} emptyText="None" />);
    expect(screen.getAllByRole("columnheader")).toHaveLength(MAX_DATA_COLUMNS + 1);
    expect(screen.getByRole("columnheader", { name: "Actions" })).toHaveTextContent("Actions");
  });

  it("throws in tests, naming the table, when more than 5 data columns are passed", () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() =>
      render(<DataTable caption="Wide table" data={data} columns={columnsOf(MAX_DATA_COLUMNS + 1)} getRowId={(row) => row.id} emptyText="None" />),
    ).toThrow(/DataTable "Wide table" has 6 data columns/);
    quiet.mockRestore();
  });
});
