import { CircleQuestionMark } from "lucide-react";
import { portalTranslate } from "@/modules/customer-portal/text";
import { CallLink } from "./call-link";
import { readPrefs } from "./server-prefs";

export async function WrongAddress() {
  const t = portalTranslate((await readPrefs()).language);
  return (
    <section className="member-band member-empty">
      <CircleQuestionMark aria-hidden="true" />
      <h1>{t("noPage")}</h1>
      <p className="member-lead">{t("noPageText")}</p>
      {/* A plain link on purpose: a full page load always works from an unknown address. */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/customer" className="member-button">{t("goHome")}</a>
      <CallLink t={t} quiet />
    </section>
  );
}
