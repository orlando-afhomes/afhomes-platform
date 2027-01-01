import { CircleCheck, CircleMinus, Clock } from "lucide-react";
import { portalDate, portalNumber, type PortalTranslate } from "@/modules/customer-portal/text";
import type { PortalEvent, PortalLanguage, PortalPurchase } from "@/modules/customer-portal/types";
import { shortPeso } from "./format";

const EVENT_WORD = {
  carried: "eventCarried", transferred: "eventTransferred", expired: "eventExpired", corrected: "eventCorrected",
  reserved: "bookEventReserved", used: "bookEventUsed", returned: "bookEventReturned", lost: "bookEventLost",
} as const;
const PURCHASE_STATE = {
  counted: { word: "counted", icon: CircleCheck },
  checking: { word: "beingChecked", icon: Clock },
  not_counted: { word: "notCounted", icon: CircleMinus },
} as const;

/** Points in and out, with a sign and words, never color alone. `stopped`: no first points can be promised, because the card cannot be used or the contract has no gift terms. */
export function EventRows({ events, stopped, t, language }: { events: PortalEvent[]; stopped: boolean; t: PortalTranslate; language: PortalLanguage }) {
  if (!events.length) return <p className="member-rows__none">{t(stopped ? "noHistoryPlain" : "noHistory")}</p>;
  return (
    <ul className="member-rows">
      {events.map((event) => {
        const weekday = Math.abs(event.weekday);
        const weekend = Math.abs(event.weekend);
        const out = event.kind === "expired" || event.weekday + event.weekend < 0;
        const total = Math.abs(event.weekday + event.weekend);
        return (
          <li key={event.id} className="member-rows__item">
            <div>
              <p className="member-rows__title">{event.kind !== "received" ? t(EVENT_WORD[event.kind]) : event.year ? t("eventReceivedYear", event.year) : t("eventReceived")}</p>
              <p className="member-rows__small">{portalDate(language, event.date)}</p>
              {event.place || event.reference ? <p className="member-rows__small">{[event.place, event.reference].filter(Boolean).join(" · ")}</p> : null}
              {total ? <p className="member-rows__small">{t("split", portalNumber(weekday), portalNumber(weekend))}</p> : null}
            </div>
            {total ? <p className="member-rows__amount" data-out={out || undefined}>{out ? "−" : "+"}{portalNumber(total)}</p> : null}
          </li>
        );
      })}
    </ul>
  );
}

export function PurchaseRows({ purchases, stopped, t, language }: { purchases: PortalPurchase[]; stopped: boolean; t: PortalTranslate; language: PortalLanguage }) {
  if (!purchases.length) return <p className="member-rows__none">{t(stopped ? "noPurchasesPlain" : "noPurchases")}</p>;
  return (
    <ul className="member-rows">
      {purchases.map((bill) => <li key={bill.id} className="member-rows__item"><PurchaseLine bill={bill} t={t} language={language} /></li>)}
    </ul>
  );
}

/** Where, when, the state in words, and the amount. */
export function PurchaseLine({ bill, t, language }: { bill: PortalPurchase; t: PortalTranslate; language: PortalLanguage }) {
  const { word, icon: Icon } = PURCHASE_STATE[bill.status];
  return (
    <>
      <div>
        <p className="member-rows__title">{bill.place ?? "AFhomes"}</p>
        <p className="member-rows__small">{portalDate(language, bill.date)}</p>
        <p className={`member-state member-state--${bill.status.replace("_", "-")}`}><Icon aria-hidden="true" />{t(word)}</p>
      </div>
      <div className="member-rows__end">
        <p className="member-rows__amount">{shortPeso(bill.amountCentavos)}</p>
        {bill.refundedCentavos > 0 ? <p className="member-rows__small">{t("refunded", shortPeso(bill.refundedCentavos))}</p> : null}
      </div>
    </>
  );
}
