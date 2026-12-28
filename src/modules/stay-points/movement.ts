import type { PointsBucket } from "@/modules/redemption/types";
import type { PointsMovement, TrancheUse } from "./types";

export type NightHold = { date: string; bucket: PointsBucket; priceCentavos: number; points: number; cashCentavos: number; parts: { tranche: number; points: number }[] };
/** A counter slip paid with points uses them at once; voiding the slip gives them back. */
export type PointsSlip = { bucket?: PointsBucket; parts?: { tranche: number; points: number }[] };

export type Stay = { room: string; guest: string; nights: NightHold[]; slip: string; checkIn: string };

type UsageRecord = { status: string; data: unknown };

/** Points a member's hotel stays hold, have used, or lost, and what counter slips used. Cancelled stays count for nothing. */
export function movementFrom(stays: readonly UsageRecord[], slips: readonly UsageRecord[]): PointsMovement {
  const movement: PointsMovement = { reserved: {}, redeemed: {}, forfeited: {} };
  const into: Record<string, TrancheUse | undefined> = { held: movement.reserved, checked_in: movement.redeemed, completed: movement.redeemed, no_show: movement.forfeited, late_cancel: movement.forfeited };
  for (const stay of stays) {
    const target = into[stay.status];
    if (!target) continue;
    for (const night of (stay.data as Stay).nights) {
      for (const part of night.parts) {
        const use = (target[part.tranche] ??= { weekday: 0, weekend: 0 });
        use[night.bucket] += part.points;
      }
    }
  }
  for (const slip of slips) {
    const data = slip.data as PointsSlip;
    if (slip.status === "voided" || !data.bucket) continue;
    for (const part of data.parts ?? []) {
      const use = (movement.redeemed[part.tranche] ??= { weekday: 0, weekend: 0 });
      use[data.bucket] += part.points;
    }
  }
  return movement;
}
