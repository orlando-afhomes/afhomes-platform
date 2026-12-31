import { portalRoute } from "@/server/api/portal-route";
import { PortalStayBody } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { memberRequestStay } from "@/server/services/booking-member";

/** The member asks for a room stay. Staff answer. */
export const POST = portalRoute({ write: true }, async ({ session, request }) => memberRequestStay(session, parse(PortalStayBody, await request.json().catch(() => null))));
