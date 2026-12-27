import Image from "next/image";
import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";
import { portalTranslate, type PortalTranslate } from "@/modules/customer-portal/text";
import type { PortalLanguage } from "@/modules/customer-portal/types";
import { currentPortalSession } from "@/server/auth/portal-session";
import { LanguageChoice } from "./preferences";
import { DoorSkeleton } from "./skeletons";
import { readPrefs } from "./server-prefs";

export type DoorProps = { t: PortalTranslate; language: PortalLanguage };

/** The page outside: the hot spring on one side, the form on the other. Only the form waits for the server. */
export function Door({ view }: { view: (props: DoorProps) => ReactNode }) {
  return (
    <main className="member-door">
      <div className="member-door__photo">
        <Image src="/images/site/resort/18.webp" alt="" fill preload sizes="(min-width: 62rem) 55vw, 100vw" />
        {/* A plain link on purpose: the website needs a full page load after a member page. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" className="member-door__brand">
          <Image src="/images/logo.png" alt="" width={2249} height={2560} sizes="64px" />
          <span>AFhomes</span>
        </a>
      </div>
      <div className="member-door__panel">
        <Suspense fallback={<DoorSkeleton />}>
          <DoorView view={view} />
        </Suspense>
      </div>
    </main>
  );
}

async function DoorView({ view: View }: { view: (props: DoorProps) => ReactNode }) {
  const [{ language }, session] = await Promise.all([readPrefs(), currentPortalSession()]);
  if (session) redirect("/customer");
  const t = portalTranslate(language);
  return (
    <>
      <LanguageChoice language={language} label={t("language")} />
      <View t={t} language={language} />
    </>
  );
}
