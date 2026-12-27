import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { portalTranslate, type PortalTranslate } from "@/modules/customer-portal/text";
import type { PortalLanguage, PortalOverview } from "@/modules/customer-portal/types";
import { currentPortalSession } from "@/server/auth/portal-session";
import { loadPortalOverview } from "@/server/services/portal-view";
import { NoticeBand } from "./notice-band";
import type { TextSize } from "./prefs";
import { readPrefs } from "./server-prefs";

export type ViewProps = { overview: PortalOverview; t: PortalTranslate; language: PortalLanguage; size: TextSize; now: Date };

/** The one place that checks who is signed in and reads their record: once for each page view, before any page is drawn. */
export async function MemberScreen({ view: View }: { view: (props: ViewProps) => ReactNode }) {
  const [{ language, size }, session] = await Promise.all([readPrefs(), currentPortalSession()]);
  if (!session) redirect("/customer/sign-in");
  const overview = await loadPortalOverview(session);
  const t = portalTranslate(language);
  return (
    <>
      <NoticeBand notice={overview.notice} t={t} />
      <View overview={overview} t={t} language={language} size={size} now={new Date()} />
    </>
  );
}
