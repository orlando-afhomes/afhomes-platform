import { route } from "@/server/api/route";
import { exportPosList, posStatus } from "@/server/services/card-service";

export const GET = route({ write: false, template: "GET /memberships/pos-list" }, async ({ actor }) => ({ body: await posStatus(actor) }));
export const POST = route({ write: true, template: "POST /memberships/pos-list" }, async ({ actor }) => ({ body: await exportPosList(actor) }));
