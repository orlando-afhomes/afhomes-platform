import { Sun, TreePalm } from "lucide-react";
import { portalNumber } from "@/modules/customer-portal/text";
import { CallLink } from "../call-link";
import { GiftProgress } from "../gift-progress";
import type { ViewProps } from "../member-screen";
import { PageHead } from "../page-head";
import { PageLink } from "../page-link";
import { PointsFigure } from "../points-figure";
import { EventRows } from "../record-rows";

export function PointsView({ overview, t, language }: ViewProps) {
  const { points, events, notice } = overview;
  const kinds = [
    { name: t("weekday"), days: t("weekdayDays"), amount: points.weekday, icon: Sun, style: "weekday" },
    { name: t("weekend"), days: t("weekendDays"), amount: points.weekend, icon: TreePalm, style: "weekend" },
  ];
  return (
    <>
      <PageHead title={t("myPoints")}><PointsFigure overview={overview} t={t} language={language} split={false} /></PageHead>
      <div className="member-band member-columns">
        {points.state === "unavailable" ? null : (
          <>
            <div className="member-column">
              <ul className="member-kinds">
                {kinds.map(({ name, days, amount, icon: Icon, style }) => (
                  <li key={style} className={`member-kinds__item member-kinds__item--${style}`}>
                    <Icon aria-hidden="true" />
                    <div><p className="member-rows__title">{name}</p><p className="member-rows__small">{days}</p></div>
                    <p className="member-kinds__amount">{portalNumber(amount)}</p>
                  </li>
                ))}
              </ul>
              <p className="member-lead">{t("pointsHelp")}</p>
              {notice ? null : <CallLink t={t} quiet />}
            </div>
            <section aria-labelledby="points-year" className="member-column">
              <h2 id="points-year">{t("thisYear")}</h2>
              <GiftProgress overview={overview} t={t} language={language} />
              <PageLink href="/customer/years">{t("seeYears")}</PageLink>
            </section>
          </>
        )}
        <section aria-labelledby="points-latest" className="member-column">
          <h2 id="points-latest">{t("latestPoints")}</h2>
          <div className="member-panel"><EventRows events={events.slice(0, 3)} stopped={notice !== null || points.state === "unavailable"} t={t} language={language} /></div>
          <PageLink href="/customer/history">{t("seeHistory")}</PageLink>
          <PageLink href="/customer/purchases">{t("seePurchases")}</PageLink>
          {points.state === "unavailable" && !notice ? <CallLink t={t} /> : null}
        </section>
      </div>
    </>
  );
}
