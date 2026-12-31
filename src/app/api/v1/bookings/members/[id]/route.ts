import { route } from "@/server/api/route";
import { pathId } from "@/server/api/validate";
import { bookingMemberPlan } from "@/server/services/booking-staff";

/** The points and discount one card can book with. */
export const GET = route({ write: false, template: "GET /bookings/members/{id}" }, async ({ actor, params }) => ({ body: await bookingMemberPlan(actor, pathId(params.id, "Membership")) }));
