import "server-only";
import { formatCardCode } from "@/modules/customer-portal/card-code";
import { buildOverview, receivedGiftYears } from "@/modules/customer-portal/overview";
import type { PortalOverview } from "@/modules/customer-portal/types";
import type { PortalSession } from "@/server/auth/portal-session";
import { cardCheck } from "@/server/security/portal-secret";
import { loadMembershipRecord } from "@/server/repositories/records";
import { today } from "@/server/services/common";
import { computeLedger } from "@/server/services/stay-ledger";

/** Everything the member screens show. It takes only the resolved session, reads once and never writes. */
export const loadPortalOverview = async (session: PortalSession): Promise<PortalOverview> => (await loadMemberRecord(session)).overview;

/** The same, with every yearly gift that arrived on the card, claimed or not. */
export async function loadMemberRecord(session: PortalSession): Promise<{ overview: PortalOverview; receivedYears: number[] }> {
  const { membership } = session;
  const asOf = today();
  const record = await loadMembershipRecord(membership.id, membership.productCode);
  const benefits = record.contract?.benefits;
  const ledger = record.contract ? computeLedger(membership, record.contract, record, asOf) : null;
  const overview = buildOverview({
    membership,
    customer: session.customer,
    photoUrl: session.photoFileId ? `/api/v1/portal/photo/${session.photoFileId}` : null,
    openedAt: session.openedAt,
    tier: record.tier,
    ledger,
    giftPoints: benefits ? { weekday: benefits.weekdayPointsPerCycle, weekend: benefits.weekendPointsPerCycle } : null,
    spends: record.spends, refunds: record.refunds, waivers: record.waivers, places: record.places, receipts: record.receipts,
    claimedGifts: session.claimedGifts, autoClaim: session.autoClaim,
    cardCode: formatCardCode(session.accessId, cardCheck({ id: session.accessId, version: session.accessVersion, customerId: session.customerId, cardId: membership.cardId! })),
    discountPercent: benefits?.vipDiscountPercent ?? null,
    today: asOf,
  });
  return { overview, receivedYears: receivedGiftYears(ledger?.entries ?? []) };
}
