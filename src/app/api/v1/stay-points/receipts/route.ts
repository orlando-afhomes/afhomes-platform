import { route } from "@/server/api/route";
import { listMemberReceipts } from "@/server/services/portal-receipts";

/** Receipts members sent from the app. */
export const GET = route({ write: false, template: "GET /stay-points/receipts" }, async ({ actor }) => ({ body: { items: await listMemberReceipts(actor) } }));
