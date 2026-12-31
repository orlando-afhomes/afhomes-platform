import { Suspense } from "react";
import { MemberScreen, type ViewProps } from "@/panels/customer/member-screen";
import { pageTitle } from "@/panels/customer/page-title";
import { PageSkeleton } from "@/panels/customer/skeletons";
import { TableRequestView } from "@/panels/customer/views/request-views";
import { currentPortalSession } from "@/server/auth/portal-session";
import { loadMemberBookings } from "@/server/services/booking-member";

export const generateMetadata = pageTitle("bookTable");

/** Drawn only after MemberScreen checked who is signed in. */
async function TableScreen(props: ViewProps) {
  // The same request already read the session, so this asks nothing new.
  const session = await currentPortalSession();
  if (!session) return null;
  return <TableRequestView {...props} bookings={props.overview.notice ? null : await loadMemberBookings(session)} />;
}

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton of="table" />}>
      <MemberScreen view={TableScreen} />
    </Suspense>
  );
}
