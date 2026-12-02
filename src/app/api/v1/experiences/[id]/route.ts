import { route } from "@/server/api/route";
import { ExperienceBody } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { updateExperience } from "@/server/services/content-admin";

export const POST = route({ write: true, template: "POST /experiences/{id}" }, async ({ actor, params, body }) => ({
  body: { experience: await updateExperience(actor, params.id, parse(ExperienceBody, body)) },
}));
