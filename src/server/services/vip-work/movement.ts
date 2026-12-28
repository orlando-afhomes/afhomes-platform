import "server-only";
import { movementFrom, type PointsSlip, type Stay } from "@/modules/stay-points/movement";
import type { PointsMovement } from "@/modules/stay-points/types";
import { loadRecords } from "@/server/services/vip-work/store";

export type { NightHold, PointsSlip, Stay } from "@/modules/stay-points/movement";

export async function movementOf(membershipId: string): Promise<PointsMovement> {
  return movementFrom(await loadRecords<Stay>("stay", { membershipId }), await loadRecords<PointsSlip>("slip", { membershipId }));
}
