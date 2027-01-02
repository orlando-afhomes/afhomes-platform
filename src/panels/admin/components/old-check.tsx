"use client";

import type { ReactNode } from "react";
import { rowOf, type OldAsk, type OldCheck, type OldMatch } from "@/modules/history/types";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { ToneBadge } from "@/shared/components/modern/status-badge";
import { CheckboxField } from "@/shared/forms/modern";
import { Button } from "@/shared/ui/button";

/** What still has to be done on one old record. */
export function CheckBadge({ saved, lastError, check }: { saved: boolean; lastError: string | null; check: OldCheck | null }) {
  if (saved) return <ToneBadge tone="green">Saved</ToneBadge>;
  if (lastError) return <ToneBadge tone="red">Not Saved</ToneBadge>;
  if (!check) return <ToneBadge>Closed</ToneBadge>;
  if (check.errors.length) return <ToneBadge tone="red">Has Errors</ToneBadge>;
  if (check.matches.some((item) => !item.answered)) return <ToneBadge tone="amber">Possible Match</ToneBadge>;
  if (check.asks.some((item) => !item.confirmed)) return <ToneBadge tone="amber">Needs An Answer</ToneBadge>;
  return <ToneBadge tone="teal">Ready</ToneBadge>;
}

const List = ({ items }: { items: readonly string[] }) => <ul className="tw:m-0 tw:list-disc tw:pl-4">{items.map((item) => <li key={item}>{item}</li>)}</ul>;

/** Errors, warnings and questions of one record. Without `onAnswer` it is only for reading. */
export function CheckNotes({ check, different, confirmed, onAnswer, children }: {
  check: OldCheck; different: readonly string[]; confirmed: readonly string[];
  onAnswer?: { same?: (match: OldMatch) => void; different: (match: OldMatch, on: boolean) => void; confirm: (ask: OldAsk, on: boolean) => void };
  children?: ReactNode;
}) {
  return (
    <>
      {check.errors.length ? <InfoNote tone="danger" title="Please Correct"><List items={check.errors} /></InfoNote> : null}
      {check.warnings.length ? <InfoNote tone="warning" title="Please Check"><List items={check.warnings} /></InfoNote> : null}
      {check.matches.map((match) => {
        const other = match.answered || different.includes(match.id);
        return (
          <InfoNote key={match.id} tone={other ? "success" : "warning"} title="Possible Match">
            <p className="tw:m-0">{match.name}{match.number ? `, ${match.number}` : ""}. Same {match.fields.join(" and ")}.</p>
            {onAnswer ? (
              <div className="tw:mt-2 tw:flex tw:flex-wrap tw:gap-2">
                {onAnswer.same ? <Button type="button" variant="outline" className="tw:min-h-11 tw:sm:min-h-8" onClick={() => onAnswer.same!(match)}>Same Person</Button> : null}
                <Button type="button" variant={other ? "default" : "outline"} aria-pressed={other} className="tw:min-h-11 tw:sm:min-h-8" onClick={() => onAnswer.different(match, !different.includes(match.id))}>Different Person</Button>
              </div>
            ) : <p className="tw:m-0">{other ? "Answered: a different person." : "Not answered yet."}</p>}
            {onAnswer && !onAnswer.same && rowOf(match.id) ? <p className="tw:m-0 tw:mt-1">If it is the same person, remove one of the two records.</p> : null}
          </InfoNote>
        );
      })}
      {check.asks.map((ask) => (
        <InfoNote key={ask.key} tone={confirmed.includes(ask.key) ? "success" : "warning"} title="Please Confirm">
          <p className="tw:m-0">{ask.text}</p>
          {onAnswer ? <CheckboxField label={ask.answer} checked={confirmed.includes(ask.key)} onChange={(on) => onAnswer.confirm(ask, on)} />
            : <p className="tw:m-0">{ask.confirmed ? `Answered: ${ask.answer}.` : "Not answered yet."}</p>}
        </InfoNote>
      ))}
      {children}
    </>
  );
}

/** Adds or removes one value of a list of answers. */
export const toggled = (list: readonly string[], value: string, on: boolean) => (on ? [...new Set([...list, value])] : list.filter((item) => item !== value));

/** A heading with its fields in two columns. */
export function FormPart({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="tw:flex tw:flex-col tw:gap-3 tw:border-b tw:pb-5 tw:last:border-b-0 tw:last:pb-0">
      <h3 className="tw:m-0 tw:text-sm tw:font-semibold">{title}</h3>
      {note ? <p className="tw:m-0 tw:text-sm tw:text-muted-foreground">{note}</p> : null}
      <div className="tw:grid tw:gap-4 tw:sm:grid-cols-2">{children}</div>
    </section>
  );
}
