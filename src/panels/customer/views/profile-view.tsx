import { pickText, portalDate } from "@/modules/customer-portal/text";
import type { ViewProps } from "../member-screen";
import { PhotoButton } from "../photo-button";
import { PHOTO_KEYS } from "../photo-text";
import { LanguageChoice, SizeChoice } from "../preferences";
import { SignOutButton } from "../sign-out";

export function ProfileView({ overview, t, language, size }: ViewProps) {
  const { member } = overview;
  return (
    <>
      <section className="member-head member-head--profile">
        <h1>{t("myProfile")}</h1>
        <PhotoButton name={member.displayName} tier={member.tier} photoUrl={member.photoUrl} language={language} text={pickText(language, PHOTO_KEYS)} />
      </section>
      <div className="member-band member-columns">
        <section aria-labelledby="profile-details" className="member-column">
          <h2 id="profile-details">{t("myDetails")}</h2>
          <dl className="member-panel member-facts">
            <div><dt>{t("name")}</dt><dd translate="no">{member.displayName}</dd></div>
            <div><dt>{t("vipNumber")}</dt><dd className="member-facts__number" translate="no">{member.vipNumber}</dd></div>
            {member.appOpenedOn ? <div><dt>{t("appOpened")}</dt><dd>{portalDate(language, member.appOpenedOn)}</dd></div> : null}
          </dl>
          {member.appOpenedOn ? <p>{t("appOpenedNote")}</p> : null}
          <p>{t("nameChange")}</p>
        </section>
        <div className="member-column">
          <h2>{t("language")}</h2>
          <LanguageChoice language={language} label={t("language")} />
          <h2>{t("textSize")}</h2>
          <SizeChoice size={size} label={t("textSize")} text={{ normal: t("sizeNormal"), large: t("sizeLarge"), extra: t("sizeExtra") }} />
          <div className="member-leave">
            <p>{t("signOutNote")}</p>
            <SignOutButton text={pickText(language, ["signOut", "noInternet", "serverError"])} />
          </div>
        </div>
      </div>
    </>
  );
}
