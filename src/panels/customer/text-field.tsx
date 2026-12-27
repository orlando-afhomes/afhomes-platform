"use client";

import type { ReactNode } from "react";
import { CircleAlert } from "lucide-react";
import { Label } from "@/shared/ui/label";

type Described = { id: string; "aria-describedby"?: string; "aria-invalid"?: true };

/** Label, short help and error around one input, tied together for screen readers. */
export function TextField({ id, label, hint, error, children }: { id: string; label: string; hint?: string; error?: string | null; children: (described: Described) => ReactNode }) {
  const described = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ");
  return (
    <div className="member-field">
      {/* The span keeps the label as written: the shared label capitalizes every word of plain text. */}
      <Label htmlFor={id} className="member-field__label"><span>{label}</span></Label>
      {hint ? <p id={`${id}-hint`} className="member-field__hint">{hint}</p> : null}
      {children({ id, "aria-describedby": described || undefined, "aria-invalid": error ? true : undefined })}
      {error ? <Problem id={`${id}-error`}>{error}</Problem> : null}
    </div>
  );
}

/** An error in words and with a sign, never in color alone. */
export function Problem({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <p id={id} role="alert" className="member-problem">
      <CircleAlert aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}
