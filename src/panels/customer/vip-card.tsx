import Image from "next/image";
import { portalDate, type PortalTranslate } from "@/modules/customer-portal/text";
import type { PortalCardNotice, PortalLanguage, PortalMember } from "@/modules/customer-portal/types";

/**
 * The member's card. The printed art has sample names on it, so the "-foil" pictures are only its plain corner (680 by 429
 * pixels from 1000, 625) and the member's own words go on top.
 */
export function VipCard({ member, notice, t, language, sizes, preload }: { member: Pick<PortalMember, "tier" | "tierName" | "displayName" | "vipNumber" | "validUntil">; notice: PortalCardNotice; t: PortalTranslate; language: PortalLanguage; sizes: string; preload?: boolean }) {
  return (
    <div className={`member-vip member-vip--${member.tier}`} data-stopped={notice ? true : undefined}>
      <Image src={`/images/cards/${member.tier}-foil.webp`} alt="" fill preload={preload} sizes={sizes} className="member-vip__art" />
      <Image src="/images/logo.png" alt="" width={2249} height={2560} sizes="96px" className="member-vip__logo" />
      <div className="member-vip__top">
        <p className="member-vip__tier">{member.tierName}</p>
        <p className="member-vip__kind">{t("cardKind")}</p>
      </div>
      <div className="member-vip__bottom" translate="no">
        <p className="member-vip__name">{member.displayName}</p>
        <p className="member-vip__number">{member.vipNumber}</p>
        {member.validUntil ? <p className="member-vip__until">{t(notice === "expired" ? "expiredOn" : "expiresOn", portalDate(language, member.validUntil))}</p> : null}
      </div>
    </div>
  );
}
