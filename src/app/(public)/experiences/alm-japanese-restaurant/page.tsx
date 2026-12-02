import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { StandardExperiencePage } from "@/panels/public/pages/standard-experience-page";
import { getPublishedExperience } from "@/server/services/content-admin";

export const metadata: Metadata = { title: "ALM Japanese Restaurant | AFhomes", description: "A 600 sqm Japanese dining landmark in Alaminos with teppanyaki, a private lounge and signature refreshments." };
export const instant = false;

export default async function Page() {
  await connection();
  if (!(await getPublishedExperience("alm-japanese-restaurant"))) notFound();
  return <StandardExperiencePage slug="alm-japanese-restaurant" variant="restaurant" />;
}
