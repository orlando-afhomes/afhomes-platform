import "server-only";
import { cache } from "react";
import { buildMessages, type PortalMessage } from "@/modules/customer-portal/messages";
import type { PortalSession } from "@/server/auth/portal-session";
import { loadCardBookings } from "@/server/repositories/booking";
import { loadMembershipForContract } from "@/server/repositories/records";
import { conflict, today, transact } from "@/server/services/common";
import { loadMemberRecord } from "@/server/services/portal-view";

/** The member's messages, newest first. It reads only. */
export const loadMessages = cache(async (session: PortalSession): Promise<PortalMessage[]> => {
  const [{ overview, dates, replacedContractId }, bookings] = await Promise.all([loadMemberRecord(session), loadCardBookings(session.membership.id)]);
  // A level change ends the bookings of the old card, so that news has to follow the member to the new one.
  const oldCard = replacedContractId ? await loadMembershipForContract(replacedContractId) : null;
  const old = oldCard ? await loadCardBookings(oldCard.id) : { stays: [], tables: [] };
  const ended = <T extends { status: string }>(rows: T[]) => rows.filter((row) => row.status === "cancelled");
  // After a transfer the card's older bookings belong to the former holder.
  const own = <T extends { customerId: string }>(rows: T[]) => rows.filter((row) => row.customerId === session.customerId);
  return buildMessages({ overview, dates, stays: own([...bookings.stays, ...ended(old.stays)]), tables: own([...bookings.tables, ...ended(old.tables)]), waits: own(bookings.waits), seen: session.seenMessages, today: today(), nowMs: Date.now() });
});

/** Remembers which messages the screen showed. Only ids of real messages are kept, so the list never grows past the messages themselves. */
export async function markMessagesSeen(session: PortalSession, ids: readonly string[]): Promise<{ ok: true }> {
  const shown = new Set(ids);
  const messages = await loadMessages(session);
  if (!messages.some((message) => message.unread && shown.has(message.id))) return { ok: true };
  await transact(null, {
    variableDefinitions: "$id: UUID!, $v: Int!, $customer: UUID!, $seen: [String!]!",
    // The version and holder checks stop a session that ended meanwhile.
    fields: 'row: portalAccess_updateMany(where: { id: { eq: $id }, version: { eq: $v }, customer: { id: { eq: $customer } } }, data: { seenMessages: $seen }) @check(expr: "this == 1", message: "ACCESS_CHANGED")',
    variables: { id: session.accessId, v: session.accessVersion, customer: session.customerId, seen: messages.filter((message) => !message.unread || shown.has(message.id)).map((message) => message.id) },
    audit: [],
    markers: { ACCESS_CHANGED: conflict("retry", "Your app access changed at the same moment. Try again.") },
  });
  return { ok: true };
}
