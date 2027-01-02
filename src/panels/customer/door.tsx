import Image from "next/image";
import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";
import { portalTranslate, type PortalTranslate } from "@/modules/customer-portal/text";
import type { PortalLanguage } from "@/modules/customer-portal/types";
import { currentFamilySession, familyAppOn } from "@/server/auth/family-session";
import { currentPortalSession } from "@/server/auth/portal-session";
import { LanguageChoice } from "./preferences";
import { DoorSkeleton } from "./skeletons";
import { readPrefs } from "./server-prefs";

/** `familyOn`: the second cardholder of a Gold card can sign in too, so the main door shows the way. */
export type DoorProps = { t: PortalTranslate; language: PortalLanguage; familyOn?: boolean };

/**
 * The page outside: the hot spring on one side, the form on the other. Only the form waits for the server.
 * `family`: the door of the second cardholder, which exists only while that app is on.
 */
export function Door({ view, family = false }: { view: (props: DoorProps) => ReactNode; family?: boolean }) {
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
          <DoorView view={view} family={family} />
        </Suspense>
      </div>
    </main>
  );
}

async function DoorView({ view: View, family }: { view: (props: DoorProps) => ReactNode; family: boolean }) {
  const [{ language }, session] = await Promise.all([readPrefs(), family ? currentFamilySession() : currentPortalSession()]);
  const familyOn = familyAppOn();
  if (family && !familyOn) redirect("/customer/sign-in");
  if (session) redirect(family ? "/customer/family" : "/customer");
  const t = portalTranslate(language);
  return (
    <>
      <LanguageChoice language={language} label={t("language")} />
      <View t={t} language={language} familyOn={familyOn} />
    </>
  );
}
