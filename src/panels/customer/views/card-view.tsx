import { portalDate, type PortalTextKey } from "@/modules/customer-portal/text";
import { CallLink } from "../call-link";
import { CardQr } from "../card-qr";
import { shortPeso } from "../format";
import type { ViewProps } from "../member-screen";
import { PageLink } from "../page-link";
import { VipCard } from "../vip-card";

const STATE = { hold: "stateHold", suspended: "stateSuspended", expired: "stateExpired", stopped: "stateStopped" } as const satisfies Record<string, PortalTextKey>;

export function CardView({ overview, t, language }: ViewProps) {
  const { member, notice, cardCode } = overview;
  const checking = overview.purchases.find((bill) => bill.status === "checking");
  const day = (date: string | null) => (date ? portalDate(language, date) : t("notRecorded"));
  return (
    <>
      <section className="member-wallet">
        <h1>{t("myCard")}</h1>
        <VipCard member={member} notice={notice} t={t} language={language} sizes="(min-width: 62rem) 24rem, 16rem" preload />
        {cardCode ? (
          <div className="member-qr">
            <CardQr code={cardCode} label={t("qrLabel")} />
            <p className="member-qr__holder" translate="no">{member.displayName}</p>
            <p translate="no">{member.vipNumber}</p>
          </div>
        ) : null}
        <div className="member-wallet__counter">
          <h2>{t("atCounter")}</h2>
          {cardCode ? (
            <>
              <ol className="member-steps">
                <li>{t("counter1")}</li>
                {member.discountPercent === null ? null : <li>{t("counter2", member.discountPercent)}</li>}
                <li>{t("counter3")}</li>
              </ol>
              <p>{t("counterNote")}</p>
              <div>
                {checking ? <PageLink href="/customer/purchases">{t("checkingBill", shortPeso(checking.amountCentavos), portalDate(language, checking.date))}</PageLink> : null}
                <PageLink href="/customer/buy">{t("buyTitle")}</PageLink>
              </div>
            </>
          ) : (
            <>
              <p>{t("counterStopped")}</p>
              <CallLink t={t} />
            </>
          )}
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
