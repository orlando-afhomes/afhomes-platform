import type { ReactNode } from "react";
import { Check, type LucideIcon } from "lucide-react";
import { ToneBadge } from "@/shared/components/modern/status-badge";
import { formatDate } from "@/shared/lib/format-date";
import { cn } from "@/shared/lib/utils";

/** One detail: a small icon and label, with the value lined up under the label text. */
export function Fact({ icon: Icon, term, children }: { icon: LucideIcon; term: string; children: ReactNode }) {
  return (
    <div className="tw:border-t tw:border-border tw:px-4 tw:py-3 tw:first:border-t-0">
      <dt className="tw:flex tw:items-center tw:gap-1.5 tw:text-xs tw:font-medium tw:text-muted-foreground">
        <Icon aria-hidden="true" className="tw:size-3.5 tw:shrink-0" />
        {term}
      </dt>
      <dd className="tw:m-0 tw:mt-0.5 tw:pl-5 tw:text-sm tw:font-semibold tw:wrap-break-word tw:text-foreground tw:tabular-nums">{children}</dd>
    </div>
  );
}

/** A titled box of details, with an optional status on the right of its heading. */
export function InfoBox({ label, icon: Icon, badge, children }: { label: string; icon: LucideIcon; badge?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={label} className="tw:flex tw:min-w-0 tw:flex-col tw:overflow-hidden tw:rounded-xl tw:border tw:border-border">
      <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2 tw:border-b tw:border-border tw:bg-(--color-brand-soft) tw:px-4 tw:py-3 tw:text-(--color-brand-primary)">
        <h3 className="tw:m-0 tw:flex tw:items-center tw:gap-2 tw:text-sm tw:font-bold">
          <Icon aria-hidden="true" className="tw:size-4 tw:shrink-0" />
          {label}
        </h3>
        {badge}
      </div>
      {children}
    </section>
  );
}

/** One numbered step of a progress row. `badge` replaces Done/Pending when the record has its own state to show. */
export function ProgressStep({ number, title, done, date, badge, last }: { number: number; title: string; done: boolean; date?: string | null; badge?: ReactNode; last?: boolean }) {
  return (
    <li className="tw:flex tw:min-w-0 tw:flex-col tw:gap-2">
      <span aria-hidden="true" className="tw:flex tw:items-center tw:gap-2">
        <span className={cn("tw:flex tw:size-7 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-full tw:border-2", done ? "tw:border-success tw:bg-success tw:text-white" : "tw:border-border tw:bg-card")}>
          {done ? <Check className="tw:size-4" strokeWidth={3} /> : null}
        </span>
        <span className={cn("tw:hidden tw:h-0.5 tw:flex-1 tw:sm:block", done ? "tw:bg-success" : "tw:bg-border", last && "tw:invisible")} />
      </span>
      <span className="tw:text-xs tw:text-muted-foreground">Step {number}</span>
      <span className="tw:text-sm tw:font-semibold tw:text-foreground">{title}</span>
      <span className="tw:flex tw:flex-wrap tw:items-center tw:gap-2 tw:text-xs tw:text-muted-foreground">
        {badge ?? <ToneBadge tone={done ? "success" : "warning"}>{done ? "Done" : "Pending"}</ToneBadge>}
        {done && date ? <span>{formatDate(date)}</span> : null}
      </span>
    </li>
  );
}
