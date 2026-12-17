"use client";

import type { FormEvent, ReactNode } from "react";
import { Banknote, CircleAlert, IdCard, Paperclip, Trash2 } from "lucide-react";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { Money } from "@/shared/components/modern/money";
import { humanize } from "@/shared/lib/humanize";
import { DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import type { PurgePreview } from "@/modules/data-cleanup/types";

/** Shared frame for permanent-delete dialogs: fixed header and footer around one scrollable body. */
export function PurgeDialogFrame({
  title,
  description,
  onSubmit,
  footer,
  children,
}: {
  title: string;
  description: string;
  onSubmit?: (event: FormEvent<HTMLFormElement>) => void;
  footer: ReactNode;
  children: ReactNode;
}) {
  const body = (
    <>
      <DialogHeader className="tw:gap-0 tw:border-b tw:border-border tw:pt-5 tw:pr-12 tw:pb-4 tw:pl-5">
        <div className="tw:flex tw:items-start tw:gap-3">
          <span
            aria-hidden="true"
            className="tw:flex tw:size-10 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-full tw:bg-destructive/10 tw:text-destructive"
          >
            <Trash2 className="tw:size-5" />
          </span>
          <div className="tw:flex tw:min-w-0 tw:flex-1 tw:flex-col tw:gap-1">
            <DialogTitle className="tw:text-lg tw:leading-snug tw:font-semibold">{title}</DialogTitle>
            <DialogDescription className="tw:leading-relaxed">{description}</DialogDescription>
          </div>
        </div>
      </DialogHeader>
      <div className="tw:min-h-0 tw:flex-1 tw:overflow-y-auto tw:px-5 tw:py-5">{children}</div>
      <DialogFooter className="tw:mx-0 tw:mb-0 tw:rounded-b-xl tw:border-t tw:border-border tw:bg-muted/50 tw:px-5 tw:py-3.5">
        {footer}
      </DialogFooter>
    </>
  );

  return (
    <DialogContent className="tw:flex tw:max-h-[calc(100dvh-2rem)] tw:flex-col tw:gap-0 tw:overflow-hidden tw:p-0 tw:sm:max-w-xl">
      {onSubmit ? (
        <form onSubmit={onSubmit} noValidate className="tw:flex tw:min-h-0 tw:flex-1 tw:flex-col">
          {body}
        </form>
      ) : (
        <div className="tw:flex tw:min-h-0 tw:flex-1 tw:flex-col">{body}</div>
      )}
    </DialogContent>
  );
}

/** Preview of every row, file, amount and identifier that the delete will remove. */
export function PurgePreviewSummary({ plan, showMoney = true }: { plan: PurgePreview; showMoney?: boolean }) {
  const rows = Object.entries(plan.counts).filter(([, count]) => count > 0);
  const rowTotal = rows.reduce((total, [, count]) => total + count, 0);

  return (
    <>
      <section className="tw:flex tw:flex-col tw:gap-2">
        <div className="tw:flex tw:flex-wrap tw:items-baseline tw:justify-between tw:gap-x-3 tw:gap-y-0.5">
          <h3 className="tw:m-0 tw:text-sm tw:font-semibold tw:text-foreground">What will be deleted</h3>
          <span className="tw:text-xs tw:font-medium tw:text-muted-foreground tw:tabular-nums">
            {rowTotal} {rowTotal === 1 ? "row" : "rows"}
            {rows.length > 0 ? ` across ${rows.length} ${rows.length === 1 ? "table" : "tables"}` : ""}
          </span>
        </div>
        <div className="tw:overflow-hidden tw:rounded-lg tw:border tw:border-border tw:bg-card tw:shadow-xs">
          <table className="tw:w-full tw:text-sm">
            <caption className="tw:sr-only">Rows that will be deleted</caption>
            <thead>
              <tr className="tw:border-b tw:border-border tw:bg-muted/60">
                <th scope="col" className="tw:px-3 tw:py-2 tw:text-left tw:text-xs tw:font-semibold tw:text-muted-foreground">Record</th>
                <th scope="col" className="tw:px-3 tw:py-2 tw:text-right tw:text-xs tw:font-semibold tw:text-muted-foreground">Rows</th>
              </tr>
            </thead>
            <tbody className="tw:divide-y tw:divide-border">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={2} className="tw:px-3 tw:py-3 tw:text-muted-foreground">No rows will be deleted.</td>
                </tr>
              ) : (
                rows.map(([table, count]) => (
                  <tr key={table}>
                    <th scope="row" className="tw:px-3 tw:py-2 tw:text-left tw:font-medium tw:text-foreground">{humanize(table)}</th>
                    <td className="tw:px-3 tw:py-2 tw:text-right tw:font-semibold tw:text-foreground tw:tabular-nums">{count}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {showMoney ? (
        <section className="tw:flex tw:flex-col tw:gap-2">
          <h3 className="tw:m-0 tw:text-sm tw:font-semibold tw:text-foreground">Also affected</h3>
          <dl className="tw:m-0 tw:grid tw:grid-cols-1 tw:gap-2 tw:sm:grid-cols-2">
            <div className="tw:flex tw:items-center tw:gap-3 tw:rounded-lg tw:border tw:border-border tw:bg-muted/40 tw:px-3 tw:py-2.5">
              <span
                aria-hidden="true"
                className="tw:flex tw:size-8 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-md tw:border tw:border-border tw:bg-card tw:text-muted-foreground"
              >
                <Paperclip className="tw:size-4" />
              </span>
              <div className="tw:flex tw:min-w-0 tw:flex-col tw:gap-0.5">
                <dt className="tw:text-xs tw:font-medium tw:text-muted-foreground">Files</dt>
                <dd className="tw:m-0 tw:text-sm tw:font-semibold tw:text-foreground tw:tabular-nums">{plan.files}</dd>
              </div>
            </div>
            <div className="tw:flex tw:items-center tw:gap-3 tw:rounded-lg tw:border tw:border-border tw:bg-muted/40 tw:px-3 tw:py-2.5">
              <span
                aria-hidden="true"
                className="tw:flex tw:size-8 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-md tw:border tw:border-border tw:bg-card tw:text-muted-foreground"
              >
                <Banknote className="tw:size-4" />
              </span>
              <div className="tw:flex tw:min-w-0 tw:flex-col tw:gap-0.5">
                <dt className="tw:text-xs tw:font-medium tw:text-muted-foreground">Verified money</dt>
                <dd className="tw:m-0 tw:text-sm tw:font-semibold tw:text-foreground">
                  <Money value={plan.moneyCentavos} />
                </dd>
              </div>
            </div>
            <div className="tw:flex tw:flex-col tw:gap-1.5 tw:rounded-lg tw:border tw:border-border tw:bg-muted/40 tw:px-3 tw:py-2.5 tw:sm:col-span-2">
              <dt className="tw:flex tw:items-center tw:gap-1.5 tw:text-xs tw:font-medium tw:text-muted-foreground">
                <IdCard aria-hidden="true" className="tw:size-3.5" />
                VIP Numbers
              </dt>
              <dd className="tw:m-0 tw:flex tw:flex-wrap tw:gap-1.5">
                {plan.vipNumbers.length > 0 ? (
                  plan.vipNumbers.map((vipNumber) => (
                    <span
                      key={vipNumber}
                      className="tw:rounded-md tw:border tw:border-border tw:bg-card tw:px-2 tw:py-0.5 tw:font-mono tw:text-xs tw:font-medium tw:tracking-tight tw:text-foreground"
                    >
                      {vipNumber}
                    </span>
                  ))
                ) : (
                  <span className="tw:text-sm tw:text-muted-foreground">None</span>
                )}
              </dd>
            </div>
          </dl>
        </section>
      ) : null}

      {plan.warnings.map((warning) => (
        <InfoNote key={warning} title="Warning" tone="warning">
          {warning}
        </InfoNote>
      ))}
    </>
  );
}

/** First step: explain what the preview shows and what the confirmation steps do. */
export function PurgePreviewPrompt({ audit = false, verifiedMoney = false, confirmation = "the confirmation text" }: { audit?: boolean; verifiedMoney?: boolean; confirmation?: string }) {
  const previewText = audit
    ? "Nothing is deleted yet. The preview counts the audit events."
    : verifiedMoney
      ? "Nothing is deleted yet. The preview lists linked rows, verified money, VIP Numbers, closed months and files."
      : "Nothing is deleted yet. The preview lists what will be removed.";
  const steps = [
    {
      title: "Review the preview",
      text: audit ? "Check the count matches your selection." : "Check every row, file, amount and warning.",
    },
    {
      title: "Confirm with a reason",
      text: `Type ${confirmation} and give a reason.`,
    },
    {
      title: "Delete permanently",
      text: audit ? "Selected audit events are removed. One delete note is kept." : "Records, linked rows and files are removed. A delete note is kept.",
    },
  ];

  return (
    <div className="tw:flex tw:flex-col tw:gap-4">
      <InfoNote title="Preview first">{previewText}</InfoNote>
      <section className="tw:flex tw:flex-col tw:gap-2.5">
        <h3 className="tw:m-0 tw:text-sm tw:font-semibold tw:text-foreground">What happens next</h3>
        <ol className="tw:m-0 tw:flex tw:list-none tw:flex-col tw:gap-3 tw:p-0">
          {steps.map((step, index) => (
            <li key={step.title} className="tw:flex tw:items-start tw:gap-3">
              <span
                aria-hidden="true"
                className="tw:flex tw:size-7 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-full tw:border tw:border-border tw:bg-muted tw:text-xs tw:font-semibold tw:text-foreground tw:tabular-nums"
              >
                {index + 1}
              </span>
              <div className="tw:flex tw:min-w-0 tw:flex-col tw:gap-0.5">
                <p className="tw:m-0 tw:text-sm tw:font-medium tw:text-foreground">{step.title}</p>
                <p className="tw:m-0 tw:text-sm tw:leading-relaxed tw:text-muted-foreground">{step.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

/** Form-level error shown directly below the field that needs attention. */
export function PurgeFieldError({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <p id={id} role="alert" className="tw:m-0 tw:flex tw:items-start tw:gap-1.5 tw:text-sm tw:text-destructive">
      <CircleAlert aria-hidden="true" className="tw:mt-0.5 tw:size-4 tw:shrink-0" />
      <span>{children}</span>
    </p>
  );
}

/** Preview or retry error shown above the dialog body content. */
export function PurgeErrorMessage({ children }: { children: ReactNode }) {
  return (
    <div
      role="alert"
      className="tw:flex tw:items-start tw:gap-2.5 tw:rounded-lg tw:border tw:border-destructive/25 tw:bg-destructive/8 tw:px-3 tw:py-2.5 tw:text-sm tw:text-destructive"
    >
      <CircleAlert aria-hidden="true" className="tw:mt-0.5 tw:size-4 tw:shrink-0" />
      <span>{children}</span>
    </div>
  );
}
