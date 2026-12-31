import type { PortalTextKey } from "@/modules/customer-portal/text";

/** The words the booking pieces that run on the phone need. */
export const FAILURE_KEYS = [
  "noInternet", "signedOut", "counterStopped", "bookPlaceClosed", "bookRoomFull", "bookTableFull", "bookPlanChanged", "bookAlready", "bookTooMany", "bookRetry",
  "bookUnsure", "bookRoomFree", "bookWaitLimit", "bookOutcome", "bookChanged", "bookPast", "bookCheck", "bookTooOften",
] as const satisfies readonly PortalTextKey[];

const SENT_KEYS = ["bookSend", "bookSent", "bookSentText", "bookSee", "bookRequestOnly", "goHome"] as const satisfies readonly PortalTextKey[];

export const STAY_KEYS = [
  ...FAILURE_KEYS, ...SENT_KEYS, "bookPlace", "bookRoomType", "bookChoose", "bookArriveDay", "bookLeaveDay", "bookDatesHint", "bookGuests", "bookHowPay", "bookUsePoints", "bookUseMoney",
  "bookHave", "bookFirst", "bookFirstNeeds", "bookNoteLabel", "bookPlan", "bookNightWeekday", "bookNightWeekend", "bookNightHoliday", "bookTotalPoints", "youPay", "pointsWord", "bookPriceLater",
  "bookMixed", "bookNoDiscount", "bookFreeUntil", "bookSoon", "bookLateArrive", "bookNeedRoom", "bookNeedArrive", "bookNeedLeave", "bookClosedDay", "bookFull", "bookJoin", "bookJoined",
] as const satisfies readonly PortalTextKey[];

export const TABLE_KEYS = [
  ...FAILURE_KEYS, ...SENT_KEYS, "bookPlace", "bookDay", "bookTime", "bookPeople", "bookDatesHint", "bookOccasion", "bookNotSpecial", "bookBirthday", "bookAnniversary", "bookFamily", "bookBusiness",
  "bookMorePeople", "bookNoteLabel", "bookNeedDay", "bookNeedTime", "bookClosedDay",
] as const satisfies readonly PortalTextKey[];

export type FailureText = Record<(typeof FAILURE_KEYS)[number], string>;
export type StayText = Record<(typeof STAY_KEYS)[number], string>;
export type TableText = Record<(typeof TABLE_KEYS)[number], string>;
