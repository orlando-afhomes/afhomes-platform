import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { HOTEL_OPENING_STATUS } from "@/modules/public-site/content/experiences";
import { StandardExperiencePage } from "@/panels/public/pages/standard-experience-page";
import { getPublishedExperience } from "@/server/services/content-admin";

export const metadata: Metadata = { title: "Smart Wellness Hotel | AFhomes", description: `An upscale sanctuary bridging luxury lodging and wellness science. ${HOTEL_OPENING_STATUS}.` };
export const instant = false;

export default async function Page() {
  await connection();
  if (!(await getPublishedExperience("smart-wellness-hotel"))) notFound();
  return <StandardExperiencePage slug="smart-wellness-hotel" variant="hotel" />;
}
