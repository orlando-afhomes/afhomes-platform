import { z } from "zod";
import { route } from "@/server/api/route";
import { idField } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { customerNumberPreview } from "@/server/services/customers";

const PreviewQuery = z.object({ check: z.string().trim().max(20).optional(), selfId: idField.optional() });

/** The next automatic Customer ID, and whether a typed one already belongs to another customer (the form shows both before Submit). */
export const GET = route({ write: false, template: "GET /customers/number-preview" }, async ({ actor, request }) => ({
  body: await customerNumberPreview(actor, parse(PreviewQuery, Object.fromEntries(request.nextUrl.searchParams))),
}));
