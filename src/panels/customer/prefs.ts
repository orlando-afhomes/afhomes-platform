import type { PortalLanguage } from "@/modules/customer-portal/types";

/** Language and text size are cookies, so the server sends the page in the right words and size at once. */
export const LANGUAGE_COOKIE = "afhomes_member_language";
export const SIZE_COOKIE = "afhomes_member_text";

export const TEXT_SIZES = ["normal", "large", "extra"] as const;
export type TextSize = (typeof TEXT_SIZES)[number];

/** The member's own choice first, then the phone's language, else English. */
export function pickLanguage(saved: string | undefined, accepted: string | null): PortalLanguage {
  if (saved === "en" || saved === "fil") return saved;
  for (const item of (accepted ?? "").toLowerCase().split(",")) {
    const code = item.split(";")[0].trim().split("-")[0];
    if (code === "fil" || code === "tl") return "fil";
    if (code === "en") return "en";
  }
  return "en";
}

export function pickTextSize(saved: string | undefined): TextSize {
  return TEXT_SIZES.find((size) => size === saved) ?? "normal";
}

/** Browser only. Sent back to the member pages alone. */
export function savePreference(name: string, value: string) {
  const secure = window.location.protocol === "https:" ? "; secure" : "";
  document.cookie = `${name}=${value}; path=/customer; max-age=31536000; samesite=lax${secure}`;
}
