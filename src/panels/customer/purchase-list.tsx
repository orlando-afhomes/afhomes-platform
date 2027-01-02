import { Check, ChevronDown, CircleX, Clock } from "lucide-react";
import type { ReceiptDeclineReason } from "@/modules/customer-portal/receipts";
import { portalDate, type PortalTextKey, type PortalTranslate } from "@/modules/customer-portal/text";
import type { PortalLanguage, PortalOverview, PortalPurchase, PortalReceipt } from "@/modules/customer-portal/types";
import { shortPeso } from "./format";
import { PurchaseLine } from "./record-rows";

/** Why staff could not add a receipt, in the member's words. */
export const DECLINED = { not_found: "declinedNotFound", duplicate: "declinedDuplicate", not_eligible: "declinedNotEligible" } as const satisfies Record<ReceiptDeclineReason, PortalTextKey>;

/** Every bill on the card. Each one opens to show what is on it. */
export function PurchaseList({ overview, t, language }: { overview: PortalOverview; t: PortalTranslate; language: PortalLanguage }) {
  const { purchases, gifts, notice } = overview;
  if (!purchases.length) return <p className="member-rows__none">{t(notice ? "noPurchasesPlain" : "noPurchases")}</p>;
  // "It counts" is promised only for a bill inside a gift year, on a card that works.
  const canCount = ({ date }: PortalPurchase) => !notice && gifts.some((gift) => date >= gift.from && date <= gift.to);
  return (
    <ul className="member-rows">
      {purchases.map((bill) => (
        <li key={bill.id} className="member-bill">
          <details>
            <summary className="member-rows__item member-bill__top">
              <PurchaseLine bill={bill} t={t} language={language} />
              <ChevronDown aria-hidden="true" className="member-bill__sign" />
            </summary>
            <div className="member-bill__more">
              {bill.status === "checking" ? <Rail counts={canCount(bill)} t={t} /> : null}
              <dl className="member-facts">
                <div><dt>{t("receiptNumber")}</dt><dd translate={bill.reference ? "no" : undefined}>{bill.reference ?? t("notRecorded")}</dd></div>
                <div><dt>{t("wholeBill")}</dt><dd>{shortPeso(bill.grossCentavos)}</dd></div>
                {bill.excludedCentavos > 0 ? <div><dt>{t("partNotCounting")}</dt><dd>{shortPeso(bill.excludedCentavos)}</dd></div> : null}
                <div><dt>{t("partCounting")}</dt><dd>{shortPeso(bill.status === "not_counted" ? 0 : bill.amountCentavos)}</dd></div>
                {bill.refundedCentavos > 0 ? <div><dt>{t("refund")}</dt><dd>−{shortPeso(bill.refundedCentavos)}</dd></div> : null}
              </dl>
              {bill.status === "not_counted" ? <p>{t("billNotCounted")}</p> : null}
            </div>
          </details>
        </li>
      ))}
    </ul>
  );
}

/** Where the check of one bill is: paid, being checked now, counted later. */
function Rail({ counts, t }: { counts: boolean; t: PortalTranslate }) {
  return (
    <ol className="member-rail" aria-label={t("railLabel")}>
      <li data-done=""><span className="member-rail__dot" aria-hidden="true"><Check /></span>{t("railPaid")}</li>
      <li aria-current="step"><span className="member-rail__dot" aria-hidden="true">2</span>{t("railCheck")}</li>
      {counts ? <li><span className="member-rail__dot" aria-hidden="true">3</span>{t("railCounts")}</li> : null}
    </ol>
  );
}

/** Paper receipts the member sent that are not bills yet, with the reason in words when staff could not add one. */
export function ReceiptRows({ receipts, t, language }: { receipts: PortalReceipt[]; t: PortalTranslate; language: PortalLanguage }) {
  return (
    <ul className="member-rows">
      {receipts.map((receipt) => {
        const declined = receipt.status === "declined";
        const Icon = declined ? CircleX : Clock;
        return (
          <li key={receipt.id} className="member-rows__item">
            <div>
              <p className="member-rows__title">{receipt.place ?? "AFhomes"}</p>
              <p className="member-rows__small">{portalDate(language, receipt.date)}</p>
              <p className="member-rows__small">{t("receiptNumber")}: <span translate="no">{receipt.number}</span></p>
              <p className={`member-state member-state--${declined ? "declined" : "checking"}`}><Icon aria-hidden="true" />{t(declined ? "receiptDeclined" : "receiptChecking")}</p>
              {declined && receipt.reason ? <p>{t(DECLINED[receipt.reason])}</p> : null}
            </div>
            <p className="member-rows__amount">{shortPeso(receipt.grossCentavos)}</p>
          </li>
        );
      })}
    </ul>
  );
}
