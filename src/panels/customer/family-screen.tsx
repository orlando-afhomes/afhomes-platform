import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { portalTranslate, type PortalTranslate } from "@/modules/customer-portal/text";
import type { FamilyOverview, PortalLanguage } from "@/modules/customer-portal/types";
import { currentFamilySession } from "@/server/auth/family-session";
import { loadFamilyOverview } from "@/server/services/family-view";
import { NoticeBand } from "./notice-band";
import type { TextSize } from "./prefs";
import { readPrefs } from "./server-prefs";

export type FamilyProps = { overview: FamilyOverview; t: PortalTranslate; language: PortalLanguage; size: TextSize; now: Date };

/** The one place that checks the second cardholder's own session, before any of their pages is drawn. */
export async function FamilyScreen({ view: View }: { view: (props: FamilyProps) => ReactNode }) {
  const [{ language, size }, session] = await Promise.all([readPrefs(), currentFamilySession()]);
  if (!session) redirect("/customer/family/sign-in");
  const overview = await loadFamilyOverview(session);
  const t = portalTranslate(language);
  return (
    <>
      <NoticeBand notice={overview.notice} t={t} />
      <View overview={overview} t={t} language={language} size={size} now={new Date()} />
    </>
  );
}
