import type { ReactNode } from "react";

/** Every button in the list is the same size, so the right edge stays straight. */
export const ACCREDITATION_ROW_BUTTON = "tw:h-11 tw:w-full tw:px-3 tw:sm:h-10 tw:sm:w-40";

/** The Accreditation card's actions: one line each, with a short explanation. Hidden when the viewer has none. */
export function AccreditationActionList({ children }: { children: ReactNode }) {
  return (
    <div role="group" aria-label="Accreditation actions" className="tw:mt-6 tw:rounded-xl tw:border tw:border-border tw:bg-background tw:px-4 tw:empty:hidden">
      {children}
    </div>
  );
}

export function AccreditationActionRow({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <div className="tw:flex tw:flex-col tw:gap-2 tw:sm:flex-row tw:sm:items-center tw:sm:justify-between tw:sm:gap-4 tw:border-t tw:border-border tw:py-3 tw:first:border-t-0">
      <div className="tw:min-w-0">
        <p className="tw:text-sm tw:font-semibold tw:text-foreground">{title}</p>
        <p className="tw:text-sm tw:text-muted-foreground">{description}</p>
      </div>
      {children}
    </div>
  );
}
