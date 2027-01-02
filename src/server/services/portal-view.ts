import "server-only";
import { cache } from "react";
import { formatCardCode } from "@/modules/customer-portal/card-code";
import { buildOverview, receivedGiftYears } from "@/modules/customer-portal/overview";
import { pointsUse } from "@/modules/customer-portal/points-use";
import type { PortalOverview } from "@/modules/customer-portal/types";
import type { PortalSession } from "@/server/auth/portal-session";
import { cardCheck } from "@/server/security/portal-secret";
import { loadMembershipRecord } from "@/server/repositories/records";
import { today } from "@/server/services/common";
import { computeLedger } from "@/server/services/stay-ledger";

/** Everything the member screens show. It takes only the resolved session, reads once and never writes. */
export const loadPortalOverview = async (session: PortalSession): Promise<PortalOverview> => (await loadMemberRecord(session)).overview;

/** `dates`: when each bill was approved and when each receipt was decided, by id. */
type MemberRecord = { overview: PortalOverview; receivedYears: number[]; dates: Record<string, string>; replacedContractId: string | null };

/** The same, with every yearly gift that arrived on the card, claimed or not. One page view reads it once, however many parts ask. */
export const loadMemberRecord = cache(async (session: PortalSession): Promise<MemberRecord> => {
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
    uses: pointsUse(record.movements, record.desk.filter((item) => item.kind === "stay"), record.desk.filter((item) => item.kind === "slip"), asOf),
    giftPoints: benefits ? { weekday: benefits.weekdayPointsPerCycle, weekend: benefits.weekendPointsPerCycle } : null,
    spends: record.spends, refunds: record.refunds, waivers: record.waivers, places: record.places, receipts: record.receipts,
    claimedGifts: session.claimedGifts, autoClaim: session.autoClaim,
    cardCode: formatCardCode(session.accessId, cardCheck({ id: session.accessId, version: session.accessVersion, customerId: session.customerId, cardId: membership.cardId! })),
    discountPercent: benefits?.vipDiscountPercent ?? null,
    today: asOf,
  });
  const dates = Object.fromEntries([
    ...record.spends.flatMap((bill) => (bill.approvedDate ? [[bill.id, bill.approvedDate]] : [])),
    ...record.receipts.flatMap((receipt) => (receipt.decidedAt ? [[receipt.id, receipt.decidedAt]] : [])),
  ]) as Record<string, string>;
  return { overview, receivedYears: receivedGiftYears(ledger?.entries ?? []), dates, replacedContractId: record.contract?.replacesContractId ?? null };
});
