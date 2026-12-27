/** Kept apart from text.ts, so a browser component that needs these never brings the whole dictionary to the phone. */

/** Puts the values into the `{0}` places of one text. */
export function fillText(text: string, values: readonly (string | number)[]): string {
  return text.replace(/\{(\d)\}/g, (_, place: string) => String(values[Number(place)] ?? ""));
}

const NUMBER = new Intl.NumberFormat("en-PH");
export const portalNumber = (value: number) => NUMBER.format(value);
