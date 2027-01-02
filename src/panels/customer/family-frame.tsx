import type { ReactNode } from "react";
import { pickText } from "@/modules/customer-portal/text";
import { PUBLIC_SUPPORT_INFO } from "@/modules/public-site/support-info";
import { FamilyBar } from "./family-bar";
import { readPrefs } from "./server-prefs";

/** The bar around the second cardholder's pages. They have no tabs. */
export async function FamilyFrame({ children }: { children: ReactNode }) {
  const { language } = await readPrefs();
  return (
    <>
      <FamilyBar text={pickText(language, ["back", "call", "callShort", "appName"])} phoneHref={PUBLIC_SUPPORT_INFO.phoneHref} />
      <main className="member-main member-main--plain">{children}</main>
    </>
  );
}
