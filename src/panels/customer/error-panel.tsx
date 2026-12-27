"use client";

import { useSyncExternalStore } from "react";
import { CloudAlert, Phone } from "lucide-react";
import type { PortalLanguage } from "@/modules/customer-portal/types";
import { Button } from "@/shared/ui/button";

/** Kept here, not in the big dictionary: this file must be small and work when everything else failed. */
export const ERROR_TEXT: Record<"title" | "text" | "retry" | "call", Record<PortalLanguage, string>> = {
  title: { en: "This page did not open", fil: "Hindi nabuksan ang page na ito" },
  text: { en: "Your card and points are safe. Please check your internet and try again.", fil: "Ligtas po ang card at points ninyo. Pakitingnan ang internet at subukan ulit." },
  retry: { en: "Try again", fil: "Subukan ulit" },
  call: { en: "Call AFhomes", fil: "Tawagan ang AFhomes" },
};

const noChanges = () => () => undefined;

/** The page around it already carries the member's language. */
function readLanguage(): PortalLanguage {
  return document.querySelector(".member-root")?.getAttribute("lang") === "fil" ? "fil" : "en";
}

export function ErrorPanel({ phoneHref, onRetry }: { phoneHref: string; onRetry: () => void }) {
  const language = useSyncExternalStore(noChanges, readLanguage, () => "en" as const);
  return (
    <section role="alert" className="member-band member-empty">
      <CloudAlert aria-hidden="true" />
      <h1>{ERROR_TEXT.title[language]}</h1>
      <p className="member-lead">{ERROR_TEXT.text[language]}</p>
      <Button type="button" data-needs-internet="" className="member-button" onClick={onRetry}><span>{ERROR_TEXT.retry[language]}</span></Button>
      <a href={phoneHref} className="member-button member-button--quiet"><Phone aria-hidden="true" />{ERROR_TEXT.call[language]}</a>
    </section>
  );
}
