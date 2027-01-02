import Image from "next/image";
import type { VenueKey } from "@/modules/booking/types";
import { PLACES, type Place } from "@/modules/customer-portal/places";
import type { PortalTextKey, PortalTranslate } from "@/modules/customer-portal/text";
import { CallLink } from "../call-link";
import type { ViewProps } from "../member-screen";
import { PageHead } from "../page-head";
import { PageLink } from "../page-link";

const Lines = ({ keys, t }: { keys: readonly PortalTextKey[]; t: PortalTranslate }) => <ul className="member-list">{keys.map((key) => <li key={key}>{t(key)}</li>)}</ul>;

type PlacesProps = Pick<ViewProps, "t"> & {
  overview: { member: Pick<ViewProps["overview"]["member"], "discountPercent">; notice: ViewProps["overview"]["notice"] };
  /** The places an Administrator opened, where the app takes requests now. */
  bookable: readonly VenueKey[];
  /** False for the second cardholder, who can only look: no link to bookings or to the main cardholder's pages. */
  asks?: boolean;
};

export function PlacesView({ overview, t, bookable, asks = true }: PlacesProps) {
  const { member, notice } = overview;
  return (
    <>
      <PageHead title={t("placesTitle")} lead={t("placesLead")} />
      <div className="member-band member-columns">
        {PLACES.map((place) => <PlaceCard key={place.key} place={place} open={place.open || bookable.includes(place.key)} asks={asks && notice === null && bookable.includes(place.key)} t={t} />)}
        <section aria-labelledby="places-card" className="member-column">
          <h2 id="places-card">{t("placeCard")}</h2>
          <ul className="member-list">
            <li>{member.discountPercent === null ? t("buyNoDiscount") : t("placeCard1", member.discountPercent)}</li>
            <li>{t("placeCard2")}</li>
            <li>{t("placeCard3")}</li>
          </ul>
          <h2>{t("placeNoCut")}</h2>
          <Lines keys={["placeNoCut1", "placeNoCut2", "placeNoCut3", "placeNoCut4"]} t={t} />
          {asks ? <PageLink href="/customer/tour">{t("tourTitle")}</PageLink> : null}
          {notice ? null : <CallLink t={t} quiet />}
        </section>
      </div>
    </>
  );
}

function PlaceCard({ place, open, asks, t }: { place: Place; open: boolean; asks: boolean; t: PortalTranslate }) {
  return (
    <section aria-labelledby={`place-${place.key}`} className="member-place">
      <div className="member-place__photo">
        <Image src={place.image} alt="" fill sizes="(min-width: 40rem) 24rem, 100vw" />
        {place.drawing ? <span className="member-place__drawing">{t("rendering")}</span> : null}
      </div>
      <div className="member-place__words">
        <h2 id={`place-${place.key}`} translate="no">{place.name}</h2>
        <p className={`member-tag member-tag--${open ? "current" : "checking"}`}>{t(open ? "placeOpen" : place.status)}</p>
        <p translate="no">{place.address}</p>
        <h3>{t(open ? "placeEnjoy" : "placeWhenOpen")}</h3>
        <Lines keys={place.services} t={t} />
        {/* The note of a closed place says when it opens, which is wrong once it is open. */}
        {place.open || !open ? <p>{t(place.note)}</p> : null}
        {asks ? <PageLink href="/customer/bookings">{t("bookLink")}</PageLink> : null}
      </div>
    </section>
  );
}
