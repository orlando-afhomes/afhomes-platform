import "server-only";
import { timingSafeEqual } from "node:crypto";
import QRCode from "qrcode";
import type { VipActionInput, VipActionResult, VipView } from "@/data/contracts/vip-work";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import type { CardState, Membership } from "@/modules/membership/types";
import { addDaysToDate } from "@/shared/lib/dates";
import { formatDate } from "@/shared/lib/format-date";
import { humanize } from "@/shared/lib/humanize";
import type { Actor } from "@/server/auth/actor";
import { loadContract, loadLedgerEntries, loadMemberships } from "@/server/repositories/records";
import { conflict, invalid, newId, today, transact, versionedUpdate } from "@/server/services/common";
import { ledgerOf } from "@/server/services/stay-ledger";
import { emailOn, queueEmail, type Email } from "@/server/services/vip-work/email";
import { card, loadRecords, text, visibleCards } from "@/server/services/vip-work/store";

/** Releases of the last 30 days and card endings 60 and 30 days ahead. Safe to run any number of times. */
export async function runNotices(actor: Actor | null): Promise<number> {
  let sent = 0;
  const since = addDaysToDate(today(), -30)!;
  for (const membership of await loadMemberships()) {
    if (membership.status !== "active" || !membership.cardId) continue;
    if (actor) {
      const found = await loadContract(membership.contractId);
      if (found) await ledgerOf(actor, membership, found.contract);
    }
    for (const entry of await loadLedgerEntries(membership.id)) {
      if ((entry.type !== "release" && entry.type !== "waiver_release") || entry.date < since) continue;
      sent += Number(await queueEmail(actor, { key: `email:release:${membership.id}:${entry.tranche}`, kind: "points_released", membershipId: membership.id, subject: "Your Stay Points are ready", body: `Your year ${entry.tranche} Stay Points were released on ${formatDate(entry.date)}.` }));
    }
    for (const days of [60, 30]) {
      const end = membership.validityEndDate;
      if (!end || end < today() || end > addDaysToDate(today(), days)!) continue;
      sent += Number(await queueEmail(actor, { key: `email:expiry${days}:${membership.id}:${end}`, kind: "expiry_reminder", membershipId: membership.id, subject: "Your AFhomes VIP card ends soon", body: `Your card and unused Stay Points are valid until ${formatDate(end)}.` }));
    }
  }
  return sent;
}

export async function sendStatements(actor: Actor | null): Promise<number> {
  let sent = 0;
  const month = today().slice(0, 7);
  for (const membership of await loadMemberships()) {
    if (membership.status !== "active" || !membership.cardId) continue;
    const points = (await loadLedgerEntries(membership.id)).filter((entry) => entry.date.startsWith(month));
    const body = points.length ? points.map((entry) => `${formatDate(entry.date)}: ${humanize(entry.type)} ${entry.points} ${entry.bucket} points`).join("\n") : "No points movements this month.";
    sent += Number(await queueEmail(actor, { key: `email:statement:${membership.id}:${month}`, kind: "statement", membershipId: membership.id, subject: `Your AFhomes statement for ${month}`, body }));
  }
  return sent;
}

/** The scheduled call proves itself with a shared secret; without one set, it is always refused. */
export function scheduleAllowed(given: string | null): boolean {
  const secret = process.env.AFHOMES_SCHEDULE_SECRET;
  if (!secret || !given) return false;
  const a = Buffer.from(secret);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function runScheduled(): Promise<{ sent: number }> {
  // Statements go out on the first day of the month.
  return { sent: (await runNotices(null)) + (today().endsWith("-01") ? await sendStatements(null) : 0) };
}

const pointsCodes = () => ({ weekday: `AFPTS-${newId()}`, weekend: `AFPTS-${newId()}` });

async function issueQr(actor: Actor, membership: Membership, vipNumber: string): Promise<CardState> {
  const state: CardState = { issueNumber: 1, ...membership.cardState, pointsQr: pointsCodes() };
  await transact(actor, {
    variableDefinitions: "$id: UUID!, $v: Int!, $state: Any!",
    fields: versionedUpdate("membership", "row", "id", "v", "cardState: $state"),
    variables: { id: membership.id, v: membership.version ?? 0, state },
    audit: [{ action: BUSINESS_AUDIT_ACTIONS.POINTS_QR_ISSUED, entityType: "membership", entityId: membership.id, details: { module: "membership", displayReference: vipNumber } }],
  });
  return state;
}

export async function view(actor: Actor): Promise<VipView> {
  const [cards, emails, memberships] = await Promise.all([visibleCards(actor), loadRecords<Email>("email"), loadMemberships()]);
  const names = new Map(cards.map((item) => [item.membershipId, item]));
  const withQr = memberships.filter((item) => names.has(item.id) && item.cardState?.pointsQr);
  const cardField = { name: "card", label: "Card", type: "select" as const, required: true, options: cards.map((item) => ({ value: item.membershipId, label: item.label })) };
  return {
    enabled: true,
    notice: emailOn() ? undefined : "Email is switched off: messages are listed here but not sent.",
    forms: [
      { key: "qr", label: "New Points QR", description: "The old codes stop working. The new ones are emailed and can be printed.", fields: [cardField] },
      { key: "run", label: "Run Now", description: "Send release and expiry messages that are due.", fields: [] },
      { key: "statements", label: "Send Statements", description: "This month's statement to every active card, once.", fields: [] },
    ],
    rows: [
      ...withQr.map((membership) => ({
        id: membership.id, title: names.get(membership.id)!.name, kind: "Points QR", date: today(), status: "Current", summary: names.get(membership.id)!.vipNumber,
        details: (["weekday", "weekend"] as const).map((bucket) => ({ label: `${humanize(bucket)} points`, value: membership.cardState!.pointsQr![bucket], qr: true })),
        actions: [],
      })),
      ...emails.filter((item) => names.has(item.membershipRef ?? "")).map((item) => ({
        id: item.id, title: names.get(item.membershipRef!)!.name, kind: humanize(item.data.kind), date: item.date, status: humanize(item.status), summary: item.data.subject,
        details: [{ label: "To", value: item.data.to || "No email recorded" }, { label: "Message", value: item.data.body }, { label: "Attempts", value: String(item.data.attempts) }],
        actions: [],
      })),
    ],
  };
}

export async function act(actor: Actor, input: VipActionInput): Promise<VipActionResult> {
  if (input.action === "run") return { message: `Done. ${await runNotices(actor)} email(s) sent.` };
  if (input.action === "statements") return { message: `Done. ${await sendStatements(actor)} statement(s) sent.` };
  if (input.action !== "qr") throw invalid("Choose a valid action.");
  const { membership } = await card(actor, text(input, "card", "the card"));
  if (membership.status !== "active" || !membership.cardId || membership.cardState?.stopped) throw conflict("card_unusable", "This card cannot be used now.");
  const state = await issueQr(actor, membership, membership.cardId);
  const images = await Promise.all((["weekday", "weekend"] as const).map((bucket) => QRCode.toDataURL(state.pointsQr![bucket], { width: 240, margin: 2 })));
  await queueEmail(actor, { key: `email:qr:${state.pointsQr!.weekday}`, kind: "points_qr", membershipId: membership.id, subject: "Your Stay Points QR", body: "Show the weekday or weekend code when you use your points.", qr: images.join(" ") });
  return { message: "New Points QR ready. Open its row to view or print." };
}
