import { route } from "@/server/api/route";
import { listBookings } from "@/server/services/booking-staff";

/** Stays, tables, the waiting list and the booking setup for staff. */
export const GET = route({ write: false, template: "GET /bookings" }, async ({ actor }) => ({ body: await listBookings(actor) }));
