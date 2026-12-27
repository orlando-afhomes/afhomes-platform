import { portalRoute } from "@/server/api/portal-route";
import { PortalClaimBody } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { claimPoints } from "@/server/services/portal-claim";

/** The member claims the points that arrived, or turns automatic claiming on or off. */
export const POST = portalRoute({ write: true }, async ({ session, request }) => claimPoints(session, parse(PortalClaimBody, await request.json().catch(() => null)).auto));
