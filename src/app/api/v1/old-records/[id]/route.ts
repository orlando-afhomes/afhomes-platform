import { route } from "@/server/api/route";
import { pathId } from "@/server/api/validate";
import { oldBatch } from "@/server/services/history-entry";

export const GET = route({ write: false, template: "GET /old-records/{id}" }, async ({ actor, params }) => ({ body: await oldBatch(actor, pathId(params.id, "Batch")) }));
