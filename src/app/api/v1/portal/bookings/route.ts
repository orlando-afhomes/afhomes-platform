import { portalRoute } from "@/server/api/portal-route";
import { loadMemberBookings } from "@/server/services/booking-member";

/** The places a member can book, the points they can plan with, and their own bookings. */
export const GET = portalRoute({ write: false }, async ({ session }) => loadMemberBookings(session));
