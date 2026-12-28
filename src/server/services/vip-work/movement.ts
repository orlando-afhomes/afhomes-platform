import "server-only";
import type { PointsBucket } from "@/modules/redemption/types";
import type { PointsMovement, TrancheUse } from "@/modules/stay-points/types";
import { loadRecords } from "@/server/services/vip-work/store";

export type NightHold = { date: string; bucket: PointsBucket; priceCentavos: number; points: number; cashCentavos: number; parts: { tranche: number; points: number }[] };
/** A counter slip paid with points uses them at once; voiding the slip gives them back. */
export type PointsSlip = { bucket?: PointsBucket; parts?: { tranche: number; points: number }[] };

export type Stay = { room: string; guest: string; nights: NightHold[]; slip: string; checkIn: string };

/** Points a member's hotel stays hold, have used, or lost. Cancelled stays count for nothing. */
export async function movementOf(membershipId: string): Promise<PointsMovement> {
  const movement: PointsMovement = { reserved: {}, redeemed: {}, forfeited: {} };
  const into: Record<string, TrancheUse | undefined> = { held: movement.reserved, checked_in: movement.redeemed, completed: movement.redeemed, no_show: movement.forfeited, late_cancel: movement.forfeited };
  for (const stay of await loadRecords<Stay>("stay", { membershipId })) {
    const target = into[stay.status];
    if (!target) continue;
    for (const night of stay.data.nights) {
      for (const part of night.parts) {
        const use = (target[part.tranche] ??= { weekday: 0, weekend: 0 });
        use[night.bucket] += part.points;
      }
    }
  }
  for (const slip of await loadRecords<PointsSlip>("slip", { membershipId })) {
    if (slip.status === "voided" || !slip.data.bucket) continue;
    for (const part of slip.data.parts ?? []) {
      const use = (movement.redeemed[part.tranche] ??= { weekday: 0, weekend: 0 });
      use[slip.data.bucket] += part.points;
    }
  }
  return movement;
}
