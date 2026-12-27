import { portalDate, portalNumber, type PortalTextKey, type PortalTranslate } from "@/modules/customer-portal/text";
import type { PortalLanguage, PortalOverview, PortalPoints } from "@/modules/customer-portal/types";

/** When every point still waits to be claimed, those are shown: a big zero would read as "you have no points". */
export const shownPoints = ({ points, claim }: PortalOverview) => (points.state === "ready" && points.total === 0 && claim.total > 0 ? claim : points);

/** The one big number, or in plain words why there is none yet. */
export function PointsFigure({ overview, t, language, split = true }: { overview: PortalOverview; t: PortalTranslate; language: PortalLanguage; split?: boolean }) {
  const { points, notice } = overview;
  if (points.state === "unavailable") return <Words title={t("pointsUnavailable")} text={t("pointsUnavailableText")} />;
  if (points.state === "waiting") {
    // "Not here yet" would promise points that an expired card can no longer get.
    if (notice === "expired") return <Words title={t("noHistoryPlain")} text="" />;
    // A stopped card gets no date: its first points may not come as planned.
    const when = notice ? "" : points.firstPointsOn ? t(firstWords(points), portalDate(language, points.firstPointsOn)) : t("firstUnknown");
    return <Words title={t("noPointsYet")} text={when} />;
  }
  const shown = shownPoints(overview);
  return (
    <div className="member-figure">
      <p className="member-figure__lead">{t(notice ? "onRecord" : shown === points ? "youHave" : "claimArrived")}</p>
      <p className="member-figure__total"><strong>{portalNumber(shown.total)}</strong> {t("pointsWord")}</p>
      {split ? (
        <dl className="member-figure__parts">
          <div><dt>{t("weekday")}</dt><dd>{portalNumber(shown.weekday)}</dd></div>
          <div><dt>{t("weekend")}</dt><dd>{portalNumber(shown.weekend)}</dd></div>
        </dl>
      ) : null}
    </div>
  );
}

/** The spending condition is named only when the first gift still depends on it. */
function firstWords({ estimated, goalNeeded }: PortalPoints): PortalTextKey {
  if (goalNeeded) return estimated ? "firstAbout" : "firstOn";
  return estimated ? "firstAboutPlain" : "firstOnPlain";
}

const Words = ({ title, text }: { title: string; text: string }) => (
  <div className="member-figure">
    <h2 className="member-figure__words">{title}</h2>
    {text ? <p>{text}</p> : null}
  </div>
);
