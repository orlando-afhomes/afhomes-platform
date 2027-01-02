"use client";

import { useState } from "react";
import type { PortalLanguage } from "@/modules/customer-portal/types";
import { Button } from "@/shared/ui/button";
import { Pill, useGlide } from "./glide";
import { LANGUAGE_COOKIE, savePreference, SIZE_COOKIE, TEXT_SIZES, type TextSize } from "./prefs";

const LANGUAGES: { value: PortalLanguage; label: string }[] = [
  { value: "en", label: "English" },
  { value: "fil", label: "Filipino" },
];

/** Every word on the page comes from the server, so a new language needs a fresh page. */
export function LanguageChoice({ language, label }: { language: PortalLanguage; label: string }) {
  // The new choice shows at once, while the fresh page is on its way.
  const [chosen, setChosen] = useState(language);
  const box = useGlide<HTMLDivElement>(chosen);
  return (
    <div ref={box} role="group" aria-label={label} className="member-choice">
      {LANGUAGES.map(({ value, label: name }) => (
        <Button
          key={value}
          type="button"
          variant="outline"
          lang={value}
          data-needs-internet={value === language ? undefined : ""}
          aria-pressed={value === chosen}
          className="member-choice__item"
          onClick={() => {
            if (value === language) return;
            setChosen(value);
            savePreference(LANGUAGE_COOKIE, value);
            window.location.reload();
          }}
        >
          <Pill of={value} />
          <span>{name}</span>
        </Button>
      ))}
    </div>
  );
}

/** Changes the page at once; the cookie lets the server send the next page in the same size. */
export function SizeChoice({ size, label, text }: { size: TextSize; label: string; text: Record<TextSize, string> }) {
  const [chosen, setChosen] = useState(size);
  const box = useGlide<HTMLDivElement>(chosen);
  return (
    <div ref={box} role="group" aria-label={label} className="member-choice member-choice--stack">
      {TEXT_SIZES.map((value) => (
        <Button
          key={value}
          type="button"
          variant="outline"
          aria-pressed={value === chosen}
          className={`member-choice__item member-choice__item--${value}`}
          onClick={() => {
            savePreference(SIZE_COOKIE, value);
            document.querySelector(".member-root")?.setAttribute("data-size", value);
            setChosen(value);
          }}
        >
          <Pill of={value} />
          <span>{text[value]}</span>
        </Button>
      ))}
    </div>
  );
}
