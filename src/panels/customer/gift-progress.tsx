import { portalDate, portalNumber, type PortalTranslate } from "@/modules/customer-portal/text";
import type { PortalGift, PortalLanguage, PortalOverview } from "@/modules/customer-portal/types";
import { shortPeso } from "./format";

/** This year's spending toward the gift: counted and being checked, and what is still needed while the card works. */
export function GiftProgress({ overview, t, language }: { overview: PortalOverview; t: PortalTranslate; language: PortalLanguage }) {
  const gift = overview.gifts.find((item) => item.year === overview.currentYear);
  if (!gift) return <p className="member-panel member-panel--night">{t("noYear")}</p>;
  const goal = shortPeso(gift.minimumCentavos);
  const part = (centavos: number) => (gift.minimumCentavos > 0 ? Math.min(100, (centavos / gift.minimumCentavos) * 100) : 100);
  const counted = part(gift.approvedCentavos);
  const checking = Math.min(100 - counted, part(gift.pendingCentavos));
  return (
    <div className="member-panel member-panel--night member-gift">
      <p className="member-gift__range">{t("yearRange", gift.year, portalDate(language, gift.from), portalDate(language, gift.to))}</p>
      <p className="member-gift__figure">
        <span className="member-gift__label">{t("countedSoFar")}</span>
        <strong>{shortPeso(gift.approvedCentavos)}</strong> <span>{t("countedOf", "", goal).trim()}</span>
      </p>
      <div role="img" aria-label={t("progressLabel", shortPeso(gift.approvedCentavos), goal, shortPeso(gift.pendingCentavos))} className="member-gift__track">
        <span className="member-gift__counted" style={{ width: `${counted}%` }} />
        <span className="member-gift__checking" style={{ width: `${checking}%` }} />
      </div>
      {gift.pendingCentavos > 0 ? (
        <p className="member-gift__key">
          <span className="member-gift__swatch" aria-hidden="true" />
          {t("beingChecked")}: <strong>{shortPeso(gift.pendingCentavos)}</strong>
        </p>
      ) : null}
      {/* No "spend more" and no date while the card cannot be used: it could be a promise we cannot keep. */}
      {overview.notice ? null : <p className="member-gift__say">{nextStep(gift, t, language)}</p>}
    </div>
  );
}

function nextStep(gift: PortalGift, t: PortalTranslate, language: PortalLanguage): string {
  const points = portalNumber(gift.weekdayPoints + gift.weekendPoints);
  if (gift.status === "received") return t("giftHere", points);
  const left = gift.minimumCentavos - gift.approvedCentavos;
  const arrives = t(gift.estimated ? "arriveAbout" : "arriveOn", points, portalDate(language, gift.arrivesOn));
  if (left <= 0) return `${t("goalReached")} ${arrives}`;
  // Staff granted an exception, so no more spending is asked.
  if (!gift.goalNeeded) return arrives;
  if (gift.pendingCentavos >= left) return t("enoughChecking");
  return t("spendMore", shortPeso(left), portalDate(language, gift.to), points);
}
