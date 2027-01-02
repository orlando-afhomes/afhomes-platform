import type { MemberBookings } from "@/modules/booking/types";
import { PLACES } from "@/modules/customer-portal/places";
import { pickText } from "@/modules/customer-portal/text";
import { CallLink } from "../call-link";
import type { ViewProps } from "../member-screen";
import { PageHead } from "../page-head";
import { PlanForm } from "../plan-form";
import { PLAN_KEYS } from "../plan-text";

/** `bookings` is null for a stopped card: it is not read at all. */
export function PlanView({ overview, t, language, bookings }: ViewProps & { bookings: MemberBookings | null }) {
  const { member, notice } = overview;
  const ready = notice === null && bookings && bookings.blocked !== "card" && bookings.window ? bookings : null;
  return (
    <>
      <PageHead title={t("planTitle")} lead={ready ? t("planLead") : undefined} />
      <div className="member-band member-band--narrow">
        {ready ? (
          <PlanForm
            bookings={ready} language={language} text={pickText(language, PLAN_KEYS)}
            places={PLACES.map(({ key, name, open, status }) => ({ key, name, open, soon: t(status) }))}
            discount={member.discountPercent ? t("placeCard1", member.discountPercent) : t("buyNoDiscount")}
          />
        ) : <><p className="member-lead">{t("counterStopped")}</p>{notice ? null : <CallLink t={t} />}</>}
      </div>
    </>
  );
}
