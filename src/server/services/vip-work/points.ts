import "server-only";
import type { PointsBucket } from "@/modules/redemption/types";
import { isPointsCredit, trancheAvailable } from "@/modules/stay-points/engine";
import type { Actor } from "@/server/auth/actor";
import { conflict, today, versionedUpdate } from "@/server/services/common";
import { ledgerOf } from "@/server/services/stay-ledger";
import { movementOf } from "@/server/services/vip-work/movement";
import { card, type Fx } from "@/server/services/vip-work/store";

export type Part = { tranche: number; points: number };

/** The points a card can still use, oldest gift first. */
async function credits(actor: Actor, membershipId: string) {
  const { membership, contract } = await card(actor, membershipId);
  const ledger = await ledgerOf(actor, membership, contract);
  const movement = await movementOf(membershipId);
  return (ledger?.entries.filter(isPointsCredit) ?? []).sort((a, b) => a.tranche - b.tranche)
    .map((entry) => ({ tranche: entry.tranche, bucket: entry.bucket, left: trancheAvailable(entry, ledger!.entries, movement) }));
}

export async function availablePoints(actor: Actor, membershipId: string): Promise<Record<PointsBucket, number>> {
  const available = { weekday: 0, weekend: 0 };
  for (const credit of await credits(actor, membershipId)) available[credit.bucket] += credit.left;
  return available;
}

/** Takes each wanted amount from the oldest gifts that still have it. */
export async function allocate(actor: Actor, membershipId: string, wanted: { bucket: PointsBucket; points: number }[]): Promise<Part[][]> {
  const open = await credits(actor, membershipId);
  return wanted.map((item) => {
    let left = item.points;
    const parts: Part[] = [];
    for (const credit of open) {
      if (!left || credit.bucket !== item.bucket || !credit.left) continue;
      const taken = Math.min(left, credit.left);
      credit.left -= taken;
      left -= taken;
      parts.push({ tranche: credit.tranche, points: taken });
    }
    if (left) throw conflict("not_enough_points", `Not enough ${item.bucket} points on this card.`);
    return parts;
  });
}

/**
 * Saving a use of points bumps the membership version, so two uses never take the same points. When the points are used now, the
 * first use date goes into this same update: a second update of the row in one transaction would be lost.
 */
export function lockCard(membership: { id: string; version?: number; cardState?: unknown; deemedPadDate?: string | null }, usedNow = false): Fx {
  const starts = usedNow && !membership.deemedPadDate;
  return {
    definition: `$member: UUID!, $mv: Int!, $state: Any!${starts ? ", $pad: Date!" : ""}`,
    field: versionedUpdate("membership", "member", "member", "mv", `cardState: $state${starts ? ", deemedPadDate: $pad" : ""}`),
    variables: { member: membership.id, mv: membership.version ?? 0, state: membership.cardState ?? { issueNumber: 1 }, ...(starts ? { pad: today() } : {}) },
  };
}

/** First actual use starts the yearly gift schedule (doc 09, 2026-12-27). `on` is the real day, when it is written down later. */
export function firstUse(membership: { id: string; deemedPadDate?: string | null }, on = today()): Fx[] {
  return membership.deemedPadDate ? [] : [{
    definition: "$padId: UUID!, $pad: Date!",
    field: "pad: membership_updateMany(where: { id: { eq: $padId }, deemedPadDate: { isNull: true } }, data: { deemedPadDate: $pad })",
    variables: { padId: membership.id, pad: on },
  }];
}
