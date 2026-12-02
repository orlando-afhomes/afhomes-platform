import { route } from "@/server/api/route";
import { requireModule } from "@/server/auth/authorize";
import { ExperienceBody } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { loadExperiences } from "@/server/repositories/content";
import { createExperience } from "@/server/services/content-admin";

export const GET = route({ write: false, template: "GET /experiences" }, async ({ actor }) => {
  requireModule(actor, "experiences");
  return { body: { items: await loadExperiences() } };
});

export const POST = route({ write: true, template: "POST /experiences" }, async ({ actor, body }) => ({
  status: 201,
  body: { experience: await createExperience(actor, parse(ExperienceBody, body)) },
}));
