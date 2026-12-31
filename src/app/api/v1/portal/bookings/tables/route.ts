import { portalRoute } from "@/server/api/portal-route";
import { PortalTableBody } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { memberRequestTable } from "@/server/services/booking-member";

/** The member asks for a restaurant table. Staff answer. */
export const POST = portalRoute({ write: true }, async ({ session, request }) => memberRequestTable(session, parse(PortalTableBody, await request.json().catch(() => null))));
