import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { StandardExperiencePage } from "@/panels/public/pages/standard-experience-page";
import { getPublishedExperience } from "@/server/services/content-admin";

export const metadata: Metadata = { title: "Hotspring & Ecofarm Resort | AFhomes", description: "The first largest homestyle hotspring resort in Laguna: a 60-hectare master-planned destination built phase by phase." };
export const instant = false;

export default async function Page() {
  await connection();
  if (!(await getPublishedExperience("hotspring-ecofarm-resort"))) notFound();
  return <StandardExperiencePage slug="hotspring-ecofarm-resort" variant="resort" />;
}
