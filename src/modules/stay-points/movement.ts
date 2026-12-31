import type { PointsBucket } from "@/modules/redemption/types";
import type { PointsMovement, TrancheUse } from "./types";

export type NightHold = { date: string; bucket: PointsBucket; priceCentavos: number; points: number; cashCentavos: number; parts: { tranche: number; points: number }[] };
/** A counter slip paid with points uses them at once; voiding the slip gives them back. */
export type PointsSlip = {
  bucket?: PointsBucket; parts?: { tranche: number; points: number }[];
  /** The cardholder when the slip was made. */
  customerId?: string;
  /** Voided after the card went to another holder, so its points are lost. */
  lost?: boolean;
};

export type Stay = {
  room: string; guest: string; nights: NightHold[]; slip: string; checkIn: string;
  /** The cardholder when the stay was booked. */
  customerId?: string;
  /** Nights not stayed whose points are lost, because the card has another holder now. */
  lost?: NightHold[];
};

type UsageRecord = { status: string; data: unknown };

/** Points a member's hotel stays hold, have used, or lost, and what counter slips used. Cancelled stays count for nothing. */
export function movementFrom(stays: readonly UsageRecord[], slips: readonly UsageRecord[]): PointsMovement {
  const movement: PointsMovement = { reserved: {}, redeemed: {}, forfeited: {} };
  const into: Record<string, TrancheUse | undefined> = { held: movement.reserved, checked_in: movement.redeemed, completed: movement.redeemed, no_show: movement.forfeited, late_cancel: movement.forfeited };
  for (const stay of stays) {
    const target = into[stay.status];
    if (!target) continue;
    const { nights, lost = [] } = stay.data as Stay;
    for (const [uses, list] of [[target, nights], [movement.forfeited, lost]] as const) {
      for (const night of list) {
        for (const part of night.parts) {
          const use = (uses[part.tranche] ??= { weekday: 0, weekend: 0 });
          use[night.bucket] += part.points;
        }
      }
    }
  }
  for (const slip of slips) {
    const data = slip.data as PointsSlip;
    if ((slip.status === "voided" && !data.lost) || !data.bucket) continue;
    const uses = slip.status === "voided" ? movement.forfeited : movement.redeemed;
    for (const part of data.parts ?? []) {
      const use = (uses[part.tranche] ??= { weekday: 0, weekend: 0 });
      use[data.bucket] += part.points;
    }
  }
  return movement;
}

/** One count from two sources, so the same points are never used twice. */
export function addMovements(first: PointsMovement, second: PointsMovement): PointsMovement {
  const sum = (a: TrancheUse, b: TrancheUse): TrancheUse => Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((key) => {
    const tranche = Number(key);
    return [tranche, { weekday: (a[tranche]?.weekday ?? 0) + (b[tranche]?.weekday ?? 0), weekend: (a[tranche]?.weekend ?? 0) + (b[tranche]?.weekend ?? 0) }];
  }));
  return { reserved: sum(first.reserved, second.reserved), redeemed: sum(first.redeemed, second.redeemed), forfeited: sum(first.forfeited, second.forfeited) };
}
