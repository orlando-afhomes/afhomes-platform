import { route } from "@/server/api/route";
import { DuplicateCheckBody } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { checkDuplicates } from "@/server/services/duplicates";

/** Changes nothing. The details travel in the body, so they never land in an address, a log or a saved reply. */
export const POST = route({ write: false, template: "POST /customers/duplicate-check" }, async ({ actor, request }) => (
  { body: await checkDuplicates(actor, parse(DuplicateCheckBody, await request.json().catch(() => null))) }
));
