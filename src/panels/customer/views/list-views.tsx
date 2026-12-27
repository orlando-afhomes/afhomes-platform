import { CallLink } from "../call-link";
import type { ViewProps } from "../member-screen";
import { PageHead } from "../page-head";
import { PageLink } from "../page-link";
import { EventRows, PurchaseRows } from "../record-rows";

export function HistoryView({ overview, t, language }: ViewProps) {
  const { events, notice, points } = overview;
  return (
    <>
      <PageHead title={t("history")} lead={events.length ? t("historyLead") : undefined} />
      <div className="member-band member-band--narrow">
        <div className="member-panel"><EventRows events={events} stopped={notice !== null || points.state === "unavailable"} t={t} language={language} /></div>
        <PageLink href="/customer/years">{t("seeYears")}</PageLink>
      </div>
    </>
  );
}

export function PurchasesView({ overview, t, language }: ViewProps) {
  return (
    <>
      <PageHead title={t("purchases")} lead={overview.purchases.length ? t("purchasesLead") : undefined} />
      <div className="member-band member-band--narrow">
        <div className="member-panel"><PurchaseRows purchases={overview.purchases} stopped={overview.notice !== null} t={t} language={language} /></div>
        {overview.notice ? null : (
          <>
            <p className="member-lead">{t("missingBill")}</p>
            <CallLink t={t} quiet />
          </>
        )}
      </div>
    </>
  );
}
