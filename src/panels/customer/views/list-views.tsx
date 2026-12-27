import Link from "next/link";
import { Receipt } from "lucide-react";
import { CallLink } from "../call-link";
import type { ViewProps } from "../member-screen";
import { PageHead } from "../page-head";
import { PageLink } from "../page-link";
import { PurchaseList, ReceiptRows } from "../purchase-list";
import { EventRows } from "../record-rows";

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
  const { receipts } = overview;
  return (
    <>
      <PageHead title={t("purchases")} lead={overview.purchases.length ? t("purchasesLead") : undefined} />
      <div className="member-band member-band--narrow">
        {receipts.length ? (
          <>
            <h2>{t("sentReceipts")}</h2>
            <div className="member-panel"><ReceiptRows receipts={receipts} t={t} language={language} /></div>
            <h2>{t("cardBills")}</h2>
          </>
        ) : null}
        <div className="member-panel"><PurchaseList overview={overview} t={t} language={language} /></div>
        {overview.notice ? null : (
          <>
            <p className="member-lead">{t("missingBill")}</p>
            <Link href="/customer/receipt" className="member-button"><Receipt aria-hidden="true" />{t("sendReceipt")}</Link>
            <CallLink t={t} quiet />
          </>
        )}
      </div>
    </>
  );
}
