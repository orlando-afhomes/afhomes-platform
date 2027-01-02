import { portalDate, portalNumber, type PortalTextKey, type PortalTranslate } from "@/modules/customer-portal/text";
import type { PortalCardNotice, PortalGift, PortalGiftStatus, PortalLanguage } from "@/modules/customer-portal/types";
import { shortPeso } from "../format";
import type { ViewProps } from "../member-screen";
import { PageHead } from "../page-head";

export const STATUS: Record<PortalGiftStatus, PortalTextKey> = {
  received: "giftReceived", current: "giftCurrent", checking: "giftChecking", on_hold: "giftHold", later: "giftLater", not_received: "giftMissed", ended: "giftEnded",
};
/** Years shown before the rest is folded away: up to two after this one, and never fewer than six. */
export const SHOWN = 6;

export function YearsView({ overview, t, language }: ViewProps) {
  const { gifts, currentYear, notice } = overview;
  const now = gifts.findIndex((gift) => gift.year === currentYear);
  const near = Math.max(SHOWN, now + 3);
  const list = (items: PortalGift[]) => <ul className="member-years">{items.map((gift) => <GiftYear key={gift.year} gift={gift} current={gift.year === currentYear} notice={notice} t={t} language={language} />)}</ul>;
  return (
    <>
      <PageHead title={t("years")} lead={gifts.length ? t("yearsLead") : undefined} />
      <div className="member-band">
        {gifts.length ? list(gifts.slice(0, near)) : <p className="member-lead">{t("noYears")}</p>}
        {gifts.length > near ? (
          <details className="member-fold">
            <summary>{t("moreYears")}</summary>
            {list(gifts.slice(near))}
          </details>
        ) : null}
      </div>
    </>
  );
}

function GiftYear({ gift, current, notice, t, language }: { gift: PortalGift; current: boolean; notice: PortalCardNotice; t: PortalTranslate; language: PortalLanguage }) {
  const arrives = portalDate(language, gift.arrivesOn);
  // Only a year that can still bring points gets an expected date, and only while the card works.
  const open = !notice && ["current", "checking", "later"].includes(gift.status);
  return (
    <li className="member-years__item" data-current={current || undefined}>
      <div className="member-years__top">
        <h2>{t("year", gift.year)}</h2>
        <p className={`member-tag member-tag--${gift.status.replace("_", "-")}`}>{t(gift.status === "on_hold" && notice === "suspended" ? "giftSuspended" : STATUS[gift.status])}</p>
      </div>
      <p className="member-rows__small">{t("period", portalDate(language, gift.from), portalDate(language, gift.to))}</p>
      <p className="member-years__points">{t("pointsCount", portalNumber(gift.weekdayPoints + gift.weekendPoints))}</p>
      <p className="member-rows__small">{t("split", portalNumber(gift.weekdayPoints), portalNumber(gift.weekendPoints))}</p>
      <dl className="member-facts">
        <div><dt>{t("goal")}</dt><dd>{shortPeso(gift.minimumCentavos)}</dd></div>
        {gift.approvedCentavos > 0 || current ? <div><dt>{t("counted")}</dt><dd>{shortPeso(gift.approvedCentavos)}</dd></div> : null}
        {gift.pendingCentavos > 0 ? <div><dt>{t("beingChecked")}</dt><dd>{shortPeso(gift.pendingCentavos)}</dd></div> : null}
        {open ? <div><dt>{t("expected")}</dt><dd>{t(gift.estimated ? "aboutDate" : "onDate", arrives)}</dd></div> : null}
      </dl>
      {gift.status === "received" ? <p className="member-rows__small">{t("arrivedOn", arrives)}</p> : null}
      {gift.status === "not_received" ? <p className="member-rows__small">{t("giftMissedText")}</p> : null}
    </li>
  );
}
