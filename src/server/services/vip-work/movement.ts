import "server-only";
import { movementOf as bookingMovement } from "@/modules/booking/rules";
import type { MovementRow } from "@/modules/booking/types";
import { addMovements, movementFrom, type PointsSlip, type Stay } from "@/modules/stay-points/movement";
import type { PointsMovement } from "@/modules/stay-points/types";
import { loadMovements } from "@/server/repositories/records";
import { today } from "@/server/services/common";
import { loadRecords } from "@/server/services/vip-work/store";

export type { NightHold, PointsSlip, Stay } from "@/modules/stay-points/movement";

/** Desk stays that end together with a card change, and the status they get. */
export type EndedDesk = { ids: readonly string[]; status: "cancelled" | "late_cancel" };

/** What hotel stays and counter slips hold or have used, without the member's own bookings. */
export async function vipWorkMovement(membershipId: string, ended?: EndedDesk): Promise<PointsMovement> {
  const [stays, slips] = await Promise.all([loadRecords<Stay>("stay", { membershipId }), loadRecords<PointsSlip>("slip", { membershipId })]);
  return movementFrom(stays.map((stay) => (ended?.ids.includes(stay.id) ? { ...stay, status: ended.status } : stay)), slips);
}

/** The same together with these booking movements, for a change that also ends bookings. */
export async function movementWith(membershipId: string, bookings: readonly MovementRow[], date: string, endedDesk?: EndedDesk): Promise<PointsMovement> {
  return addMovements(bookingMovement(bookings, date), await vipWorkMovement(membershipId, endedDesk));
}

/** Every point a card holds, has used or lost: member bookings, hotel stays and counter slips (doc 10, 2026-12-27, item 10). */
export async function movementOf(membershipId: string): Promise<PointsMovement> {
  return movementWith(membershipId, await loadMovements(membershipId), today());
}
