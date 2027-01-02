import { Suspense } from "react";
import { MemberScreen, type ViewProps } from "@/panels/customer/member-screen";
import { pageTitle } from "@/panels/customer/page-title";
import { PageSkeleton } from "@/panels/customer/skeletons";
import { PlanView } from "@/panels/customer/views/plan-view";
import { currentPortalSession } from "@/server/auth/portal-session";
import { loadMemberBookings } from "@/server/services/booking-member";

export const generateMetadata = pageTitle("planTitle");

/** Drawn only after MemberScreen checked who is signed in. */
async function PlanScreen(props: ViewProps) {
  // The same request already read the session, so this asks nothing new.
  const session = await currentPortalSession();
  if (!session) return null;
  return <PlanView {...props} bookings={props.overview.notice ? null : await loadMemberBookings(session)} />;
}

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton of="plan" />}>
      <MemberScreen view={PlanScreen} />
    </Suspense>
  );
}
