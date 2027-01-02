import { Suspense } from "react";
import { MemberScreen, type ViewProps } from "@/panels/customer/member-screen";
import { pageTitle } from "@/panels/customer/page-title";
import { PageSkeleton } from "@/panels/customer/skeletons";
import { BookingsView } from "@/panels/customer/views/bookings-view";
import { currentPortalSession } from "@/server/auth/portal-session";
import { loadMemberBookings } from "@/server/services/booking-member";

export const generateMetadata = pageTitle("bookTitle");

/** Drawn only after MemberScreen checked who is signed in. */
async function BookingsScreen(props: ViewProps) {
  // The same request already read the session, so this asks nothing new.
  const session = await currentPortalSession();
  if (!session) return null;
  return <BookingsView {...props} bookings={await loadMemberBookings(session)} />;
}

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton of="bookings" />}>
      <MemberScreen view={BookingsScreen} />
    </Suspense>
  );
}
