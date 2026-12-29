"use client";

import { useState, type Ref } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { TextField } from "./text-field";

type Props = {
  id: string;
  label: string;
  hint?: string;
  error?: string | null;
  placeholder?: string;
  value: string;
  onChange: (pin: string) => void;
  autoComplete: "current-password" | "new-password";
  text: { showPin: string; hidePin: string };
  inputRef?: Ref<HTMLInputElement>;
};

/** Six numbers, hidden until the member asks to see them. Pasting works; anything that is not a number is dropped. */
export function PinField({ id, label, hint, placeholder, error, value, onChange, autoComplete, text, inputRef }: Props) {
  const [shown, setShown] = useState(false);
  return (
    <TextField id={id} label={label} hint={hint} error={error}>
      {(described) => (
        <div className="member-pin">
          <Input
            {...described}
            ref={inputRef}
            type={shown ? "text" : "password"}
            inputMode="numeric"
            placeholder={placeholder}
            autoComplete={autoComplete}
            className="member-input member-pin__input"
            value={value}
            onChange={(event) => onChange(event.target.value.replace(/\D/g, "").slice(0, 6))}
          />
          <Button type="button" variant="ghost" className="member-pin__toggle" aria-label={shown ? text.hidePin : text.showPin} onClick={() => setShown(!shown)}>
            {shown ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
          </Button>
        </div>
      )}
    </TextField>
  );
}
