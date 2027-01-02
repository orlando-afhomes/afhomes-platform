import { Suspense } from "react";
import { FamilyScreen, type FamilyProps } from "@/panels/customer/family-screen";
import { pageTitle } from "@/panels/customer/page-title";
import { PageSkeleton } from "@/panels/customer/skeletons";
import { PlacesView } from "@/panels/customer/views/places-view";
import { bookablePlaces } from "@/server/services/booking-member";

export const generateMetadata = pageTitle("placesTitle");

/** Drawn only after FamilyScreen checked who is signed in. */
async function FamilyPlaces({ overview, t }: FamilyProps) {
  return <PlacesView overview={overview} t={t} bookable={await bookablePlaces()} asks={false} />;
}

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton of="places" />}>
      <FamilyScreen view={FamilyPlaces} />
    </Suspense>
  );
}
