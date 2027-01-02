import "server-only";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import type { Actor } from "@/server/auth/actor";
import { loadCustomers, loadMembership } from "@/server/repositories/records";
import { conflict } from "@/server/services/common";
import { audit, insertFx, loadRecords, save, updateFx, type Record_ } from "@/server/services/vip-work/store";

export type Email = { kind: string; subject: string; body: string; attempts: number; to: string; qr?: string; sendingSince?: string };

const keys = () => ({ service: process.env.AFHOMES_EMAILJS_SERVICE, template: process.env.AFHOMES_EMAILJS_TEMPLATE, user: process.env.AFHOMES_EMAILJS_PUBLIC, secret: process.env.AFHOMES_EMAILJS_PRIVATE });

/** Real email needs the switch and all four values; the emulators never send. */
export const emailOn = () => process.env.AFHOMES_EMAIL_LIVE === "true" && Object.values(keys()).every(Boolean);

/** The connection never opened, so the provider has nothing. */
const NOT_REACHED = ["ENOTFOUND", "ECONNREFUSED", "EAI_AGAIN", "UND_ERR_CONNECT_TIMEOUT"];

/** "unsure": no answer came, so the provider may have sent it. Nothing sends it again by itself. */
export type Delivery = "sent" | "failed" | "unsure";

async function deliver(email: Email, name: string): Promise<Delivery> {
  const { service, template, user, secret } = keys();
  try {
    const response = await fetch("https://api.emailjs.com/api/v1.0/email/send", {
      method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(15_000),
      body: JSON.stringify({ service_id: service, template_id: template, user_id: user, accessToken: secret, template_params: { to_email: email.to, to_name: name, subject: email.subject, message: email.body, ...(email.qr ? { qr: email.qr } : {}) } }),
    });
    return response.ok ? "sent" : "failed";
  } catch (error) {
    return NOT_REACHED.includes((error as { cause?: { code?: string } }).cause?.code ?? "") ? "failed" : "unsure";
  }
}

export type Message = { key: string; kind: string; membershipId: string; subject: string; body: string; qr?: string; /** The holder the text was written for. */ customerId?: string };

const MOST_ATTEMPTS = 5;
/** Nothing more happens to these by itself. */
export const settled = (row: Record_<Email>) => row.status === "sent" || row.status === "sending" || row.data.attempts >= MOST_ATTEMPTS;

/** A send lasts seconds. One that is still "sending" after this was cut off, and nobody knows whether it arrived. */
const SENDING_MS = 10 * 60_000;
export const isStuck = (row: Record_<Email>) => row.status === "sending" && Date.now() - Date.parse(row.data.sendingSince ?? row.createdAt) > SENDING_MS;

/**
 * Takes the event for this run, sends it, then writes the result. Two runs at once therefore send one email. When the server stops in
 * between, the row stays "sending" and is never sent again by itself.
 */
async function sendOnce(actor: Actor | null, message: Message, existing?: Record_<Email>): Promise<Delivery | null> {
  const membership = await loadMembership(message.membershipId);
  if (message.customerId && membership?.customerId !== message.customerId) return null;
  const customer = (await loadCustomers()).find((item) => item.id === membership?.customerId);
  const to = customer?.email?.trim() ?? "";
  const sending = emailOn() && Boolean(to);
  if (existing && !sending) return null;
  const email: Email = {
    kind: message.kind, subject: message.subject, body: message.body, attempts: (existing?.data.attempts ?? 0) + Number(sending), to,
    ...(message.qr ? { qr: message.qr } : {}), ...(sending ? { sendingSince: new Date().toISOString() } : {}),
  };
  const row = existing ? { id: existing.id, version: existing.version + 1 } : { id: crypto.randomUUID().replaceAll("-", ""), version: 0 };
  try {
    await save(actor, [existing ? updateFx("row", existing, "sending", email)
      : insertFx("row", actor, { id: row.id, kind: "email", key: message.key, status: sending ? "sending" : "waiting", membershipId: message.membershipId, data: email })], []);
  } catch (error) {
    // Another run took the same event first.
    if (["duplicate_record", "retry"].includes((error as { code?: string }).code ?? "")) return null;
    throw error;
  }
  if (!sending) return null;
  const status = await deliver(email, customer?.displayName ?? "Member");
  if (status !== "unsure") await save(actor, [updateFx("row", row, status, email)],
    status === "sent" ? [audit(BUSINESS_AUDIT_ACTIONS.MEMBER_EMAIL_SENT, message.membershipId, "membership", { newValue: message.kind })] : []);
  // EmailJS allows one request a second.
  await new Promise((resolve) => setTimeout(resolve, 1000));
  return status;
}

/** Logs an email once per event key and sends it when email is switched on. Null when nothing was tried. */
export async function tryEmail(actor: Actor | null, message: Message): Promise<Delivery | null> {
  const existing = (await loadRecords<Email>("email", { membershipId: message.membershipId })).find((item) => item.key === message.key);
  return existing && (settled(existing) || !emailOn()) ? null : sendOnce(actor, message, existing);
}

/**
 * Logs an email once per event key and sends it when email is switched on. A failed or unsent one is tried again
 * on the next run, at most five times. Returns whether it was sent now.
 */
export const queueEmail = async (actor: Actor | null, message: Message): Promise<boolean> => (await tryEmail(actor, message)) === "sent";

/** Sends a cut-off email again, after a person checked that it did not arrive. */
export async function sendAgain(actor: Actor, row: Record_<Email>): Promise<Delivery> {
  if (!emailOn()) throw conflict("email_off", "Email is switched off.");
  if (!isStuck(row)) throw conflict("not_stuck", "This message does not need checking.");
  const { kind, subject, body, qr, to } = row.data;
  const membership = await loadMembership(row.membershipRef!);
  // The text was written for the person who held the card then.
  if ((await loadCustomers()).find((item) => item.id === membership?.customerId)?.email?.trim() !== to) throw conflict("address_changed", "The member's email address has changed, so this message is not sent again.");
  const result = await sendOnce(actor, { key: row.key!, membershipId: row.membershipRef!, kind, subject, body, ...(qr ? { qr } : {}) }, row);
  if (!result) throw conflict("not_sent", "The message was not sent. Reload and check its status.");
  return result;
}
