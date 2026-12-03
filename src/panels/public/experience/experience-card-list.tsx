"use client";

import { usePublicExperiences } from "@/data/public-content-queries";
import { HOTEL_OPENING_STATUS } from "@/modules/public-site/content/experiences";
import { SiteFeatureCard } from "@/shared/components/site";

/**
 * Public experience cards driven by the published Experiences source. No static
 * cards are shown while loading, so an archived experience cannot flash back.
 */
export function ExperienceCardList() {
  const experiences = usePublicExperiences();
  if (experiences.isPending) return <p role="status" className="site-note">Loading experiences…</p>;
  const cards = (experiences.data ?? []).map((item) => ({
    href: `/experiences/${item.slug}`,
    title: item.title,
    status: item.slug === "smart-wellness-hotel" && /^Grand opening:? November 2026$/i.test(item.status.trim())
      ? HOTEL_OPENING_STATUS
      : item.status,
    statusTone: item.statusTone,
    text: item.summary,
    image: item.image,
  }));

  if (cards.length === 0) {
    return <p className="site-note">No experiences are published right now.</p>;
  }

  return (
    <ul className="site-grid site-grid--3">
      {cards.map((card) => (
        <li key={card.href} className="site-home-reveal">
          <SiteFeatureCard href={card.href} title={card.title} text={card.text} image={card.image} badge={{ label: card.status, tone: card.statusTone }} />
        </li>
      ))}
    </ul>
  );
}
