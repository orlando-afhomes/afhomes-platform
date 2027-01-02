import { portalRoute } from "@/server/api/portal-route";
import { PortalWaitBody } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { memberJoinWait } from "@/server/services/booking-member";

/** The member asks for a room on a full night. */
export const POST = portalRoute({ write: true }, async ({ session, request }) => memberJoinWait(session, parse(PortalWaitBody, await request.json().catch(() => null))));
