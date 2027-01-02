import type { VenueKey } from "@/modules/booking/types";
import { HOTEL, KEY_OFFERINGS, RESORT_AMENITIES, RESORT_PAGE, RESTAURANT_PAGE, ROOMS, type SiteImage } from "@/modules/public-site/content/experiences";
import type { PortalTextKey } from "./text";

/** A picture with its caption: words in both languages, or the name of a room type, which is never translated. */
export type TourStop = { image: string } & ({ text: PortalTextKey } | { name: string });

const HOTEL_PICTURES = [...HOTEL.gallery, ...HOTEL.lounge.items.map((item) => item.image)];
const RESORT_PICTURES = [RESORT_PAGE.hero.image, ...RESORT_AMENITIES, ...KEY_OFFERINGS.map((item) => item.image)];
const ROOM_PICTURES = ROOMS.flatMap((room) => room.photos);

/** Only pictures the public site already shows, found there by file name. One that the site drops leaves the tour too. */
const find = (pictures: readonly (SiteImage | undefined)[], file: string) => pictures.find((item) => item?.src.endsWith(`/${file}.webp`))?.src;
const stop = (pictures: readonly (SiteImage | undefined)[], file: string, text: PortalTextKey): TourStop[] => {
  const image = find(pictures, file);
  return image ? [{ image, text }] : [];
};
/** The other picture of these rooms has old prices printed on it. */
const room = (id: string, file: string): TourStop[] => {
  const image = find(ROOM_PICTURES, file);
  const name = ROOMS.find((item) => item.id === id)?.name;
  return image && name ? [{ image, name }] : [];
};

export const TOUR: readonly { place: VenueKey; stops: readonly TourStop[] }[] = [
  { place: "alm", stops: [{ image: RESTAURANT_PAGE.hero.image.src, text: "tourAlm1" }] },
  { place: "hotel", stops: [
    ...stop(HOTEL_PICTURES, "room-1024x683", "tourHotel1"), ...stop(HOTEL_PICTURES, "reception-1024x683", "tourHotel2"),
    ...stop(HOTEL_PICTURES, "2-coffee-wine-bar-1-1024x683", "tourHotel3"), ...stop(HOTEL_PICTURES, "sauna-1024x683", "tourHotel4"),
  ] },
  { place: "resort", stops: [
    ...stop(RESORT_PICTURES, "arial-1-scaled", "tourResort1"), ...stop(RESORT_PICTURES, "amenities-w-entrance1", "tourResort2"), ...stop(RESORT_PICTURES, "18", "tourResort3"),
    ...stop(RESORT_PICTURES, "amenities-w-pool-with-slides1", "tourResort4"), ...stop(RESORT_PICTURES, "amenities-w-pool-with-fountain", "tourResort5"),
    ...stop(RESORT_PICTURES, "amenities-w-glamping-pool1", "tourResort6"), ...stop(RESORT_PICTURES, "amenities-w-park1", "tourResort7"), ...stop(RESORT_PICTURES, "amenities-w-playground1", "tourResort8"),
    ...room("king-villa", "king-villa-top-1"), ...room("premier-a-frame", "a-frame-6-min"),
  ] },
];
