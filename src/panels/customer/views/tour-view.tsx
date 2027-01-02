import Image from "next/image";
import type { VenueKey } from "@/modules/booking/types";
import { PLACES } from "@/modules/customer-portal/places";
import { TOUR } from "@/modules/customer-portal/tour";
import type { ViewProps } from "../member-screen";
import { PageHead } from "../page-head";
import { PageLink } from "../page-link";

/** Pictures of each place. `bookable`: the places an Administrator opened, which are never called "Opening soon". */
export function TourView({ t, bookable }: ViewProps & { bookable: readonly VenueKey[] }) {
  const tour = PLACES.map((place) => ({ place, stops: TOUR.find((item) => item.place === place.key)?.stops ?? [] }));
  return (
    <>
      <PageHead title={t("tourTitle")} lead={t("tourLead")} />
      <div className="member-band">
        <nav aria-label={t("tourTitle")}>
          {tour.map(({ place }) => <a key={place.key} href={`#tour-${place.key}`} className="member-more"><span translate="no">{place.name}</span></a>)}
        </nav>
        {tour.map(({ place, stops }) => {
          const open = place.open || bookable.includes(place.key);
          return (
            <section key={place.key} id={`tour-${place.key}`} aria-labelledby={`tour-${place.key}-name`} className="member-tour">
              <h2 id={`tour-${place.key}-name`} translate="no">{place.name}</h2>
              <p className={`member-tag member-tag--${open ? "current" : "checking"}`}>{t(open ? "placeOpen" : place.status)}</p>
              <div className="member-columns">
                {stops.map((stop) => (
                  <figure key={stop.image} className="member-place">
                    <div className="member-place__photo">
                      {/* The caption says what it is. */}
                      <Image src={stop.image} alt="" fill sizes="(min-width: 40rem) 24rem, 100vw" />
                      {place.drawing ? <span className="member-place__drawing">{t("rendering")}</span> : null}
                    </div>
                    {"name" in stop ? <figcaption translate="no">{stop.name}</figcaption> : <figcaption>{t(stop.text)}</figcaption>}
                  </figure>
                ))}
              </div>
            </section>
          );
        })}
        <PageLink href="/customer/places">{t("tourMore")}</PageLink>
      </div>
    </>
  );
}
