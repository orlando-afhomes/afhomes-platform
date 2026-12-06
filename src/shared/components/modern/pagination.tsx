"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { cn } from "@/shared/lib/utils";

const NAV_BUTTON = "tw:size-11 tw:shrink-0 tw:rounded-full tw:sm:size-9";

/**
 * Shared table pagination (1-based `page`). A page dropdown on the left and icon-only
 * previous and next buttons on the right. With a single page only "Page 1 of 1" is shown.
 * A screen-reader line announces the current page after every change.
 */
export function Pagination({
  page,
  pageSize,
  total,
  onPageChange,
  className,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  className?: string;
}) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(Math.max(page, 1), pageCount);

  return (
    <div className={cn("tw:flex tw:items-center tw:justify-between tw:gap-3 tw:border-t tw:border-border tw:bg-muted/60 tw:px-4 tw:py-3 tw:sm:px-5 tw:sm:py-2.5", className)}>
      <p className="tw:sr-only" aria-live="polite">
        {total === 0 ? "No results" : `Showing page ${current}/${pageCount}`}
      </p>
      {total === 0 ? (
        <p aria-hidden="true" className="tw:m-0 tw:text-sm tw:text-muted-foreground">
          No results
        </p>
      ) : pageCount > 1 ? (
        <>
          <Select
            value={String(current)}
            onValueChange={(next) => {
              if (!next) return;
              const target = Number(next);
              if (Number.isInteger(target) && target >= 1 && target <= pageCount) onPageChange(target);
            }}
          >
            <SelectTrigger
              size="sm"
              aria-label="Go to page"
              className="tw:min-w-0 tw:gap-2 tw:text-muted-foreground tw:data-[size=sm]:h-11 tw:data-[size=sm]:rounded-full tw:data-[size=sm]:border-border tw:data-[size=sm]:bg-background tw:data-[size=sm]:pr-3 tw:data-[size=sm]:pl-4 tw:data-[size=sm]:hover:border-primary/60 tw:data-[size=sm]:data-popup-open:border-primary tw:data-[size=sm]:data-popup-open:ring-3 tw:data-[size=sm]:data-popup-open:ring-primary/15 tw:sm:data-[size=sm]:h-9"
            >
              <SelectValue>
                Page <strong className="tw:font-semibold tw:text-foreground tw:tabular-nums">{current}</strong> of {pageCount}
              </SelectValue>
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false} className="tw:max-h-72">
              {Array.from({ length: pageCount }, (_, index) => index + 1).map((number) => (
                <SelectItem key={number} value={String(number)} className="tw:min-h-11 tw:sm:min-h-8">
                  Page {number}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <nav aria-label="Pagination" className="tw:flex tw:items-center tw:gap-2">
            <Button size="icon-sm" className={NAV_BUTTON} aria-label="Previous page" disabled={current <= 1} onClick={() => onPageChange(current - 1)}>
              <ChevronLeft aria-hidden="true" />
            </Button>
            <Button size="icon-sm" className={NAV_BUTTON} aria-label="Next page" disabled={current >= pageCount} onClick={() => onPageChange(current + 1)}>
              <ChevronRight aria-hidden="true" />
            </Button>
          </nav>
        </>
      ) : (
        <p aria-hidden="true" className="tw:m-0 tw:text-sm tw:text-muted-foreground">
          Page 1 of 1
        </p>
      )}
    </div>
  );
}
