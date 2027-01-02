import "server-only";
import { timingSafeEqual } from "node:crypto";
import QRCode from "qrcode";
import type { VipActionInput, VipActionResult, VipView } from "@/data/contracts/vip-work";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import { portalDate } from "@/modules/customer-portal/fill-text";
import { pointsUse } from "@/modules/customer-portal/points-use";
import type { CardState, Membership } from "@/modules/membership/types";
import { monthBefore, statementText } from "@/modules/vip-work/statement";
import { addDaysToDate } from "@/shared/lib/dates";
import { formatDate } from "@/shared/lib/format-date";
import { humanize } from "@/shared/lib/humanize";
import type { Actor } from "@/server/auth/actor";
import { loadContract, loadLedgerEntries, loadMembership, loadMembershipRecord, loadMemberships } from "@/server/repositories/records";
import { conflict, invalid, newId, today, transact, versionedUpdate } from "@/server/services/common";
import { computeLedger, ledgerOf } from "@/server/services/stay-ledger";
import { emailOn, isStuck, queueEmail, sendAgain, settled, tryEmail, type Email, type Message } from "@/server/services/vip-work/email";
import { card, findRecord, loadRecords, text, visibleCards } from "@/server/services/vip-work/store";

/** Emails one run sends, so the request ends in time. Each takes more than a second; the rest go out on the next run. */
const EMAILS_A_RUN = 60;

/** `failed`: refused by the mail provider, or no answer came. `skipped`: cards that could not be read. `remaining`: messages left for the next run. */
export type EmailRun = { sent: number; failed: number; skipped: number; remaining: number };

/** Runs one task for every active card. One bad card never stops the others. */
async function everyCard(run: EmailRun, task: (membership: Membership) => Promise<void>): Promise<void> {
  for (const membership of await loadMemberships()) {
    if (membership.status !== "active" || !membership.cardId) continue;
    try {
      await task(membership);
    } catch (error) {
      run.skipped += 1;
      console.error("VIP messages: a card was skipped", membership.id, error instanceof Error ? error.name : "Error");
    }
  }
}

const startRun = (): EmailRun => ({ sent: 0, failed: 0, skipped: 0, remaining: 0 });

async function sendInRun(actor: Actor | null, run: EmailRun, message: Message, done: ReadonlySet<string>): Promise<void> {
  if (done.has(message.key)) return;
  if (run.sent + run.failed >= EMAILS_A_RUN) {
    run.remaining += 1;
    return;
  }
  const result = await tryEmail(actor, message);
  if (result) run[result === "sent" ? "sent" : "failed"] += 1;
}

/** Messages that are finished, read once for the whole run. */
const doneKeys = async () => new Set((await loadRecords<Email>("email")).filter((row) => settled(row) || !emailOn()).map((row) => row.key ?? ""));

/** Releases of the last 30 days and card endings 60 and 30 days ahead. Gifts that are due are recorded first. Safe to run any number of times. */
export async function runNotices(actor: Actor | null, run = startRun()): Promise<EmailRun> {
  const since = addDaysToDate(today(), -30)!;
  const done = await doneKeys();
  await everyCard(run, async (found) => {
    const record = await loadContract(found.contractId);
    if (record) await ledgerOf(actor, found, record.contract);
    // Reading the ledger can start the validity of a card nobody claimed.
    const membership = (await loadMembership(found.id)) ?? found;
    for (const entry of await loadLedgerEntries(membership.id)) {
      if ((entry.type !== "release" && entry.type !== "waiver_release") || entry.date < since) continue;
      // The former holder's gifts are not told to the new one.
      if (membership.transferDate && entry.date <= membership.transferDate) continue;
      await sendInRun(actor, run, { key: `email:release:${membership.id}:${entry.tranche}`, kind: "points_released", membershipId: membership.id, subject: "Your Stay Points are ready", body: `Your year ${entry.tranche} Stay Points were released on ${formatDate(entry.date)}.` }, done);
    }
    for (const days of [60, 30]) {
      const end = membership.validityEndDate;
      if (!end || end < today() || end > addDaysToDate(today(), days)!) continue;
      await sendInRun(actor, run, { key: `email:expiry${days}:${membership.id}:${end}`, kind: "expiry_reminder", membershipId: membership.id, subject: "Your AFhomes VIP card ends soon", body: `Your card and unused Stay Points are valid until ${formatDate(end)}.` }, done);
    }
  });
  return run;
}

/** Last month's statement, once for each card that was active in that month. */
export async function sendStatements(actor: Actor | null, run = startRun()): Promise<EmailRun> {
  const month = monthBefore(today());
  const done = await doneKeys();
  await everyCard(run, async (found) => {
    const key = `email:monthly:${found.id}:${month}`;
    if (done.has(key) || (found.activationDate ?? "").slice(0, 7) > month) return;
    // A run lasts minutes, and the card may have gone to another holder since it started.
    const membership = await loadMembership(found.id);
    if (membership?.status !== "active") return;
    const record = await loadMembershipRecord(membership.id, membership.productCode);
    // The same computation as the staff screens and the member's app.
    const ledger = record.contract ? computeLedger(membership, record.contract, record, today()) : null;
    const desk = (kind: string) => record.desk.filter((item) => item.kind === kind);
    const body = statementText({
      month, today: today(), customerId: membership.customerId, transferDate: membership.transferDate ?? null,
      entries: ledger?.entries ?? [], uses: pointsUse(record.movements, desk("stay"), desk("slip"), today()),
      balance: { weekday: ledger?.balances.spendableWeekday ?? 0, weekend: ledger?.balances.spendableWeekend ?? 0 },
    });
    await sendInRun(actor, run, { key, kind: "statement", membershipId: membership.id, subject: `Your AFhomes statement for ${portalDate("en", `${month}-01`, "month")}`, body, customerId: membership.customerId }, done);
  });
  return run;
}

/** The scheduled call proves itself with a shared secret; without one set, it is always refused. */
export function scheduleAllowed(given: string | null): boolean {
  const secret = process.env.AFHOMES_SCHEDULE_SECRET;
  if (!secret || !given) return false;
  const a = Buffer.from(secret);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** The daily run. Statements go out in the first three weeks, so a missed or full run is made up the next day. */
export async function runScheduled(): Promise<EmailRun> {
  const run = await runNotices(null);
  return today().slice(8) <= "21" ? sendStatements(null, run) : run;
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
      { key: "statements", label: "Send Statements", description: "Last month's statement to every active card, once.", fields: [] },
    ],
    rows: [
      ...withQr.map((membership) => ({
        id: membership.id, title: names.get(membership.id)!.name, kind: "Points QR", date: today(), status: "Current", summary: names.get(membership.id)!.vipNumber,
        details: (["weekday", "weekend"] as const).map((bucket) => ({ label: `${humanize(bucket)} points`, value: membership.cardState!.pointsQr![bucket], qr: true })),
        actions: [],
      })),
      ...emails.filter((item) => names.has(item.membershipRef ?? "")).map((item) => ({
        id: item.id, title: names.get(item.membershipRef!)!.name, kind: humanize(item.data.kind), date: item.date, status: isStuck(item) ? "Needs Checking" : humanize(item.status), summary: item.data.subject,
        details: [{ label: "To", value: item.data.to || "No email recorded" }, { label: "Message", value: item.data.body }, { label: "Attempts", value: String(item.data.attempts) },
          { label: "To check", value: isStuck(item) ? "Sending stopped in the middle. Check with the mail provider whether it arrived." : "" }],
        actions: isStuck(item) && emailOn() ? [{ key: "send-again", label: "Send Again", description: "Only when the mail provider shows that it was not sent. The member could get it twice.", fields: [] }] : [],
      })),
    ],
  };
}

const AGAIN = { sent: "Message sent.", failed: "The mail provider refused the message.", unsure: "No answer came from the mail provider. Check again later whether it arrived." };
const runText = ({ sent, failed, skipped, remaining }: EmailRun, word: string) => [`Done. ${sent} ${word}(s) sent.`, failed ? `${failed} failed.` : "", skipped ? `${skipped} card(s) could not be read.` : "", remaining ? `${remaining} more go out on the next run.` : ""].filter(Boolean).join(" ");

export async function act(actor: Actor, input: VipActionInput): Promise<VipActionResult> {
  if (input.action === "run") return { message: runText(await runNotices(actor), "email") };
  if (input.action === "statements") return { message: runText(await sendStatements(actor), "statement") };
  if (input.action === "send-again") {
    const row = await findRecord<Email>(input.id, "email");
    await card(actor, row.membershipRef!);
    return { message: AGAIN[await sendAgain(actor, row)] };
  }
  if (input.action !== "qr") throw invalid("Choose a valid action.");
  const { membership } = await card(actor, text(input, "card", "the card"));
  if (membership.status !== "active" || !membership.cardId || membership.cardState?.stopped) throw conflict("card_unusable", "This card cannot be used now.");
  const state = await issueQr(actor, membership, membership.cardId);
  const images = await Promise.all((["weekday", "weekend"] as const).map((bucket) => QRCode.toDataURL(state.pointsQr![bucket], { width: 240, margin: 2 })));
  await queueEmail(actor, { key: `email:qr:${state.pointsQr!.weekday}`, kind: "points_qr", membershipId: membership.id, subject: "Your Stay Points QR", body: "Show the weekday or weekend code when you use your points.", qr: images.join(" ") });
  return { message: "New Points QR ready. Open its row to view or print." };
}
