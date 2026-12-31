import { MESSAGE_DAYS, type PortalMessage } from "@/modules/customer-portal/messages";
import { portalDate, portalDateTime, portalNumber, portalTime, type PortalTranslate } from "@/modules/customer-portal/text";
import type { PortalLanguage } from "@/modules/customer-portal/types";
import { shortPeso } from "../format";
import type { ViewProps } from "../member-screen";
import { MessageList } from "../message-list";
import { PageHead } from "../page-head";
import { DECLINED } from "../purchase-list";

const STAY = { confirmed: "bookMsgStayConfirmed", pending_payment: "bookMsgStayPayment", declined: "bookMsgStayDeclined", cancelled: "bookMsgStayCancelled" } as const;
const TABLE = { confirmed: "bookMsgTableConfirmed", declined: "bookMsgTableDeclined", cancelled: "bookMsgTableCancelled" } as const;

/** One message in the member's words, and the page that shows the whole story. */
function wordsOf({ fact }: PortalMessage, t: PortalTranslate, language: PortalLanguage): { text: string; more?: string; href: string } {
  const day = (date: string) => portalDate(language, date);
  switch (fact.kind) {
    case "bill": return { text: t("msgBill", shortPeso(fact.grossCentavos), fact.place ?? "AFhomes"), href: "/customer/purchases" };
    case "receipt": return { text: t("msgReceipt", fact.number), more: fact.reason ? t(DECLINED[fact.reason]) : undefined, href: "/customer/purchases" };
    case "points": return { text: t("msgPoints", portalNumber(fact.points)), href: "/customer/points" };
    case "card_ends": return { text: t("msgCardEnds", day(fact.on)), href: "/customer/card" };
    case "stay": return { text: t(STAY[fact.status], fact.place, day(fact.from), day(fact.to)), href: "/customer/bookings" };
    case "table": return { text: t(TABLE[fact.status], fact.place, day(fact.date), portalTime(fact.time)), href: "/customer/bookings" };
    case "offer": return { text: t("bookMsgOffer", fact.place, day(fact.night), portalDateTime(language, fact.until)), href: "/customer/bookings" };
  }
}

export function MessagesView({ t, language, messages }: ViewProps & { messages: PortalMessage[] }) {
  return (
    <>
      <PageHead title={t("msgTitle")} lead={t("msgLead", MESSAGE_DAYS)} />
      <div className="member-band member-band--narrow">
        {messages.length
          ? <MessageList newWord={t("msgNew")} items={messages.map((message) => ({ id: message.id, day: portalDate(language, message.on), unread: message.unread, ...wordsOf(message, t, language) }))} />
          : <p className="member-lead">{t("msgNone")}</p>}
      </div>
    </>
  );
}
