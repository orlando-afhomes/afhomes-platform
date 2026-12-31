import { Suspense } from "react";
import { MemberScreen, type ViewProps } from "@/panels/customer/member-screen";
import { pageTitle } from "@/panels/customer/page-title";
import { PageSkeleton } from "@/panels/customer/skeletons";
import { MessagesView } from "@/panels/customer/views/messages-view";
import { currentPortalSession } from "@/server/auth/portal-session";
import { loadMessages } from "@/server/services/portal-messages";

export const generateMetadata = pageTitle("msgTitle");

/** Drawn only after MemberScreen checked who is signed in. */
async function MessagesScreen(props: ViewProps) {
  const session = await currentPortalSession();
  if (!session) return null;
  return <MessagesView {...props} messages={await loadMessages(session)} />;
}

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton of="messages" />}>
      <MemberScreen view={MessagesScreen} />
    </Suspense>
  );
}
