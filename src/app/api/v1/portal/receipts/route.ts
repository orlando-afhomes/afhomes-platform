import { portalRoute } from "@/server/api/portal-route";
import { PortalReceiptBody } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { sendReceipt } from "@/server/services/portal-receipts";

/** The member sends a paper receipt that has no bill yet. Staff check it. */
export const POST = portalRoute({ write: true }, async ({ session, request }) => sendReceipt(session, parse(PortalReceiptBody, await request.json().catch(() => null))));
