import { portalDate, type PortalTextKey } from "@/modules/customer-portal/text";
import type { ViewProps } from "../member-screen";
import { VipCard } from "../vip-card";

const STATE = { hold: "stateHold", suspended: "stateSuspended", expired: "stateExpired" } as const satisfies Record<string, PortalTextKey>;

export function CardView({ overview, t, language }: ViewProps) {
  const { member, notice } = overview;
  const day = (date: string | null) => (date ? portalDate(language, date) : t("notRecorded"));
  return (
    <>
      <section className="member-wallet">
        <h1>{t("myCard")}</h1>
        <VipCard member={member} notice={notice} t={t} language={language} sizes="27rem" preload />
        <div className="member-wallet__counter">
          <h2>{t("atCounter")}</h2>
          {notice ? <p>{t("counterStopped")}</p> : (
            <ol className="member-steps">
              <li>{t("counter1")}</li>
              <li>{t("counter2")}</li>
              <li>{t("counter3")}</li>
            </ol>
          )}
          <p>{t("counterNote")}</p>
        </div>
      </section>
      <div className="member-band member-band--narrow">
        <dl className="member-panel member-facts">
          <div><dt>{t("vipNumber")}</dt><dd className="member-facts__number" translate="no">{member.vipNumber}</dd></div>
          <div><dt>{t("status")}</dt><dd>{t(notice ? STATE[notice] : "stateActive")}</dd></div>
          <div><dt>{t(notice === "expired" ? "expired" : "expires")}</dt><dd>{day(member.validUntil)}</dd></div>
          <div><dt>{t("activated")}</dt><dd>{day(member.activatedOn)}</dd></div>
          <div><dt>{t("pickedUp")}</dt><dd>{day(member.claimedOn)}</dd></div>
        </dl>
      </div>
    </>
  );
}
