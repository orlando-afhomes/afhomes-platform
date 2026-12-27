import { Suspense, type ReactNode } from "react";
import { pickText } from "@/modules/customer-portal/text";
import { PUBLIC_SUPPORT_INFO } from "@/modules/public-site/support-info";
import { OfflineBar } from "./offline-bar";
import { readPrefs } from "./server-prefs";
import { TopBar } from "./top-bar";

/** Language and text size for everything inside. Only this part waits for the cookies; the plain frame shows at once. */
export function MemberShell({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<div className="member-root" aria-busy="true"><div className="member-bar" /></div>}>
      <PreferredShell>{children}</PreferredShell>
    </Suspense>
  );
}

async function PreferredShell({ children }: { children: ReactNode }) {
  const { language, size } = await readPrefs();
  return (
    <div className="member-root" lang={language} data-size={size}>
      <OfflineBar text={pickText(language, ["offline", "tryAgain"])} />
      {children}
    </div>
  );
}

/** The bar and tabs around every page of a signed-in member. They stay while the page inside changes. */
export async function MemberFrame({ children }: { children: ReactNode }) {
  const { language } = await readPrefs();
  return (
    <>
      <TopBar text={pickText(language, ["home", "points", "card", "profile", "back", "menu", "call", "callShort", "appName"])} phoneHref={PUBLIC_SUPPORT_INFO.phoneHref} />
      <main className="member-main">{children}</main>
    </>
  );
}
