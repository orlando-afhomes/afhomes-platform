/**
 * Referral numbers (owner decision, 2026-12-14). When the closing seller is also the referrer, the system issues
 * `RF-YYYY-NNNN` on submit (the sequence restarts each year) and stores one clean line, for example
 * `RF-2026-0003 · dated 2026-12-01`. Older references typed as free text stay as they were.
 */
const NUMBER_PATTERN = /^(RF-\d{4}-\d{4})(?: · dated (\d{4}-\d{2}-\d{2}))?$/;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

export const formatReferralNumber = (year: string, sequence: number) => `RF-${year}-${String(sequence).padStart(4, "0")}`;

export const referralReferenceText = (number: string, date: string) => `${number} · dated ${date}`;

/** The RF number of a stored reference, or null for a typed (legacy) or empty one. */
export const referralNumberOf = (reference: string | null | undefined) => NUMBER_PATTERN.exec(reference?.trim() ?? "")?.[1] ?? null;

/** The referral form date of a stored RF reference, or null. */
export const referralDateOf = (reference: string | null | undefined) => NUMBER_PATTERN.exec(reference?.trim() ?? "")?.[2] ?? null;

/** True when one person is both the closing seller and the referrer. */
export function sellerIsReferrer(record: { ownerMemberId?: string | null; referrerMemberId?: string | null; recommenderMemberId?: string | null }): boolean {
  const referrer = record.referrerMemberId || record.recommenderMemberId;
  return Boolean(referrer) && referrer === record.ownerMemberId;
}

/** Problem with the referral form date, or null. A legacy typed reference without a date stays valid. */
export function referralDateError(date: string | null | undefined, today: string, current?: string | null): string | null {
  const value = date?.trim() || referralDateOf(current);
  if (!value) return current?.trim() && !referralNumberOf(current) ? null : "Enter the date on the referral form.";
  if (!DATE_ONLY.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) return "Enter a valid referral form date.";
  return value > today ? "The referral form date cannot be later than today." : null;
}

/** One line for review screens: the stored text, or what Submit will store. */
export function referralSummary(reference: string | null | undefined, date: string | null | undefined): string {
  const number = referralNumberOf(reference);
  if (!number && reference?.trim() && !date) return reference.trim();
  return [number ?? "RF number assigned on submit", date ? `dated ${date}` : null].filter(Boolean).join(" · ");
}
