import { Suspense } from "react";
import { MemberScreen, type ViewProps } from "@/panels/customer/member-screen";
import { PageLink } from "@/panels/customer/page-link";
import { pageTitle } from "@/panels/customer/page-title";
import { HomeSkeleton } from "@/panels/customer/skeletons";
import { HomeView } from "@/panels/customer/views/home-view";
import { currentPortalSession } from "@/server/auth/portal-session";
import { loadMessages } from "@/server/services/portal-messages";

export const generateMetadata = pageTitle("home");

/** The number of new messages. Home never waits for it, and never fails because of it. */
async function MessagesLink({ t }: Pick<ViewProps, "t">) {
  const session = await currentPortalSession();
  const count = session ? await loadMessages(session).then((messages) => messages.filter((message) => message.unread).length, (error: unknown) => {
    console.error("[portal] the new messages were not counted:", error instanceof Error ? error.message : "unknown error");
    return 0;
  }) : 0;
  return <PageLink href="/customer/messages" badge={count ? t("msgCount", count) : undefined}>{t("msgTitle")}</PageLink>;
}

const HomeScreen = (props: ViewProps) => (
  <HomeView {...props} messages={<Suspense fallback={<PageLink href="/customer/messages">{props.t("msgTitle")}</PageLink>}><MessagesLink t={props.t} /></Suspense>} />
);

export default function Page() {
  return (
    <Suspense fallback={<HomeSkeleton />}>
      <MemberScreen view={HomeScreen} />
    </Suspense>
  );
}
