import { CircleCheck, Info, OctagonAlert, TriangleAlert, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/shared/ui/alert";
import { cn } from "@/shared/lib/utils";

/** Read-only term/value rows for details dialogs and profile sections. */
export function DetailList({ children, className }: { children: ReactNode; className?: string }) {
  return <dl className={cn("tw:m-0 tw:flex tw:flex-col", className)}>{children}</dl>;
}

/** Puts a ":" after a side-by-side label with CSS, so the label text itself stays unchanged. */
export const LABEL_COLON = "tw:after:content-[':']";

export function DetailRow({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="tw:flex tw:items-start tw:gap-3 tw:border-b tw:border-border tw:py-2 tw:last:border-b-0">
      <dt className={`tw:w-32 tw:shrink-0 tw:font-medium tw:text-muted-foreground ${LABEL_COLON}`}>{term}</dt>
      <dd className="tw:m-0 tw:min-w-0 tw:flex-1 tw:break-words">{children}</dd>
    </div>
  );
}

export type InfoNoteTone = "info" | "warning" | "success" | "danger";

const NOTE_TONES: Record<InfoNoteTone, { icon: LucideIcon; box: string; badge: string }> = {
  info: {
    icon: Info,
    box: "tw:border-info/25 tw:bg-info/8",
    badge: "tw:bg-info/15 tw:text-info tw:dark:text-[color-mix(in_oklch,var(--info),white_45%)]",
  },
  warning: {
    icon: TriangleAlert,
    box: "tw:border-warning/30 tw:bg-warning/10",
    badge: "tw:bg-warning/15 tw:text-warning tw:dark:text-[color-mix(in_oklch,var(--warning),white_45%)]",
  },
  success: {
    icon: CircleCheck,
    box: "tw:border-success/25 tw:bg-success/8",
    badge: "tw:bg-success/15 tw:text-success tw:dark:text-[color-mix(in_oklch,var(--success),white_45%)]",
  },
  danger: {
    icon: OctagonAlert,
    box: "tw:border-destructive/25 tw:bg-destructive/8",
    badge: "tw:bg-destructive/15 tw:text-destructive",
  },
};

/**
 * Informational policy or restriction message (not an error): a tinted banner with a
 * round icon. `tone` picks the color; it defaults to info.
 */
export function InfoNote({ title, children, tone = "info" }: { title?: string; children: ReactNode; tone?: InfoNoteTone }) {
  const { icon: Icon, box, badge } = NOTE_TONES[tone];
  return (
    <Alert role="note" className={cn("tw:rounded-xl tw:px-4 tw:py-3 tw:shadow-xs", box)}>
      <div className="tw:flex tw:items-start tw:gap-3">
        <span aria-hidden="true" className={cn("tw:flex tw:size-8 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-full", badge)}>
          <Icon className="tw:size-4" />
        </span>
        <div className="tw:flex tw:min-w-0 tw:flex-1 tw:flex-col tw:gap-0.5 tw:pt-0.5">
          {title ? <AlertTitle className="tw:text-sm tw:font-semibold tw:text-foreground">{title}</AlertTitle> : null}
          <AlertDescription>{children}</AlertDescription>
        </div>
      </div>
    </Alert>
  );
}
