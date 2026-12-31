import type { VenueKey } from "@/modules/booking/types";
import { HOTEL_PAGE, RESORT_PAGE, RESTAURANT_PAGE } from "@/modules/public-site/content/experiences";
import type { PortalTextKey } from "./text";

/**
 * The AFhomes places a VIP card works at, with only what the public site and the VIP agreement already say. A place that is not
 * open is never shown as open, and its services stand under "When it opens".
 */
export type Place = {
  key: VenueKey;
  name: string;
  image: string;
  /** The picture is a drawing of the design, not a photo. True until someone confirms that it is a real photo. */
  drawing: boolean;
  /** In full operation today. The other places open when an Administrator opens them for booking. */
  open: boolean;
  status: PortalTextKey;
  address: string;
  services: readonly PortalTextKey[];
  /** What a visitor must know before coming. */
  note: PortalTextKey;
};

const ALAMINOS = "Alaminos Commercial Complex, Maharlika Road, Brgy. San Juan, Alaminos, Laguna";

export const PLACES: readonly Place[] = [
  { key: "alm", name: RESTAURANT_PAGE.hero.title, image: RESTAURANT_PAGE.hero.image.src, drawing: true, open: true, status: "placeOpen", address: ALAMINOS, services: ["placeAlm1", "placeAlm2", "placeAlm3"], note: "placeAlmNote" },
  { key: "hotel", name: HOTEL_PAGE.hero.title, image: HOTEL_PAGE.hero.image.src, drawing: true, open: false, status: "placeSoon", address: ALAMINOS, services: ["placeHotel1", "placeHotel2", "placeHotel3"], note: "placeHotelNote" },
  { key: "resort", name: RESORT_PAGE.hero.title, image: RESORT_PAGE.hero.image.src, drawing: true, open: false, status: "placeBuilding", address: "Brgy. Perez, Calauan, Laguna", services: ["placeResort1", "placeResort2", "placeResort3"], note: "placeResortNote" },
];
