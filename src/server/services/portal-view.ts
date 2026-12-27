import "server-only";
import { buildOverview } from "@/modules/customer-portal/overview";
import type { PortalOverview } from "@/modules/customer-portal/types";
import type { PortalSession } from "@/server/auth/portal-session";
import { loadMembershipRecord } from "@/server/repositories/records";
import { today } from "@/server/services/common";
import { computeLedger } from "@/server/services/stay-ledger";

/** Everything the member screens show. It takes only the resolved session, reads once and never writes. */
export async function loadPortalOverview(session: PortalSession): Promise<PortalOverview> {
  const { membership } = session;
  const asOf = today();
  const record = await loadMembershipRecord(membership.id, membership.productCode);
  const benefits = record.contract?.benefits;
  return buildOverview({
    membership,
    customer: session.customer,
    photoUrl: session.photoFileId ? `/api/v1/portal/photo/${session.photoFileId}` : null,
    openedAt: session.openedAt,
    tier: record.tier,
    ledger: record.contract ? computeLedger(membership, record.contract, record, asOf) : null,
    giftPoints: benefits ? { weekday: benefits.weekdayPointsPerCycle, weekend: benefits.weekendPointsPerCycle } : null,
    spends: record.spends, refunds: record.refunds, waivers: record.waivers, places: record.places,
    today: asOf,
  });
}
