import { pickText, portalNumber } from "@/modules/customer-portal/text";
import { BuyForm, type BuyGoal } from "../buy-form";
import { BUY_KEYS } from "../buy-text";
import { CallLink } from "../call-link";
import { GiftProgress } from "../gift-progress";
import type { ViewProps } from "../member-screen";
import { PageHead } from "../page-head";
import { PageLink } from "../page-link";

export function BuyView({ overview, t, language }: ViewProps) {
  const { member, cardCode, points } = overview;
  const percent = member.discountPercent;
  if (!cardCode || percent === null) {
    return (
      <>
        <PageHead title={t("buyTitle")} lead={t(cardCode ? "buyNoDiscount" : "counterStopped")} />
        {/* A stopped card already has the call button in the notice at the top. */}
        {cardCode ? (
          <div className="member-band member-band--narrow">
            <p className="member-lead">{t("buyNoDiscountText")}</p>
            <CallLink t={t} />
          </div>
        ) : null}
      </>
    );
  }
  const gift = overview.gifts.find((item) => item.year === overview.currentYear);
  const left = gift ? gift.minimumCentavos - gift.approvedCentavos - gift.pendingCentavos : 0;
  const open = Boolean(gift?.goalNeeded) && gift?.status !== "received";
  const note = !gift ? t(points.state === "unavailable" ? "pointsUnavailable" : "buyNoYear") : !open ? t("buyGoalDone") : left <= 0 ? t("enoughChecking") : null;
  const goal: BuyGoal | null = gift && !note ? { leftCentavos: left, points: portalNumber(gift.weekdayPoints + gift.weekendPoints), checking: gift.pendingCentavos > 0 } : null;
  return (
    <>
      <PageHead title={t("buyTitle")} lead={t("buyLead", percent)} />
      <div className="member-band member-columns">
        <div className="member-column">
          <BuyForm percent={percent} counts={Boolean(gift)} goal={goal} note={note} text={{ ...pickText(language, BUY_KEYS), yourDiscount: t("yourDiscount", percent) }} />
          <PageLink href="/customer/card">{t("showCard")}</PageLink>
        </div>
        {points.state === "unavailable" ? null : (
          <section aria-labelledby="buy-year" className="member-column">
            <h2 id="buy-year">{t("thisYear")}</h2>
            <GiftProgress overview={overview} t={t} language={language} />
            <PageLink href="/customer/years">{t("seeYears")}</PageLink>
          </section>
        )}
      </div>
    </>
  );
}
