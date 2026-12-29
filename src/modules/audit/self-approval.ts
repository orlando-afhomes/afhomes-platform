/**
 * One wording for the self-approval flag (doc 01 section 3.7; doc 12 section 25).
 * `enteredBy` is the person who submitted, prepared or requested the record.
 */
export function selfApprovalNote(enteredBy: string | null | undefined, approverId: string, subject: string): string | undefined {
  if (!enteredBy || enteredBy !== approverId) return undefined;
  return `Self-approved: the approver also ${subject}.`;
}

/** The screen form of a history note. The stored record keeps the full sentence. */
export const shortHistoryNote = (note: string) => (note.startsWith("Self-approved") ? "Self-approved" : note);
