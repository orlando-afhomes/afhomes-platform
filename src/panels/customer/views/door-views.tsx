import Link from "next/link";
import { pickText } from "@/modules/customer-portal/text";
import { ActivateForm } from "../activate-form";
import { CallLink } from "../call-link";
import type { DoorProps } from "../door";
import { FAILURE_KEYS } from "../door-text";
import { SignInForm } from "../sign-in";

export function SignInView({ t, language }: DoorProps) {
  return (
    <>
      <div className="member-door__heading">
        <h1>{t("welcomeBack")}</h1>
        <p className="member-lead">{t("signInLead")}</p>
      </div>
      <SignInForm language={language} text={pickText(language, [...FAILURE_KEYS, "vipNumber", "vipNumberHint", "vipNumberExample", "pinExample", "pin", "pinHint", "showPin", "hidePin", "remember", "signIn", "needVip", "needPin", "signInFailed"])} />
      <Link href="/customer/activate" className="member-button member-button--quiet">{t("haveCode")}</Link>
      <details className="member-fold">
        <summary>{t("forgotTitle")}</summary>
        <p>{t("forgotText")}</p>
        <CallLink t={t} quiet />
      </details>
    </>
  );
}

export function ActivateView({ t, language }: DoorProps) {
  const text = {
    ...pickText(language, [
      ...FAILURE_KEYS, "vipNumber", "vipNumberHint", "vipNumberExample", "codeExample", "pinExample", "code", "codeHint", "next", "back", "choosePin", "choosePinLead", "newPin", "againPin", "showPin", "hidePin",
      "ruleSix", "ruleSimple", "ruleBirthday", "ruleSame", "ruleDone", "ruleOpen", "openApp", "needVip", "needCode", "pinFormat", "pinSimple", "pinWeak", "pinDifferent", "codeFailed", "maybeOpen", "signIn", "welcome", "activateLead",
    ]),
    step1: t("step", 1, 2),
    step2: t("step", 2, 2),
  };
  const ways = [[t("way1"), t("way1Text")], [t("way2"), t("way2Text")], [t("way3"), t("way3Text")], [t("way4"), t("way4Text")]];
  return (
    <>
      <ActivateForm language={language} text={text} />
      <Link href="/customer/sign-in" className="member-button member-button--quiet">{t("havePin")}</Link>
      <details className="member-fold">
        <summary>{t("noCode")}</summary>
        <ol className="member-steps">
          {ways.map(([title, what]) => <li key={title}><span><strong>{title}</strong><br />{what}</span></li>)}
        </ol>
        <CallLink t={t} quiet />
      </details>
    </>
  );
}
