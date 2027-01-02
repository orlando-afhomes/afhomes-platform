import { route } from "@/server/api/route";
import { BookingSetupBody } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { changeSetup } from "@/server/services/booking-setup";

/** Opens or closes a place, and changes its rooms and the holidays. */
export const POST = route({ write: true, template: "POST /bookings/setup" }, async ({ actor, body }) => {
  await changeSetup(actor, parse(BookingSetupBody, body));
  return { body: { ok: true } };
});
