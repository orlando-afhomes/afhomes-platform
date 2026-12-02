import { publicRoute } from "@/server/api/public-route";
import { listPublishedExperiences } from "@/server/services/content-admin";

/** Published Experiences only; the public site never sees drafts or archived content. */
export const GET = publicRoute({ write: false, template: "GET /public/experiences" }, async () => ({
  body: { items: await listPublishedExperiences() },
}));
