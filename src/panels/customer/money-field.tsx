"use client";

import { useState } from "react";
import { centavosToInputText, parsePesoToCentavos } from "@/shared/lib/money";
import { Input } from "@/shared/ui/input";
import { TextField } from "./text-field";

/** Whole centavos of a typed amount; null when it cannot be read. Spaces, commas and a peso sign are fine. */
export const readPeso = (typed: string): number | null => parsePesoToCentavos(typed.replace(/\s/g, ""));

/** An amount in pesos. A wrong amount is named only after the member leaves the field, not while they are still typing. */
export function MoneyField({ id, label, hint, error, wrong, value, onChange }: { id: string; label: string; hint?: string; error?: string | null; wrong: string; value: string; onChange: (typed: string) => void }) {
  const [left, setLeft] = useState(false);
  const centavos = readPeso(value);
  return (
    <TextField id={id} label={label} hint={hint} error={error ?? (left && value.trim() && centavos === null ? wrong : null)}>
      {(described) => (
        <div className="member-money">
          <span aria-hidden="true">₱</span>
          <Input
            {...described}
            type="text"
            inputMode="decimal"
            placeholder="0.00"
            autoComplete="off"
            maxLength={20}
            className="member-input member-money__input"
            value={value}
            onFocus={() => setLeft(false)}
            onBlur={() => {
              setLeft(true);
              // Grouped only now: changing the text while typing would move the cursor.
              if (centavos) onChange(centavosToInputText(centavos));
            }}
            onChange={(event) => onChange(event.target.value)}
          />
        </div>
      )}
    </TextField>
  );
}
