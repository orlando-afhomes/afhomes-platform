import type { FailureText } from "./booking-text";
import type { PortalReply } from "./portal-call";

const CODES: Record<string, keyof FailureText> = {
  card_stopped: "counterStopped", place_closed: "bookPlaceClosed", room_full: "bookRoomFull", table_full: "bookTableFull", plan_changed: "bookPlanChanged",
  already_booked: "bookAlready", already_waiting: "bookAlready", too_many_stays: "bookTooMany", too_many_tables: "bookTooMany", too_many_waits: "bookWaitLimit",
  retry: "bookRetry", room_free: "bookRoomFree", outcome_changed: "bookOutcome", already_decided: "bookChanged", too_late: "bookPast",
};

/** The server's answer in the member's own words. */
export function bookingFailure(reply: Extract<PortalReply<unknown>, { ok: false }>, online: boolean, text: FailureText): string {
  const known = reply.code ? CODES[reply.code] : undefined;
  if (known) return text[known];
  // The answer was lost on the way, so the request may have arrived.
  const unsure = reply.reason === "offline" && !online ? text.noInternet : text.bookUnsure;
  return { offline: unsure, failed: unsure, robot: unsure, refused: text.signedOut, busy: text.bookTooOften, weak: text.bookCheck }[reply.reason];
}
