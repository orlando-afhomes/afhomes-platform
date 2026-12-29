"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, FileText } from "lucide-react";
import type { ExtraYearsPreviewRow } from "@/data/contracts/vip-requests";
import { formatDate } from "@/shared/lib/format-date";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";

type SortKey = "name" | "level" | "from" | "to";
const HEADS: { key: SortKey; label: string }[] = [{ key: "name", label: "Cardholder" }, { key: "level", label: "Level" }, { key: "from", label: "Current End" }, { key: "to", label: "New End" }];

/** Old and new end date of every card the extra years would touch; starts A to Z and re-sorts by any column. */
export function YearsPreview({ rows, levels, emptyText }: { rows: ExtraYearsPreviewRow[] | null; levels: string[]; emptyText: string }) {
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "name", dir: 1 });
  const skipped = rows?.filter((row) => row.skipped).length ?? 0;
  // Level follows the card levels' own order (lowest first), not the alphabet; dates are ISO text.
  const value = (row: ExtraYearsPreviewRow) => sort.key === "name" ? row.customerName : sort.key === "level" ? String(levels.indexOf(row.level)).padStart(3, "0") : row[sort.key] ?? "";
  const sorted = [...(rows ?? [])].sort((a, b) => sort.dir * value(a).localeCompare(value(b)) || a.customerName.localeCompare(b.customerName));

  return (
    <section aria-label="Preview" className="tw:flex tw:min-w-0 tw:flex-col tw:gap-3">
      <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2">
        <h3 className="tw:m-0 tw:text-base tw:font-semibold">Preview</h3>
        {rows ? (
          <p role="status" className="tw:m-0 tw:flex tw:gap-2 tw:text-xs tw:font-semibold">
            <span className="tw:rounded-full tw:bg-primary/10 tw:px-2.5 tw:py-1 tw:text-primary">{rows.length - skipped} Will Change</span>
            <span className="tw:rounded-full tw:bg-muted tw:px-2.5 tw:py-1 tw:text-muted-foreground">{skipped} Skipped</span>
          </p>
        ) : null}
      </div>
      {sorted.length ? (
        <div className="tw:md:max-h-[55dvh] tw:md:overflow-y-auto">
          <Table>
            <TableHeader>
              <TableRow>
                {HEADS.map((head) => {
                  const active = sort.key === head.key;
                  const Icon = !active ? ArrowUpDown : sort.dir === 1 ? ArrowUp : ArrowDown;
                  return (
                    <TableHead key={head.key} aria-sort={!active ? "none" : sort.dir === 1 ? "ascending" : "descending"}>
                      <button type="button" className="tw:flex tw:min-h-9 tw:items-center tw:gap-1 tw:whitespace-nowrap tw:font-semibold"
                        onClick={() => setSort({ key: head.key, dir: active && sort.dir === 1 ? -1 : 1 })}>
                        {head.label}<Icon aria-hidden="true" className="tw:size-3.5" />
                      </button>
                    </TableHead>
                  );
                })}
              </TableRow>
            </TableHeader>
            <TableBody>
              {sorted.map((row) => (
                <TableRow key={row.membershipId}>
                  <TableCell className="tw:font-semibold">{row.customerName}</TableCell>
                  <TableCell>{row.level}</TableCell>
                  <TableCell className="tw:text-muted-foreground">{row.from ? formatDate(row.from) : "Not Claimed"}</TableCell>
                  <TableCell className={row.skipped ? "tw:text-muted-foreground" : "tw:font-semibold tw:text-primary"}>
                    {row.skipped ?? (row.to ? formatDate(row.to) : "Added When Claimed")}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        <div className="tw:flex tw:min-h-48 tw:flex-1 tw:flex-col tw:items-center tw:justify-center tw:gap-2 tw:rounded-xl tw:border tw:border-dashed tw:border-border tw:bg-muted/20 tw:p-6 tw:text-center">
          <FileText aria-hidden="true" className="tw:size-8 tw:text-primary" />
          <p className="tw:m-0 tw:text-sm tw:font-semibold">No Preview Yet</p>
          <p className="tw:m-0 tw:text-sm tw:text-muted-foreground">{emptyText}</p>
        </div>
      )}
    </section>
  );
}
