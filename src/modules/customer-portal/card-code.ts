/**
 * The text inside the card QR code: `AFH1.<app access id>.<check>`. Capitals, digits and dots only, so the picture stays small and
 * easy to scan, and a hand scanner that types it cannot change it. It holds no name, number or points (doc 10, staff QR rules).
 */
const CARD_CODE = /^AFH1\.([0-9A-F]{32})\.([0-9A-F]{32})$/;

export function formatCardCode(accessId: string, check: string): string {
  return `AFH1.${accessId.replaceAll("-", "")}.${check}`.toUpperCase();
}

export function parseCardCode(text: string): { accessId: string; check: string } | null {
  const match = CARD_CODE.exec(text.trim().toUpperCase());
  if (!match) return null;
  const id = match[1].toLowerCase();
  return { accessId: [id.slice(0, 8), id.slice(8, 12), id.slice(12, 16), id.slice(16, 20), id.slice(20)].join("-"), check: match[2].toLowerCase() };
}

/** True for anything that starts like a card code, so the staff search box never treats a scan as a name. */
export const looksLikeCardCode = (text: string): boolean => /^\s*AFH1\./i.test(text);

/** The weekday or weekend points code that is emailed to the member. Like the card code, it only finds the card. */
export const looksLikePointsCode = (text: string): boolean => /^\s*AFPTS-/i.test(text);

/** The code printed on the plastic card. Only the entrance takes it; the counters need the code of the member's app. */
export const looksLikePrintedCode = (text: string): boolean => /^\s*AFVIP-/i.test(text);
export const PRINTED_CARD = "This is the printed card. Ask for the QR in the member's app, or search the VIP Number.";
