import Link from "next/link";
import { ChevronRight, Gift } from "lucide-react";
import { portalNumber, type PortalTranslate } from "@/modules/customer-portal/text";
import type { PortalClaim } from "@/modules/customer-portal/types";

/** The gold way to the points that wait to be claimed. */
export function ClaimBand({ claim, t }: { claim: PortalClaim; t: PortalTranslate }) {
  if (!claim.total) return null;
  return (
    <Link href="/customer/claim" className="member-button member-button--gold member-claim-band">
      <Gift aria-hidden="true" />
      <span>{t("claimReady", portalNumber(claim.total))}</span>
      <ChevronRight aria-hidden="true" />
    </Link>
  );
}
