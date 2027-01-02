import { portalRoute } from "@/server/api/portal-route";
import { PortalMessagesBody } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { markMessagesSeen } from "@/server/services/portal-messages";

/** The member has seen these messages. */
export const POST = portalRoute({ write: true }, async ({ session, request }) => markMessagesSeen(session, parse(PortalMessagesBody, await request.json().catch(() => null)).seen));
