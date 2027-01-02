import { pickText, portalDate, portalNumber } from "@/modules/customer-portal/text";
import type { FamilyOverview } from "@/modules/customer-portal/types";
import { CallLink } from "../call-link";
import { CardQr } from "../card-qr";
import type { FamilyProps } from "../family-screen";
import { PageLink } from "../page-link";
import { LanguageChoice, SizeChoice } from "../preferences";
import { SignOutButton } from "../sign-out";
import { VipCard } from "../vip-card";
import { greetingKey } from "./home-view";
import { SHOWN, STATUS } from "./years-view";

/** The one page of the second cardholder: their card and QR code, the shared points and the gift years. Nothing here can be changed. */
export function FamilyView({ overview, t, language, size, now }: FamilyProps) {
  const { member, notice, points, gifts, currentYear, qr } = overview;
  const near = Math.max(SHOWN, gifts.findIndex((gift) => gift.year === currentYear) + 3);
  const years = (items: FamilyOverview["gifts"]) => (
    <ul className="member-years">
      {items.map((gift) => (
        <li key={gift.year} className="member-years__item" data-current={gift.year === currentYear || undefined}>
          <div className="member-years__top">
            <h3>{t("year", gift.year)}</h3>
            <p className={`member-tag member-tag--${gift.status.replace("_", "-")}`}>{t(gift.status === "on_hold" && notice === "suspended" ? "giftSuspended" : STATUS[gift.status])}</p>
          </div>
          <p className="member-rows__small">{t("period", portalDate(language, gift.from), portalDate(language, gift.to))}</p>
          <p className="member-years__points">{t("pointsCount", portalNumber(gift.weekdayPoints + gift.weekendPoints))}</p>
          {gift.status === "received" ? <p className="member-rows__small">{t("arrivedOn", portalDate(language, gift.arrivesOn))}</p> : null}
        </li>
      ))}
    </ul>
  );
  return (
    <>
      <section className="member-wallet">
        <h1>{t(greetingKey(now), member.firstName)}</h1>
        <VipCard member={member} notice={notice} t={t} language={language} sizes="(min-width: 62rem) 24rem, 16rem" preload />
        {qr ? (
          <div className="member-qr">
            <CardQr code={qr} label={t("qrLabel")} />
            <p className="member-qr__holder" translate="no">{member.displayName}</p>
            <p translate="no">{member.vipNumber}</p>
          </div>
        ) : null}
        <div className="member-wallet__counter">
          <p>{t(notice ? "counterStopped" : qr ? "familyQr" : "familyNoQr")}</p>
          {notice || !qr ? <CallLink t={t} /> : null}
        </div>
      </section>
      <div className="member-band member-columns">
        <section aria-labelledby="family-points" className="member-column">
          <h2 id="family-points">{t("familyPoints")}</h2>
          {points.state === "ready" ? (
            <dl className="member-panel member-facts">
              <div><dt>{t("weekday")}</dt><dd>{portalNumber(points.weekday)}</dd></div>
              <div><dt>{t("weekend")}</dt><dd>{portalNumber(points.weekend)}</dd></div>
              <div><dt>{t("familyTotal")}</dt><dd>{portalNumber(points.total)}</dd></div>
            </dl>
          ) : <p>{t(points.state === "waiting" ? "noPointsYet" : "pointsUnavailableText")}</p>}
          <p>{t("familyPointsText")}</p>
          <PageLink href="/customer/family/places">{t("placesTitle")}</PageLink>
        </section>
        <section aria-labelledby="family-gifts" className="member-column">
          <h2 id="family-gifts">{t("familyGifts")}</h2>
          {gifts.length ? years(gifts.slice(0, near)) : <p>{t("noYears")}</p>}
          {gifts.length > near ? <details className="member-fold"><summary>{t("moreYears")}</summary>{years(gifts.slice(near))}</details> : null}
        </section>
        <div className="member-column">
          <h2>{t("language")}</h2>
          <LanguageChoice language={language} label={t("language")} />
          <h2>{t("textSize")}</h2>
          <SizeChoice size={size} label={t("textSize")} text={{ normal: t("sizeNormal"), large: t("sizeLarge"), extra: t("sizeExtra") }} />
          <div className="member-leave">
            <p>{t("signOutNote")}</p>
            <SignOutButton family text={pickText(language, ["signOut", "noInternet", "serverError"])} />
          </div>
        </div>
      </div>
    </>
  );
}
