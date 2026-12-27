import { pickText, portalDate } from "@/modules/customer-portal/text";
import { CallLink } from "../call-link";
import type { ViewProps } from "../member-screen";
import { PageHead } from "../page-head";
import { ReceiptForm, type ReceiptDates } from "../receipt-form";
import { RECEIPT_KEYS } from "../receipt-text";

export function ReceiptView({ overview, t, language, places, dates }: ViewProps & { places: { id: string; name: string }[]; dates: ReceiptDates }) {
  // The notice above already has the call button.
  if (overview.notice) return <PageHead title={t("sendReceipt")} lead={t("counterStopped")} />;
  const last = portalDate(language, dates.to);
  const text = { ...pickText(language, RECEIPT_KEYS), needDate: dates.from ? t("needDate", portalDate(language, dates.from), last) : t("needDateTo", last) };
  return (
    <>
      <PageHead title={t("sendReceipt")} lead={places.length ? t("receiptLead") : undefined} />
      <div className="member-band member-band--narrow">
        {places.length ? <ReceiptForm places={places} dates={dates} text={text} /> : <><p className="member-lead">{t("noPlaces")}</p><CallLink t={t} /></>}
      </div>
    </>
  );
}
