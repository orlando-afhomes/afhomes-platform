import { Suspense } from "react";
import { MemberScreen, type ViewProps } from "@/panels/customer/member-screen";
import { pageTitle } from "@/panels/customer/page-title";
import { PageSkeleton } from "@/panels/customer/skeletons";
import { PlacesView } from "@/panels/customer/views/places-view";
import { bookablePlaces } from "@/server/services/booking-member";

export const generateMetadata = pageTitle("placesTitle");

/** Drawn only after MemberScreen checked who is signed in. */
async function PlacesScreen(props: ViewProps) {
  return <PlacesView {...props} bookable={await bookablePlaces()} />;
}

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton of="places" />}>
      <MemberScreen view={PlacesScreen} />
    </Suspense>
  );
}
