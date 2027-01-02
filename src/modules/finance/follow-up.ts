import { parseManilaDateOnly } from "@/shared/lib/dates";

/** Calls and messages about a customer's payments (doc 07 sections 12 and 13). Notes are only added; a mistake is corrected with another note. */
export const FOLLOW_UP_RESULTS = [
  { value: "reached", label: "Reached" },
  { value: "promised", label: "Promised to Pay" },
  { value: "no_answer", label: "No Answer" },
  { value: "wrong_number", label: "Wrong Number" },
  { value: "disputed", label: "Questions the Amount" },
  { value: "other", label: "Other" },
] as const;
export type FollowUpResult = (typeof FOLLOW_UP_RESULTS)[number]["value"];
export const followUpLabel = (result: string): string => FOLLOW_UP_RESULTS.find((item) => item.value === result)?.label ?? result;

export type FollowUpInput = { contactDate: string; result: FollowUpResult; note: string; nextCallDate: string | null };
/** The newest note of a contract, without its text. */
export type LatestFollowUp = { contactDate: string; result: string; nextCallDate: string | null; recordedByName: string };
export type FollowUp = LatestFollowUp & { id: string; note: string | null; createdAt: string };

export function followUpErrors(input: FollowUpInput, today: string): Partial<Record<keyof FollowUpInput, string>> {
  const errors: Partial<Record<keyof FollowUpInput, string>> = {};
  if (!parseManilaDateOnly(input.contactDate)) errors.contactDate = "Enter the contact date.";
  else if (input.contactDate > today) errors.contactDate = "The contact date cannot be in the future.";
  if (!FOLLOW_UP_RESULTS.some((item) => item.value === input.result)) errors.result = "Choose the result.";
  if (input.nextCallDate && !parseManilaDateOnly(input.nextCallDate)) errors.nextCallDate = "Enter a valid date.";
  else if (input.nextCallDate && input.nextCallDate < today) errors.nextCallDate = "The next call date cannot be in the past.";
  if (input.result === "other" && !input.note.trim()) errors.note = "Write what happened.";
  else if (input.note.trim().length > 500) errors.note = "Use 500 characters or fewer.";
  return errors;
}

/** Only the newest note counts: a later note without a next date clears the reminder. */
export const callDue = (latest: LatestFollowUp | null, today: string): boolean => Boolean(latest?.nextCallDate && latest.nextCallDate <= today);
