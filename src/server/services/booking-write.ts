import "server-only";
import { randomInt } from "node:crypto";
import { DEFAULT_ROOMS } from "@/modules/booking/catalog";
import { stayStatus, tableStatus, waitStatus } from "@/modules/booking/rules";
import type { MovementRow, StayRow, TableRow } from "@/modules/booking/types";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import type { Membership } from "@/modules/membership/types";
import { addDaysToDate } from "@/shared/lib/dates";
import { ApiError } from "@/server/api/errors";
import type { Actor } from "@/server/auth/actor";
import { failedCheck, uniqueViolation } from "@/server/db";
import { loadCardBookings } from "@/server/repositories/booking";
import { loadMovements } from "@/server/repositories/records";
import { conflict, nowIso, today, transact, type AuditSpec } from "@/server/services/common";
import type { EndedDesk, Stay } from "@/server/services/vip-work/movement";
import { audit, loadRecords, updateFx } from "@/server/services/vip-work/store";

/** One booking change under construction. Everything in it is saved together or not at all. */
export type Draft = { definitions: string[]; fields: string[]; variables: Record<string, unknown>; audits: AuditSpec[] };
export const draft = (): Draft => ({ definitions: [], fields: [], variables: {}, audits: [] });

export function add(target: Draft, definitions: string, fields: string, variables: Record<string, unknown>): void {
  if (definitions) target.definitions.push(definitions);
  target.fields.push(fields);
  Object.assign(target.variables, variables);
}

const CHANGED = "BOOKING_CHANGED";
/** Ends a guarded update: exactly one row, or the whole change is undone and tried again on fresh data. */
export const ONE = `@check(expr: "this == 1", message: "${CHANGED}")`;
/** The same booking twice, or a receipt number that is already used. */
const DUPLICATE = /open_?key|money_?reference|reservation_number_uidx/i;
const changed = () => conflict("retry", "Another change was saved at the same moment. Try again.");

/** Saves a draft. `actor` is null when the member made the change. */
export async function save(actor: Actor | null, input: Draft, duplicate: ApiError = changed()): Promise<void> {
  try {
    await transact(actor, {
      variableDefinitions: input.definitions.join(", "), fields: input.fields.join("\n"), variables: input.variables,
      audit: actor ? input.audits : input.audits.map((audit) => ({ ...audit, actorClass: "customer" as const })),
    });
  } catch (error) {
    // Read this first: a duplicate makes the database report every check as failed too.
    const index = uniqueViolation(error);
    if (index) throw DUPLICATE.test(index) ? duplicate : changed();
    if (failedCheck(error, CHANGED)) throw changed();
    throw error;
  }
}

/** Works again on fresh data when someone else's change came first. The second look also finds the exact reason to refuse. */
export async function retrying<T>(work: (attempt: number) => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await work(attempt);
    } catch (error) {
      if (!(error instanceof ApiError) || error.code !== "retry" || attempt >= 5) throw error;
      await new Promise((resolve) => setTimeout(resolve, randomInt(20, 80 * attempt)));
    }
  }
}

/**
 * Every booking change goes through its card's version, so changes of one card happen one after the other: points are never
 * reserved twice, and a transfer or cancellation never misses a booking. `usable` also refuses a card that was stopped meanwhile.
 */
export function guardCard(target: Draft, membership: Pick<Membership, "id" | "version" | "customerId">, options: { usable: boolean; firstStayOn?: string }): void {
  const where = [
    "id: { eq: $card }", "version: { eq: $cardVersion }",
    ...(options.usable ? ["customer: { id: { eq: $cardHolder } }", 'status: { eq: "active" }', "financialHold: { eq: false }"] : []),
    ...(options.firstStayOn ? ["deemedPadDate: { isNull: true }"] : []),
  ].join(", ");
  const data = options.firstStayOn ? 'version_update: { inc: 1 }, deemedPadDate: $firstStay, padCause: "stay"' : "version_update: { inc: 1 }";
  add(target, `$card: UUID!, $cardVersion: Int!${options.usable ? ", $cardHolder: UUID!" : ""}${options.firstStayOn ? ", $firstStay: Date!" : ""}`,
    `card: membership_updateMany(where: { ${where} }, data: { ${data} }) ${ONE}`,
    { card: membership.id, cardVersion: membership.version ?? 0, ...(options.usable ? { cardHolder: membership.customerId } : {}), ...(options.firstStayOn ? { firstStay: options.firstStayOn } : {}) });
}

/** The moves of a stay's reserved points: back to the member, or lost (doc 10 section 10). */
export function closePoints(target: Draft, membership: Pick<Membership, "id" | "cardId">, stays: readonly StayRow[], movements: readonly MovementRow[], type: "return" | "forfeit", reason: string | null, actorId: string | null): void {
  const rows = stays.flatMap((stay) => movements.filter((row) => row.bookingId === stay.id && row.type === "reserve").map((row) => movementData(membership, stay, { ...row, type }, reason, actorId)));
  if (rows.length) add(target, "$moves: [StayPointsMovement_Data!]!", "moves: stayPointsMovement_insertMany(data: $moves)", { moves: rows });
}

export function movementData(membership: Pick<Membership, "id" | "cardId">, stay: Pick<StayRow, "id" | "vipNumber">, row: Pick<MovementRow, "tranche" | "bucket" | "points" | "type">, reason: string | null, actorId: string | null) {
  return { bookingId: stay.id, membershipId: membership.id, tranche: row.tranche, bucket: row.bucket, type: row.type, points: row.points, vipNumber: stay.vipNumber, date: today(), reason, actorId };
}

const REFERENCE_LETTERS = "ACDEFGHJKLMNPQRTUVWXY34679";
/** A short number the member can read out. Random, so it tells nobody how many bookings there are. */
export const bookingReference = (prefix: "RDM" | "RSV"): string => `${prefix}-${Array.from({ length: 6 }, () => REFERENCE_LETTERS[randomInt(REFERENCE_LETTERS.length)]).join("")}`;

/** A request keeps its room until its arrival day is over. After that it has ended, and so has its hold. */
export const requestHold = (checkIn: string): string => new Date(`${addDaysToDate(checkIn, 1)}T00:00:00+08:00`).toISOString();

export const stayAudit = (action: string, stay: Pick<StayRow, "id" | "reference" | "membershipId" | "status">, newValue: string, reason?: string): AuditSpec => ({
  action, entityType: "redemption-booking", entityId: stay.id,
  details: { module: "stay-points", displayReference: stay.reference, previousValue: stay.status, newValue, ...(reason ? { reason } : {}), relatedRecordIds: [stay.membershipId] },
});
export const tableAudit = (action: string, table: Pick<TableRow, "id" | "reference" | "membershipId" | "status">, newValue: string, reason?: string): AuditSpec => ({
  action, entityType: "restaurant-reservation", entityId: table.id,
  details: { module: "stay-points", displayReference: table.reference, previousValue: table.status, newValue, ...(reason ? { reason } : {}), relatedRecordIds: [table.membershipId] },
});
export const roomName = (key: string): string => DEFAULT_ROOMS.find((room) => room.key === key)?.name ?? key;

/**
 * Ends every booking of a card that stops being this member's card, inside the caller's transaction. After a transfer the
 * reserved points are lost (doc 10 section 12.4); on a level change or a cancelled contract they go back to the card.
 * A stay whose guest already checked in goes on. The caller must also check and bump the card's version.
 */
export async function endCardBookings(membership: Membership, cause: "transfer" | "level_change" | "contract_cancelled", actor: Actor): Promise<{ draft: Draft; movements: MovementRow[]; desk: EndedDesk }> {
  const asOf = today();
  const nowMs = Date.now();
  const [{ stays, tables, waits }, movements, desks] = await Promise.all([loadCardBookings(membership.id), loadMovements(membership.id), loadRecords<Stay>("stay", { membershipId: membership.id })]);
  const openStays = stays.filter((stay) => ["requested", "pending_payment", "confirmed"].includes(stayStatus(stay, asOf)));
  const openTables = tables.filter((table) => ["requested", "confirmed"].includes(tableStatus(table, asOf)) && table.date >= asOf);
  const openWaits = waits.filter((wait) => ["waiting", "offered"].includes(waitStatus(wait, asOf, nowMs)));
  const reason = { transfer: "The card was transferred", level_change: "The card level was changed", contract_cancelled: "The contract was cancelled" }[cause];
  const status = cause === "transfer" ? "transfer_cancelled" : "cancelled";
  const result = draft();
  if (openStays.length) {
    add(result, "$endStays: [UUID!]!, $endStayStatus: String!, $endReason: String!, $endBy: String!",
      `endStays: stayBooking_updateMany(where: { id: { in: $endStays }, status: { in: ["requested", "pending_payment", "confirmed"] } }, data: { status: $endStayStatus, openKey: null, endedBy: "afhomes", endReason: $endReason, decidedById: $endBy, decidedAt_expr: "request.time", version_update: { inc: 1 } }) @check(expr: "this == ${openStays.length}", message: "STALE_ROW")`,
      { endStays: openStays.map((stay) => stay.id), endStayStatus: status, endReason: reason, endBy: actor.userId });
    closePoints(result, membership, openStays, movements, cause === "transfer" ? "forfeit" : "return", reason, actor.userId);
    result.audits.push(...openStays.map((stay) => stayAudit(BUSINESS_AUDIT_ACTIONS.STAY_CANCELLED, stay, status, reason)));
  }
  // Stays booked at the hotel desk end the same way.
  const openDesks = desks.filter((stay) => stay.status === "held");
  const desk: EndedDesk = { ids: openDesks.map((stay) => stay.id), status: cause === "transfer" ? "late_cancel" : "cancelled" };
  openDesks.forEach((stay, index) => {
    const part = updateFx(`desk${index}`, stay, desk.status, { ...stay.data, endReason: reason });
    add(result, part.definition, part.field, part.variables);
    result.audits.push(audit(BUSINESS_AUDIT_ACTIONS.HOTEL_STAY_UPDATED, membership.id, "stay-points", { displayReference: stay.data.slip, previousValue: stay.status, newValue: desk.status, reason }));
  });
  const holders = [...openStays, ...openWaits, ...openDesks].map((row) => row.id);
  if (holders.length) add(result, "$endHolders: [String!]!", "endClaims: stayNightClaim_deleteMany(where: { _or: [{ bookingId: { in: $endHolders } }, { waitId: { in: $endHolders } }] })", { endHolders: holders });
  if (openTables.length) {
    add(result, "$endTables: [UUID!]!, $endTableReason: String!, $endTableBy: String!", 'endTables: tableBooking_updateMany(where: { id: { in: $endTables } }, data: { status: "cancelled", openKey: null, endReason: $endTableReason, decidedById: $endTableBy, decidedAt_expr: "request.time", version_update: { inc: 1 } })', { endTables: openTables.map((table) => table.id), endTableReason: reason, endTableBy: actor.userId });
    result.audits.push(...openTables.map((table) => tableAudit(BUSINESS_AUDIT_ACTIONS.TABLE_CANCELLED, table, "cancelled", reason)));
  }
  if (openWaits.length) {
    add(result, "$endWaits: [UUID!]!", 'endWaits: stayWait_updateMany(where: { id: { in: $endWaits } }, data: { status: "ended", openKey: null })', { endWaits: openWaits.map((wait) => wait.id) });
    result.audits.push(...openWaits.map((wait): AuditSpec => ({ action: BUSINESS_AUDIT_ACTIONS.ROOM_WAIT_ENDED, entityType: "stay-wait", entityId: wait.id, details: { module: "stay-points", displayReference: roomName(wait.roomKey), newValue: "ended", reason, relatedRecordIds: [membership.id] } })));
  }
  // What the caller must count with: the movements as they will be once this is saved.
  const type = cause === "transfer" ? "forfeit" : "return";
  const after = movements.filter((row) => row.type === "reserve" && openStays.some((stay) => stay.id === row.bookingId)).map((row): MovementRow => ({ ...row, type }));
  return { draft: result, movements: [...movements, ...after], desk };
}

export { nowIso };
