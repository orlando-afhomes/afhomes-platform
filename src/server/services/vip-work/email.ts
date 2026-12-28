import "server-only";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import type { Actor } from "@/server/auth/actor";
import { loadCustomers, loadMembership } from "@/server/repositories/records";
import { audit, insertFx, loadRecords, save, updateFx } from "@/server/services/vip-work/store";

export type Email = { kind: string; subject: string; body: string; attempts: number; to: string; qr?: string };

const keys = () => ({ service: process.env.AFHOMES_EMAILJS_SERVICE, template: process.env.AFHOMES_EMAILJS_TEMPLATE, user: process.env.AFHOMES_EMAILJS_PUBLIC, secret: process.env.AFHOMES_EMAILJS_PRIVATE });

/** Real email needs the switch and all four values; the emulators never send. */
export const emailOn = () => process.env.AFHOMES_EMAIL_LIVE === "true" && Object.values(keys()).every(Boolean);

async function deliver(email: Email, name: string): Promise<void> {
  const { service, template, user, secret } = keys();
  const response = await fetch("https://api.emailjs.com/api/v1.0/email/send", {
    method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(15_000),
    body: JSON.stringify({ service_id: service, template_id: template, user_id: user, accessToken: secret, template_params: { to_email: email.to, to_name: name, subject: email.subject, message: email.body, ...(email.qr ? { qr: email.qr } : {}) } }),
  });
  if (!response.ok) throw new Error(`EmailJS answered ${response.status}`);
}

export type Message = { key: string; kind: string; membershipId: string; subject: string; body: string; qr?: string };

/**
 * Logs an email once per event key and sends it when email is switched on. A failed or unsent one is tried again
 * on the next run, at most five times. Returns whether it was sent now.
 */
export async function queueEmail(actor: Actor | null, message: Message): Promise<boolean> {
  const existing = (await loadRecords<Email>("email", { membershipId: message.membershipId })).find((item) => item.key === message.key);
  if (existing && (existing.status === "sent" || existing.data.attempts >= 5 || !emailOn())) return false;
  const membership = await loadMembership(message.membershipId);
  const customer = (await loadCustomers()).find((item) => item.id === membership?.customerId);
  const email: Email = { kind: message.kind, subject: message.subject, body: message.body, attempts: existing?.data.attempts ?? 0, to: customer?.email?.trim() ?? "", ...(message.qr ? { qr: message.qr } : {}) };
  let record = existing;
  if (!record) {
    const id = crypto.randomUUID().replaceAll("-", "");
    try {
      await save(actor, [insertFx("row", actor, { id, kind: "email", key: message.key, status: "waiting", membershipId: message.membershipId, data: email })], []);
    } catch (error) {
      // Another run logged the same event first.
      if ((error as { code?: string }).code === "duplicate_record") return false;
      throw error;
    }
    record = { id, version: 0 } as NonNullable<typeof existing>;
  }
  if (!emailOn() || !email.to) return false;
  let status = "sent";
  try {
    await deliver(email, customer?.displayName ?? "Member");
  } catch {
    status = "failed";
  }
  await save(actor, [updateFx("row", record, status, { ...email, attempts: email.attempts + 1 })],
    status === "sent" ? [audit(BUSINESS_AUDIT_ACTIONS.MEMBER_EMAIL_SENT, message.membershipId, "membership", { newValue: message.kind })] : []);
  // EmailJS allows one request a second.
  await new Promise((resolve) => setTimeout(resolve, 1000));
  return status === "sent";
}
