import { Suspense } from "react";
import { MemberScreen, type ViewProps } from "@/panels/customer/member-screen";
import { pageTitle } from "@/panels/customer/page-title";
import { PageSkeleton } from "@/panels/customer/skeletons";
import { StayRequestView } from "@/panels/customer/views/request-views";
import { currentPortalSession } from "@/server/auth/portal-session";
import { loadMemberBookings } from "@/server/services/booking-member";

export const generateMetadata = pageTitle("bookRoom");

/** Drawn only after MemberScreen checked who is signed in. */
async function StayScreen(props: ViewProps) {
  // The same request already read the session, so this asks nothing new.
  const session = await currentPortalSession();
  if (!session) return null;
  return <StayRequestView {...props} bookings={props.overview.notice ? null : await loadMemberBookings(session)} />;
}

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton of="stay" />}>
      <MemberScreen view={StayScreen} />
    </Suspense>
  );
}
