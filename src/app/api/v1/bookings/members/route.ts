import { route } from "@/server/api/route";
import { listBookingMembers } from "@/server/services/booking-staff";

/** Names and card numbers that staff may book for. */
export const GET = route({ write: false, template: "GET /bookings/members" }, async ({ actor }) => ({ body: { items: await listBookingMembers(actor) } }));
