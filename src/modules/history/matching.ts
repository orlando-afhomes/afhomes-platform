/**
 * Matching a history row to people already in the system (owner decisions 2026-12-13).
 * An unmatched customer name gets a placeholder customer. An unmatched seller stops the batch,
 * so no invented person can enter the Sales Network or commission links. Pure rules only.
 */

export type NameMatch = { name: string; id: string | null };

/** Normalizes a name for comparison: lowercase, single spaces, no punctuation. */
export function normalizeName(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9ñ ]/g, " ").replace(/\s+/g, " ").trim();
}

/** Finds the first known record whose normalized name matches. Returns null when nothing matches. */
export function matchName(name: string, known: readonly { id: string; displayName: string }[]): string | null {
  const wanted = normalizeName(name);
  if (!wanted) return null;
  return known.find((item) => normalizeName(item.displayName) === wanted)?.id ?? null;
}

/** Names that still need a record: customers become placeholders, sellers block the batch. */
export function unmatchedSellers(names: readonly string[], known: readonly { id: string; displayName: string }[]): string[] {
  return [...new Set(names.filter((name) => matchName(name, known) === null).map((name) => name.trim()))];
}

/** Customer names with no record. These are created as minimal placeholder customers on approval. */
export function placeholderCustomerNames(names: readonly string[], known: readonly { id: string; displayName: string }[]): string[] {
  return unmatchedSellers(names, known);
}
