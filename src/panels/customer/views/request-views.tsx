import { MAX_OPEN_STAYS } from "@/modules/booking/rules";
import type { MemberBookings } from "@/modules/booking/types";
import { pickText } from "@/modules/customer-portal/text";
import { STAY_KEYS, TABLE_KEYS } from "../booking-text";
import { CallLink } from "../call-link";
import type { ViewProps } from "../member-screen";
import { PageHead } from "../page-head";
import { StayForm } from "../stay-form";
import { TableForm } from "../table-form";
import { bookable } from "./bookings-view";

/** `bookings` is null for a stopped card: it is not read at all. */
type Props = ViewProps & { bookings: MemberBookings | null };

export function StayRequestView({ overview, t, language, bookings }: Props) {
  const stopped = overview.notice !== null || !bookings || bookings.blocked === "card" || !bookings.window;
  const problem = stopped ? "bookBlocked" : !bookable(bookings).rooms ? "bookNothingOpen" : bookings.blocked === "limit_stays" ? "bookLimit" : null;
  return (
    <>
      <PageHead title={t("bookRoom")} lead={problem ? undefined : t("bookRoomLead")} />
      <div className="member-band member-band--narrow">
        {problem ? <><p className="member-lead">{t(problem, MAX_OPEN_STAYS)}</p>{overview.notice ? null : <CallLink t={t} />}</> : <StayForm bookings={bookings!} language={language} text={pickText(language, STAY_KEYS)} />}
      </div>
    </>
  );
}

export function TableRequestView({ overview, t, language, bookings }: Props) {
  const stopped = overview.notice !== null || !bookings || bookings.blocked === "card" || !bookings.window;
  const problem = stopped ? "bookBlocked" : !bookable(bookings).tables ? "bookNothingOpen" : null;
  return (
    <>
      <PageHead title={t("bookTable")} lead={problem ? undefined : t("bookTableLead")} />
      <div className="member-band member-band--narrow">
        {problem ? <><p className="member-lead">{t(problem)}</p>{overview.notice ? null : <CallLink t={t} />}</> : <TableForm bookings={bookings!} language={language} text={pickText(language, TABLE_KEYS)} />}
      </div>
    </>
  );
}
