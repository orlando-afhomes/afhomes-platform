import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { portalDate } from "@/modules/customer-portal/text";
import { CallLink } from "../call-link";
import { ClaimBand } from "../claim-band";
import { Face } from "../face";
import { GiftProgress } from "../gift-progress";
import { HeroPhoto } from "../hero-photo";
import type { ViewProps } from "../member-screen";
import { PageLink } from "../page-link";
import { PointsFigure } from "../points-figure";
import { EventRows, PurchaseRows } from "../record-rows";
import { VipCard } from "../vip-card";

const HOUR = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Manila", hour: "2-digit", hourCycle: "h23" });

export function greetingKey(now: Date): "morning" | "afternoon" | "evening" {
  const hour = Number(HOUR.format(now));
  // After midnight it is still "good evening" for someone awake.
  if (hour >= 4 && hour < 12) return "morning";
  return hour >= 12 && hour < 18 ? "afternoon" : "evening";
}

/** `messages` is the link with the number of new messages; it arrives a moment after the rest of the page. */
export function HomeView({ overview, t, language, now, messages }: ViewProps & { messages?: ReactNode }) {
  const { member, notice, events, purchases, points } = overview;
  const seen = { t, language };
  return (
    <>
      <section className="member-hero">
        <HeroPhoto />
        <div className="member-hero__inner">
          <div className="member-hero__hello">
            <Face name={member.displayName} tier={member.tier} photoUrl={member.photoUrl} />
            <div>
              <h1>{t(greetingKey(now), member.firstName)}</h1>
              <p>{member.activatedOn ? t("memberSince", member.tierName, portalDate(language, member.activatedOn, "month")) : t("member", member.tierName)}</p>
            </div>
          </div>
          <div className="member-figure-side">
            <PointsFigure overview={overview} {...seen} />
            <ClaimBand claim={overview.claim} t={t} />
          </div>
          <Link href="/customer/card" className="member-hero__card" aria-label={t("showCard")}>
            <span className="member-hero__thumb" aria-hidden="true"><VipCard member={member} notice={notice} sizes="(min-width: 40rem) 20rem, 7.5rem" {...seen} /></span>
            <span className="member-hero__show">{t("showCard")}<ChevronRight aria-hidden="true" /></span>
          </Link>
        </div>
        <p className="member-hero__note">{t("rendering")}</p>
      </section>
      <div className="member-band member-columns">
        {/* Open to a stopped card too: a member can always cancel. */}
        <div className="member-wide">
          {messages ?? <PageLink href="/customer/messages">{t("msgTitle")}</PageLink>}
          <PageLink href="/customer/bookings">{t("bookLink")}</PageLink>
          <PageLink href="/customer/plan">{t("planTitle")}</PageLink>
          <PageLink href="/customer/places">{t("placesTitle")}</PageLink>
        </div>
        {points.state === "unavailable" ? null : (
          <section aria-labelledby="home-year" className="member-column">
            <h2 id="home-year">{t("thisYear")}</h2>
            <GiftProgress overview={overview} {...seen} />
            <PageLink href="/customer/years">{t("seeYears")}</PageLink>
          </section>
        )}
        <section aria-labelledby="home-points" className="member-column">
          <h2 id="home-points">{t("latestPoints")}</h2>
          <div className="member-panel"><EventRows events={events.slice(0, 3)} stopped={notice !== null || points.state === "unavailable"} {...seen} /></div>
          <PageLink href="/customer/history">{t("seeHistory")}</PageLink>
        </section>
        <section aria-labelledby="home-purchases" className="member-column">
          <h2 id="home-purchases">{t("latestPurchases")}</h2>
          <div className="member-panel"><PurchaseRows purchases={purchases.slice(0, 3)} stopped={notice !== null} {...seen} /></div>
          <PageLink href="/customer/purchases">{t("seePurchases")}</PageLink>
          {notice ? null : (
            <>
              <PageLink href="/customer/buy">{t("buyTitle")}</PageLink>
              <PageLink href="/customer/receipt">{t("sendReceipt")}</PageLink>
            </>
          )}
        </section>
      </div>
      {/* The notice at the top already has the call button. */}
      {notice ? null : (
        <section aria-labelledby="home-help" className="member-help">
          <div>
            <h2 id="home-help">{t("haveQuestion")}</h2>
            <p>{t("officeHelps")}</p>
          </div>
          <CallLink t={t} />
        </section>
      )}
    </>
  );
}
