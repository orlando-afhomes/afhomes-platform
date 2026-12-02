import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { ExperienceDetailPage } from "@/panels/public/pages/experience-detail-page";
import { getPublishedExperience } from "@/server/services/content-admin";
import "@/panels/public/experience/exp-hero.css";
import "@/panels/public/experience/exp-overview.css";

export const metadata: Metadata = {
  title: "Experiences | AFhomes",
  description: "Destinations and experiences from AFhomes.",
};

// New experience addresses are content-driven, so this route resolves at request time.
export const instant = false;

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  await connection();
  const { slug } = await params;
  // Unknown and unpublished addresses are real 404s, not friendly 200 pages (QA-002).
  if (!(await getPublishedExperience(slug))) notFound();
  return <ExperienceDetailPage slug={slug} />;
}
