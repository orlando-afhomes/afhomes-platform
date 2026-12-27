import { pickText, portalNumber } from "@/modules/customer-portal/text";
import { CallLink } from "../call-link";
import { ClaimPanel } from "../claim-panel";
import { CLAIM_KEYS } from "../claim-text";
import { GiftProgress } from "../gift-progress";
import type { ViewProps } from "../member-screen";
import { PageHead } from "../page-head";
import { PageLink } from "../page-link";

export function ClaimView({ overview, t, language }: ViewProps) {
  const { claim, member, notice, points } = overview;
  if (notice || points.state === "unavailable") {
    return (
      <>
        <PageHead title={t("claimTitle")} lead={t("pointsUnavailable")} />
        {notice ? null : <div className="member-band member-band--narrow"><p className="member-lead">{t("pointsUnavailableText")}</p><CallLink t={t} /></div>}
      </>
    );
  }
  const [title, more] = claim.auto ? (["claimAutoOn", "claimAutoOnText"] as const) : points.state === "waiting" ? (["claimNothingYet", "claimNothingYetText"] as const) : (["claimAll", "claimAllText"] as const);
  const text = {
    ...pickText(language, CLAIM_KEYS),
    done: t("claimDone", member.firstName),
    years: claim.years.length === 1 ? t("claimYear", claim.years[0]) : t("claimYears", claim.years.map(portalNumber).join(", ")),
  };
  return (
    <ClaimPanel
      claim={claim}
      text={text}
      nothing={
        <PageHead title={t("claimTitle")}>
          <div className="member-figure"><h2 className="member-figure__words">{t(title)}</h2><p>{t(more)}</p></div>
        </PageHead>
      }
    >
      <section aria-labelledby="claim-year" className="member-column">
        <h2 id="claim-year">{t("thisYear")}</h2>
        <GiftProgress overview={overview} t={t} language={language} />
        <PageLink href="/customer/years">{t("seeYears")}</PageLink>
      </section>
    </ClaimPanel>
  );
}
