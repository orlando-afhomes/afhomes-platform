import "server-only";
import { familyView } from "@/modules/customer-portal/family";
import { buildOverview } from "@/modules/customer-portal/overview";
import type { FamilyOverview } from "@/modules/customer-portal/types";
import type { FamilySession } from "@/server/auth/family-session";
import { loadMembershipRecord } from "@/server/repositories/records";
import { today } from "@/server/services/common";
import { computeLedger } from "@/server/services/stay-ledger";

/** Everything the second cardholder may see of the shared card. It takes only their resolved session and never writes. */
export async function loadFamilyOverview({ membership, holder }: FamilySession): Promise<FamilyOverview> {
  const asOf = today();
  const record = await loadMembershipRecord(membership.id, membership.productCode);
  const benefits = record.contract?.benefits;
  const overview = buildOverview({
    membership,
    customer: { displayName: holder.displayName, firstName: holder.firstName },
    tier: record.tier,
    ledger: record.contract ? computeLedger(membership, record.contract, record, asOf) : null,
    giftPoints: benefits ? { weekday: benefits.weekdayPointsPerCycle, weekend: benefits.weekendPointsPerCycle } : null,
    spends: record.spends, refunds: record.refunds, waivers: record.waivers,
    // Points the main cardholder has not claimed yet are counted, so this total is the one staff see.
    claimedGifts: [], autoClaim: true,
    discountPercent: benefits?.vipDiscountPercent ?? null,
    today: asOf,
    // The main cardholder's own things are not even put in.
    photoUrl: null, openedAt: null, uses: [], places: {}, receipts: [], cardCode: "",
  });
  return familyView(overview, membership.cardState?.qr?.supplementary ?? null);
}
