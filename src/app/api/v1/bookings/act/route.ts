import { route } from "@/server/api/route";
import { BookingActionBody } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { actOnBooking } from "@/server/services/booking-staff";

/** One staff action on a stay, a table or a waiting-list entry (doc 10 sections 9 to 11). */
export const POST = route({ write: true, template: "POST /bookings/act" }, async ({ actor, body }) => {
  await actOnBooking(actor, parse(BookingActionBody, body));
  return { body: { ok: true } };
});
