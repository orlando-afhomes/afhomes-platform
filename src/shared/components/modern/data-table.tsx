"use client";

import { useMemo, useState, type KeyboardEvent, type ReactNode } from "react";
import {
  flexRender,
  getCoreRowModel,
  getPaginationRowModel,
  useReactTable,
  type Cell,
  type CellContext,
  type ColumnDef,
} from "@tanstack/react-table";
import { EMPTY, displayValue } from "@/shared/lib/empty-value";
import { sortForTable, type TableOrder } from "@/shared/lib/table-order";
import { Pagination } from "./pagination";
import { Skeleton } from "@/shared/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import { Checkbox } from "@/shared/ui/checkbox";
import { isRowControlClick } from "./clickable-row";
import { cn } from "@/shared/lib/utils";

/** Optional per-column presentation set through `columnDef.meta`. */
export type DataTableColumnMeta = {
  /** Extra classes for the header and cells, e.g. hide a column on narrow screens. */
  className?: string;
};

/** Every table shows this many rows per page. */
export const TABLE_PAGE_SIZE = 10;

/**
 * Most data columns a table may show (owner ruling 2026-11-15). The row menu
 * (the `rowActions` column, or a column with id "actions") does not count;
 * everything else belongs in the details view that opens from the row.
 */
export const MAX_DATA_COLUMNS = 5;

const columnClass = (meta: unknown) => (meta as DataTableColumnMeta | undefined)?.className;

/**
 * Renders a cell and shows the em dash when it produces nothing (null,
 * undefined, empty or blank text). Real elements and numbers, including 0,
 * are left alone. Function cells run inside this component, so they keep
 * hook and state support just as with flexRender.
 */
function CellContent<T>({ cell }: { cell: Cell<T, unknown> }) {
  const render = cell.column.columnDef.cell;
  const context = cell.getContext();
  if (typeof render !== "function") return <>{flexRender(render, context)}</>;
  const content = (render as (props: CellContext<T, unknown>) => ReactNode)(context);
  return <>{typeof content === "string" ? displayValue(content) : (content ?? EMPTY)}</>;
}

/**
 * Directory table for migrated screens (TanStack Table v8 + shadcn Table).
 * Sorting and filtering stay with the caller (data arrives already ordered
 * and filtered), so repository-backed behavior is unchanged; this component
 * owns column rendering, client pagination, loading, and empty states. Rows
 * keep `data-row-key`, and row clicks ignore clicks from controls in the row.
 *
 * Callers must memoize `columns` and `data`: TanStack renders cell functions
 * as components, so a new columns array on every render remounts every cell,
 * losing state such as an open row dialog.
 */
export function DataTable<T>({
  data,
  columns,
  getRowId,
  emptyText,
  loading = false,
  serverPagination,
  onRowOpen,
  caption,
  rowActions,
  rowHasActions,
  getRowLabel,
  isRowUnread,
  showAllRows = false,
  orderBy,
  selection,
}: {
  data: T[];
  columns: ColumnDef<T, unknown>[];
  getRowId: (row: T) => string;
  emptyText: string;
  loading?: boolean;
  /** For server-paged data (1-based `page`): `data` is already the current page and `total` the full count. */
  serverPagination?: {
    page: number;
    pageSize: number;
    total: number;
    onPageChange: (page: number) => void;
  };
  /** Opens the record when anywhere on the row is clicked, or Enter/Space is pressed on a focused row. */
  onRowOpen?: (row: T) => void;
  /** Accessible table name. */
  caption?: string;
  /** Renders a trailing Actions column (usually a `RowActionsMenu`) for every row. */
  rowActions?: (row: T) => ReactNode;
  /** Says whether a row has any action to show; a row without one shows no unread badge (owner decision, 2026-12-13). */
  rowHasActions?: (row: T) => boolean;
  /** Names a row for assistive tech, e.g. "Open Maria Santos". */
  getRowLabel?: (row: T) => string;
  /** Adds an accessible unread indicator without changing the row's behavior. */
  /** `markRead`, when given, runs as the row is opened or its actions are used (owner decision, 2026-12-13). */
  isRowUnread?: ((row: T) => boolean) & { markRead?: (row: T) => void };
  /** Shows every row on one page with no pager (used while printing a report). */
  showAllRows?: boolean;
  /** Newest record first, with attention rows ahead on the same date. Keep the object module-level so memoization holds. */
  orderBy?: TableOrder<T>;
  /** Adds a leading tick column. Callers own the selected ids and act on them in a bulk bar. */
  selection?: { selected: ReadonlySet<string>; onChange: (next: Set<string>) => void; selectable?: (row: T) => boolean };
}) {
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: TABLE_PAGE_SIZE });
  const orderedRows = useMemo(() => sortForTable(data, orderBy), [data, orderBy]);
  // TanStack Table returns functions that React Compiler cannot memoize safely.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data: orderedRows,
    columns,
    getRowId,
    state: serverPagination ? undefined : { pagination: showAllRows ? { pageIndex: 0, pageSize: Math.max(data.length, 1) } : pagination },
    onPaginationChange: serverPagination ? undefined : setPagination,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: serverPagination ? undefined : getPaginationRowModel(),
  });
  // Test-only guard: every table rendered in the test suite enforces the
  // 5-column rule. Production never throws.
  if (process.env.NODE_ENV === "test") {
    const dataColumns = table.getAllLeafColumns().filter((column) => column.id !== "actions").length;
    if (dataColumns > MAX_DATA_COLUMNS) {
      throw new Error(`DataTable "${caption ?? "(no caption)"}" has ${dataColumns} data columns; the limit is ${MAX_DATA_COLUMNS}. Move the rest to the record details.`);
    }
  }
  const rows = table.getRowModel().rows;
  const columnCount = columns.length + (rowActions ? 1 : 0) + (selection ? 1 : 0);
  const selectableRows = selection?.selectable ? rows.filter((row) => selection.selectable!(row.original)) : rows;
  const allOnPageSelected = selectableRows.length > 0 && selectableRows.every((row) => selection?.selected.has(row.id));
  const togglePage = (checked: boolean) => {
    if (!selection) return;
    const next = new Set(selection.selected);
    for (const row of selectableRows) {
      if (checked) next.add(row.id);
      else next.delete(row.id);
    }
    selection.onChange(next);
  };
  const toggleRow = (id: string, checked: boolean) => {
    if (!selection) return;
    const next = new Set(selection.selected);
    if (checked) next.add(id);
    else next.delete(id);
    selection.onChange(next);
  };
  const footer = serverPagination ?? {
    page: pagination.pageIndex + 1,
    pageSize: pagination.pageSize,
    total: orderedRows.length,
    onPageChange: (page: number) => table.setPageIndex(page - 1),
  };

  return (
    <div className="tw:flex tw:flex-col">
      <div className="tw:overflow-hidden tw:rounded-2xl tw:border tw:border-border tw:bg-card tw:shadow-(--shadow-soft)">
        <Table aria-label={caption} aria-busy={loading || undefined}>
          <TableHeader>
            {table.getHeaderGroups().map((group) => (
              <TableRow key={group.id} className="tw:bg-(--color-bg-surface) tw:hover:bg-(--color-bg-surface)">
                {selection ? (
                  <TableHead className="tw:h-11 tw:w-12 tw:px-3">
                    <Checkbox
                      checked={allOnPageSelected}
                      disabled={selectableRows.length === 0}
                      onCheckedChange={(checked) => togglePage(checked === true)}
                      aria-label={allOnPageSelected ? "Clear selected rows on this page" : "Select every selectable row on this page"}
                    />
                  </TableHead>
                ) : null}
                {group.headers.map((header) => (
                  <TableHead
                    key={header.id}
                    className={cn("tw:h-11 tw:px-3 tw:font-semibold tw:text-foreground", header.column.id === "actions" && "tw:text-right", columnClass(header.column.columnDef.meta))}
                  >
                    {header.isPlaceholder ? null : header.column.id === "actions" ? "Actions" : flexRender(header.column.columnDef.header, header.getContext())}
                  </TableHead>
                ))}
                {rowActions ? (
                  <TableHead className="tw:h-11 tw:w-16 tw:px-3 tw:text-right tw:font-semibold tw:text-foreground">
                    Actions
                  </TableHead>
                ) : null}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {loading ? (
              Array.from({ length: 5 }, (_, index) => (
                <TableRow key={`loading-${index}`}>
                  {selection ? <TableCell className="tw:px-3 tw:py-3.5"><Skeleton className="tw:size-4" /></TableCell> : null}
                  {columns.map((column, columnIndex) => (
                    <TableCell key={`${index}-${columnIndex}`} className={cn("tw:px-3 tw:py-3.5", columnClass(column.meta))}>
                      <Skeleton className={cn("tw:h-4", columnIndex === 0 ? "tw:w-3/5" : index % 2 ? "tw:w-2/3" : "tw:w-1/2")} />
                    </TableCell>
                  ))}
                  {rowActions ? (
                    <TableCell className="tw:px-3 tw:py-3.5">
                      <Skeleton className="tw:ml-auto tw:size-8" />
                    </TableCell>
                  ) : null}
                </TableRow>
              ))
            ) : rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={columnCount} className="tw:px-3 tw:py-10 tw:text-center tw:text-muted-foreground">
                  {emptyText}
                </TableCell>
              </TableRow>
            ) : (
              rows.map((row, index) => {
                // A row with no view action and no row menu shows no unread badge or tint (owner decision, 2026-12-13).
                // A table may keep its menu in its own Actions column; `rowHasActions` alone is then the declaration.
                const hasAction = Boolean(onRowOpen) || (rowHasActions ? rowHasActions(row.original) : Boolean(rowActions));
                const unread = hasAction && Boolean(isRowUnread?.(row.original));
                return (
                <TableRow
                  key={row.id}
                  data-row-key={row.id}
                  tabIndex={onRowOpen ? 0 : undefined}
                  aria-label={onRowOpen ? getRowLabel?.(row.original) : undefined}
                  aria-description={unread ? "Unread" : undefined}
                  data-unread={unread || undefined}
                  className={cn(
                    // Hover tint is the brand-soft green, clearly different from the even-row stripe.
                    "tw:even:bg-(--color-bg-subtle) tw:hover:bg-(--color-brand-soft) tw:[&_a:hover]:no-underline",
                    unread && "tw:bg-(--color-bg-unread) tw:even:bg-(--color-bg-unread) tw:hover:bg-(--color-bg-unread)",
                    onRowOpen ? "tw:cursor-pointer tw:outline-none tw:focus-visible:bg-(--color-brand-soft) tw:focus-visible:ring-2 tw:focus-visible:ring-inset tw:focus-visible:ring-ring/50" : undefined,
                  )}
                  onClick={
                    onRowOpen
                      ? (event) => {
                          if (isRowControlClick(event)) return;
                          isRowUnread?.markRead?.(row.original);
                          onRowOpen(row.original);
                        }
                      : undefined
                  }
                  onKeyDown={
                    onRowOpen
                      ? (event: KeyboardEvent) => {
                          // Only when the row itself has focus, never for keys typed in a control inside it.
                          if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
                            event.preventDefault();
                            isRowUnread?.markRead?.(row.original);
                            onRowOpen(row.original);
                          }
                        }
                      : undefined
                  }
                >
                  {selection ? (
                    <TableCell className="tw:px-3 tw:py-2">
                      {!selection.selectable || selection.selectable(row.original) ? (
                        <Checkbox
                          checked={selection.selected.has(row.id)}
                          onCheckedChange={(checked) => toggleRow(row.id, checked === true)}
                          aria-label={`Select ${getRowLabel?.(row.original) ?? `row ${index + 1}`}`}
                        />
                      ) : null}
                    </TableCell>
                  ) : null}
                  {row.getVisibleCells().map((cell, cellIndex) => (
                    <TableCell key={cell.id} className={cn("tw:px-3 tw:py-2", columnClass(cell.column.columnDef.meta))} onClickCapture={cell.column.id === "actions" ? () => isRowUnread?.markRead?.(row.original) : undefined}>
                      {isRowUnread && hasAction && cellIndex === 0 ? (
                        <div className="tw:relative tw:pl-5">
                          {unread ? <span data-unread-dot aria-hidden="true" className="tw:absolute tw:top-1/2 tw:left-0 tw:size-2.5 tw:-translate-y-1/2 tw:rounded-full tw:bg-destructive" /> : null}
                          <CellContent cell={cell} />
                        </div>
                      ) : <CellContent cell={cell} /> }
                    </TableCell>
                  ))}
                  {rowActions ? <TableCell className="tw:px-3 tw:py-2 tw:text-right" onClickCapture={() => isRowUnread?.markRead?.(row.original)}>{rowActions(row.original)}</TableCell> : null}
                </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
        {!loading && !showAllRows && footer.total > 0 ? <Pagination {...footer} /> : null}
      </div>
    </div>
  );
}

export type { ColumnDef };
