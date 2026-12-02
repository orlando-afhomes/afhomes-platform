import { route } from "@/server/api/route";
import { ExperiencePublishBody } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { setExperiencePublished } from "@/server/services/content-admin";

export const POST = route({ write: true, template: "POST /experiences/{id}/publish" }, async ({ actor, params, body }) => ({
  body: { experience: await setExperiencePublished(actor, params.id, parse(ExperiencePublishBody, body).published) },
}));
