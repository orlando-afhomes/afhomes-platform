import "server-only";
import { after } from "next/server";
import type { BookingAction } from "@/modules/booking/types";
import { bookingWords, offerNews, stayNews, tableNews, type BookingFact } from "@/modules/customer-portal/messages";
import { portalTranslate } from "@/modules/customer-portal/text";
import { PUBLIC_SUPPORT_INFO } from "@/modules/public-site/support-info";
import type { Actor } from "@/server/auth/actor";
import { loadStay, loadTable, loadWait } from "@/server/repositories/booking";
import { loadMembership } from "@/server/repositories/records";
import { today } from "@/server/services/common";
import { emailOn, queueEmail } from "@/server/services/vip-work/email";
import { switchedOn } from "@/server/services/vip-work/store";

/** Both switches: booking emails are approved on their own, and nothing is logged for later while either is off. */
const bookingEmailOn = () => switchedOn("AFHOMES_BOOKING_EMAIL_LIVE") && emailOn();

const SUBJECT = { stay: "Your room request", table: "Your table request", offer: "A room is free for you" } as const;

/** The words of the member app in both languages. No amount, points, link or staff reason goes into an email. */
export function bookingEmail(fact: BookingFact, reference: string | null): { subject: string; body: string } {
  const words = (["en", "fil"] as const).map((language) => bookingWords(fact, portalTranslate(language), language));
  return { subject: SUBJECT[fact.kind], body: [...words, ...(reference ? [`Reference: ${reference}`] : []), `AFhomes: ${PUBLIC_SUPPORT_INFO.phone}`].join("\n\n") };
}

type News = { key: string; fact: BookingFact; reference: string | null; row: { membershipId: string; customerId: string } };

/** What the record says now, not what the action wanted. Null for the actions a member is not told about. */
async function newsOf(input: BookingAction): Promise<News | null> {
  switch (input.action) {
    case "stay-accept": case "stay-decline": case "stay-payment": case "stay-cancel": {
      const row = await loadStay(input.id);
      const fact = row && stayNews(row, today());
      return fact ? { key: `email:booking:stay:${fact.status}:${row.id}`, fact, reference: row.reference, row } : null;
    }
    case "table-confirm": case "table-decline": case "table-cancel": {
      const row = await loadTable(input.id);
      const fact = row && tableNews(row, today());
      return fact ? { key: `email:booking:table:${fact.status}:${row.id}`, fact, reference: row.reference, row } : null;
    }
    case "wait-offer": {
      const row = await loadWait(input.id);
      const fact = row && offerNews(row, today(), Date.now());
      return fact ? { key: `email:booking:offer:${row.id}:${row.offeredAt}`, fact, reference: null, row } : null;
    }
    default: return null;
  }
}

async function send(actor: Actor, input: BookingAction): Promise<void> {
  const news = await newsOf(input);
  if (!news) return;
  // After a transfer the card belongs to someone else, who must not read about the former holder's booking.
  const membership = await loadMembership(news.row.membershipId);
  if (!membership || membership.customerId !== news.row.customerId) return;
  await queueEmail(actor, { key: news.key, kind: "booking", membershipId: membership.id, ...bookingEmail(news.fact, news.reference) });
}

/**
 * Emails the member what AFhomes answered, once the staff member has their own answer. A failure is only logged: the booking is
 * already saved and the member app shows the same news. Only the kind of error is logged, because its text can repeat the address. Outside a Next request (tests, scripts) it runs at once.
 */
export async function tellMember(actor: Actor, input: BookingAction): Promise<void> {
  if (!bookingEmailOn()) return;
  const work = () => send(actor, input).catch((error: unknown) => console.error(`[booking] the email about ${"id" in input ? input.id : input.action} was not sent:`, error instanceof Error ? error.name : "unknown error"));
  try {
    after(work);
  } catch {
    await work();
  }
}
