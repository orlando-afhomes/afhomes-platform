import { Suspense } from "react";
import { MemberScreen, type ViewProps } from "@/panels/customer/member-screen";
import { pageTitle } from "@/panels/customer/page-title";
import { PageSkeleton } from "@/panels/customer/skeletons";
import { TourView } from "@/panels/customer/views/tour-view";
import { bookablePlaces } from "@/server/services/booking-member";

export const generateMetadata = pageTitle("tourTitle");

/** Drawn only after MemberScreen checked who is signed in. */
async function TourScreen(props: ViewProps) {
  return <TourView {...props} bookable={await bookablePlaces()} />;
}

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton of="tour" />}>
      <MemberScreen view={TourScreen} />
    </Suspense>
  );
}
