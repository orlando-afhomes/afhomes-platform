import type { PortalTextKey } from "@/modules/customer-portal/text";

/** The words the visit planner needs on the phone. */
export const PLAN_KEYS = [
  "planPick", "planPeople", "planWeekday", "planWeekend", "planHoliday", "planPoints", "planClosed", "planFull", "planMany", "planCall", "planGuests", "planBring", "planCard", "planId",
  "planAsked", "planClear", "placeOpen", "placeCard", "placeCard2", "bookDay", "bookPeople", "bookDatesHint", "bookMorePeople", "bookFirst", "bookLimit", "bookRoom", "bookTable", "bookLink",
] as const satisfies readonly PortalTextKey[];

export type PlanText = Record<(typeof PLAN_KEYS)[number], string>;
