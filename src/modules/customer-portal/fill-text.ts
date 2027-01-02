/** Kept apart from text.ts, so a browser component that needs these never brings the whole dictionary to the phone. */
import type { PortalLanguage } from "./types";

/** Puts the values into the `{0}` places of one text. */
export function fillText(text: string, values: readonly (string | number)[]): string {
  return text.replace(/\{(\d)\}/g, (_, place: string) => String(values[Number(place)] ?? ""));
}

const NUMBER = new Intl.NumberFormat("en-PH");
export const portalNumber = (value: number) => NUMBER.format(value);

const LOCALE: Record<PortalLanguage, string> = { en: "en-PH", fil: "fil-PH" };

/** A date-only value in words, for example "January 5, 2027" or "Enero 5, 2027". */
export function portalDate(language: PortalLanguage, date: string, part: "day" | "month" = "day"): string {
  const [year, month, day] = date.split("-").map(Number);
  // Intl orders the Filipino month and year differently between versions, so only the month name comes from it.
  const name = new Intl.DateTimeFormat(LOCALE[language], { month: "long", timeZone: "UTC" }).format(Date.UTC(year, month - 1, 1));
  return part === "month" ? `${name} ${year}` : `${name} ${day}, ${year}`;
}

/** "18:00" as "6:00 PM", the way both languages write a time here. */
export function portalTime(time: string): string {
  const [hour, minute] = time.split(":").map(Number);
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}

/** A moment as the Manila date and time. The Philippines is always 8 hours ahead of UTC. */
export function portalDateTime(language: PortalLanguage, moment: string | number): string {
  const manila = new Date(new Date(moment).getTime() + 8 * 3_600_000).toISOString();
  return `${portalDate(language, manila.slice(0, 10))}, ${portalTime(manila.slice(11, 16))}`;
}
