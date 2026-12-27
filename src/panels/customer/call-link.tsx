import { Phone } from "lucide-react";
import type { PortalTranslate } from "@/modules/customer-portal/text";
import { PUBLIC_SUPPORT_INFO } from "@/modules/public-site/support-info";

/** Phones AFhomes with one tap. The number is written out for people who call from another phone. */
export function CallLink({ t, quiet = false }: { t: PortalTranslate; quiet?: boolean }) {
  return (
    <a href={PUBLIC_SUPPORT_INFO.phoneHref} className={`member-button member-call${quiet ? " member-button--quiet" : ""}`}>
      <Phone aria-hidden="true" />
      <span>
        {t("call")}
        <span className="member-call__number">{PUBLIC_SUPPORT_INFO.phone}</span>
      </span>
    </a>
  );
}
