import Link from "next/link";
import { MAX_OPEN_STAYS, OPEN_STAYS } from "@/modules/booking/rules";
import type { MemberBookings, MemberStay, MemberTable, MemberWait, StayStatus, TableStatus } from "@/modules/booking/types";
import { pickText, portalDate, portalDateTime, portalNumber, portalTime, type PortalTextKey } from "@/modules/customer-portal/text";
import { BookingAction } from "../booking-action";
import { FAILURE_KEYS } from "../booking-text";
import { CallLink } from "../call-link";
import { shortPeso } from "../format";
import type { ViewProps } from "../member-screen";
import { PageHead } from "../page-head";

const STAY_STATUS: Record<StayStatus, PortalTextKey> = {
  requested: "bookRequested", pending_payment: "bookPayment", confirmed: "bookConfirmed", checked_in: "bookCheckedIn", completed: "bookCompleted", cancelled: "bookCancelled",
  late_cancelled: "bookLateCancelled", no_show: "bookMissed", declined: "bookDeclined", lapsed: "bookLapsed", transfer_cancelled: "bookTransferred",
};
const TABLE_STATUS: Record<TableStatus, PortalTextKey> = {
  requested: "bookRequested", confirmed: "bookConfirmed", completed: "bookCompleted", missed: "bookMissed", cancelled: "bookCancelled", declined: "bookDeclined", lapsed: "bookLapsed",
};
/** Old bookings shown; the office keeps the rest. */
const EARLIER = 6;

/** What can be asked for now. A place that is not open shows nothing. */
export function bookable(bookings: MemberBookings): { rooms: boolean; tables: boolean } {
  return {
    rooms: bookings.venues.some((venue) => venue.kind === "rooms" && venue.open && bookings.rooms.some((room) => room.venueKey === venue.key)),
    tables: bookings.venues.some((venue) => venue.kind === "tables" && venue.open && venue.tableTimes.length > 0),
  };
}

type Seen = Pick<ViewProps, "t" | "language"> & { bookings: MemberBookings };

export function BookingsView({ overview, t, language, bookings }: ViewProps & { bookings: MemberBookings }) {
  const open = bookable(bookings);
  const blocked = overview.notice !== null || bookings.blocked === "card";
  const seen = { t, language, bookings };
  const stayOpen = (stay: MemberStay) => OPEN_STAYS.includes(stay.status);
  const tableOpen = (table: MemberTable) => table.status === "requested" || (table.status === "confirmed" && table.canCancel);
  const coming = [...bookings.stays.filter(stayOpen).map((stay) => ({ date: stay.checkIn, node: <Stay key={stay.id} stay={stay} {...seen} /> })),
    ...bookings.tables.filter(tableOpen).map((table) => ({ date: table.date, node: <Table key={table.id} table={table} {...seen} /> }))].sort((a, b) => a.date.localeCompare(b.date));
  const earlier = [...bookings.stays.filter((stay) => !stayOpen(stay)).map((stay) => ({ date: stay.checkIn, node: <Stay key={stay.id} stay={stay} {...seen} /> })),
    ...bookings.tables.filter((table) => !tableOpen(table)).map((table) => ({ date: table.date, node: <Table key={table.id} table={table} {...seen} /> }))].sort((a, b) => b.date.localeCompare(a.date)).slice(0, EARLIER);
  const nothingOpen = !open.rooms && !open.tables;
  return (
    <>
      <PageHead title={t("bookTitle")} lead={nothingOpen ? undefined : t("bookLead")} />
      <div className="member-band member-band--narrow">
        {nothingOpen ? (
          <section aria-labelledby="book-closed" className="member-column">
            <h2 id="book-closed">{t("bookNothingOpen")}</h2>
            <p className="member-lead">{t("bookNothingOpenText")}</p>
            {overview.notice ? null : <CallLink t={t} quiet />}
          </section>
        ) : blocked ? (
          // The notice above already says why, with the call button.
          overview.notice ? null : <><p className="member-lead">{t("bookBlocked")}</p><CallLink t={t} /></>
        ) : (
          <div className="member-column">
            {open.rooms && bookings.blocked === "limit_stays" ? <p>{t("bookLimit", MAX_OPEN_STAYS)}</p> : null}
            {open.rooms && !bookings.blocked ? <Link href="/customer/bookings/room" className="member-button">{t("bookRoom")}</Link> : null}
            {open.tables ? <Link href="/customer/bookings/table" className="member-button">{t("bookTable")}</Link> : null}
          </div>
        )}
        {bookings.waits.length ? (
          <section aria-labelledby="book-waits" className="member-column">
            <h2 id="book-waits">{t("bookWaits")}</h2>
            {bookings.waits.map((wait) => <Wait key={wait.id} wait={wait} blocked={bookings.blocked !== null || blocked} {...seen} />)}
          </section>
        ) : null}
        <section aria-labelledby="book-coming" className="member-column">
          <h2 id="book-coming">{t("bookComing")}</h2>
          {coming.length ? coming.map((item) => item.node) : <p className="member-lead">{t("bookNone")}</p>}
        </section>
        {earlier.length ? (
          <section aria-labelledby="book-earlier" className="member-column">
            <h2 id="book-earlier">{t("bookEarlier")}</h2>
            {earlier.map((item) => item.node)}
          </section>
        ) : null}
      </div>
    </>
  );
}

function Stay({ stay, t, language, bookings }: Seen & { stay: MemberStay }) {
  const points = stay.weekdayPoints + stay.weekendPoints;
  const money = stay.moneyCentavos === null ? null : shortPeso(stay.moneyCentavos);
  const open = OPEN_STAYS.includes(stay.status);
  const paid = stay.moneyPaid && money ? t("bookMoneyContact", money) : null;
  const ended = !open && stay.status !== "completed";
  const venue = bookings.venues.find((item) => item.key === stay.venueKey);
  const status = stay.status === "cancelled" && stay.endedByStaff ? "bookByUs" : STAY_STATUS[stay.status];
  return (
    <article className="member-panel member-booking">
      <h3 translate="no">{stay.roomName}</h3>
      <p className="member-booking__status">{t(status)}</p>
      <dl className="member-facts">
        {venue ? <div><dt>{t("bookPlace")}</dt><dd translate="no">{venue.name}</dd></div> : null}
        <div><dt>{t("bookArrive")}</dt><dd>{portalDate(language, stay.checkIn)}</dd></div>
        <div><dt>{t("bookLeave")}</dt><dd>{portalDate(language, stay.checkOut)}</dd></div>
        <div><dt>{t("bookGuests")}</dt><dd>{stay.guests}</dd></div>
        {points ? <div><dt>{t("points")}</dt><dd>{portalNumber(points)}</dd></div> : null}
        {stay.moneyNights ? <div><dt>{t(ended && paid ? "bookYouPaid" : "youPay")}</dt><dd>{money ?? t("bookPriceLater")}</dd></div> : null}
        {stay.note ? <div><dt>{t("bookYourNote")}</dt><dd translate="no">{stay.note}</dd></div> : null}
        <div><dt>{t("bookNumber")}</dt><dd className="member-facts__number" translate="no">{stay.reference}</dd></div>
      </dl>
      {stay.status === "pending_payment" && money && !stay.moneyPaid ? <p>{t("bookPayNow", money)}</p> : null}
      {open && stay.moneyPaid ? <p>{t("bookPaid")}</p> : null}
      {ended && paid ? <p>{paid}</p> : null}
      {open && stay.provisional ? <p>{t("bookFirst")}</p> : null}
      {open && stay.provisional && bookings.firstStayNeedsCentavos ? <p>{t("bookFirstNeeds", shortPeso(bookings.firstStayNeedsCentavos))}</p> : null}
      {stay.status === "confirmed" && !stay.provisional && points && stay.cancel === "free" ? <p>{t("bookFreeUntil", portalDateTime(language, stay.cutoffAt), portalNumber(points))}</p> : null}
      {stay.cancel ? (
        <BookingAction
          path={`bookings/stays/${stay.id}/cancel`}
          expected={stay.cancel}
          text={pickText(language, FAILURE_KEYS)}
          words={{ open: t("bookCancelStay"), sure: [stay.cancel === "late" ? t("bookSureLate", portalNumber(points)) : t("bookSureFree"), paid].filter(Boolean).join(" "), yes: t(stay.cancel === "late" ? "bookYesLose" : "bookYesCancel"), no: t("bookKeep") }}
        />
      ) : null}
    </article>
  );
}

function Table({ table, t, language, bookings }: Seen & { table: MemberTable }) {
  const venue = bookings.venues.find((item) => item.key === table.venueKey);
  return (
    <article className="member-panel member-booking">
      <h3 translate="no">{venue?.name}</h3>
      <p className="member-booking__status">{t(TABLE_STATUS[table.status])}</p>
      <dl className="member-facts">
        <div><dt>{t("bookDay")}</dt><dd>{portalDate(language, table.date)}</dd></div>
        <div><dt>{t("bookTime")}</dt><dd>{portalTime(table.time)}</dd></div>
        <div><dt>{t("bookPeople")}</dt><dd>{table.people}</dd></div>
        {table.note ? <div><dt>{t("bookYourNote")}</dt><dd translate="no">{table.note}</dd></div> : null}
        <div><dt>{t("bookNumber")}</dt><dd className="member-facts__number" translate="no">{table.reference}</dd></div>
      </dl>
      {table.canCancel ? (
        <BookingAction path={`bookings/tables/${table.id}/cancel`} text={pickText(language, FAILURE_KEYS)} words={{ open: t("bookCancelTable"), sure: t("bookSureTable"), yes: t("bookYesCancel"), no: t("bookKeep") }} />
      ) : null}
    </article>
  );
}

function Wait({ wait, blocked, t, language }: Seen & { wait: MemberWait; blocked: boolean }) {
  return (
    <article className="member-panel member-booking">
      <h3 translate="no">{wait.roomName}</h3>
      <p className="member-booking__status">{wait.status === "offered" && wait.offeredUntil ? t("bookOffered", portalDateTime(language, wait.offeredUntil)) : t("bookOnList")}</p>
      <p>{portalDate(language, wait.date)}</p>
      {wait.status === "offered" && !blocked ? <Link href={`/customer/bookings/room?room=${wait.roomKey}&date=${wait.date}`} className="member-button">{t("bookOfferAsk")}</Link> : null}
      <BookingAction path={`bookings/waits/${wait.id}/cancel`} text={pickText(language, FAILURE_KEYS)} words={{ open: t("bookLeaveList"), sure: t("bookSureList"), yes: t("bookYesLeave"), no: t("bookKeep") }} />
    </article>
  );
}
