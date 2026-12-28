import { route } from "@/server/api/route";
import { PosUploadBody } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { uploadPosFile } from "@/server/services/pos-upload";

/** Preview a POS CSV file, or save its good rows as bills waiting for approval. */
export const POST = route({ write: true, template: "POST /stay-points/pos-upload" }, async ({ actor, body }) => ({
  body: await uploadPosFile(actor, parse(PosUploadBody, body)),
}));
