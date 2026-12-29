import "server-only";
import type { VipActionInput, VipActionResult, VipView } from "@/data/contracts/vip-work";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import { hasOperationPermission } from "@/modules/identity/permissions";
import { activeRoles } from "@/modules/identity/active-roles";
import type { CardState } from "@/modules/membership/types";
import { ladderStep } from "@/modules/vip-work/rules";
import { addDaysToDate } from "@/shared/lib/dates";
import { formatDate } from "@/shared/lib/format-date";
import { humanize } from "@/shared/lib/humanize";
import type { Actor } from "@/server/auth/actor";
import { requireOperation } from "@/server/auth/authorize";
import { conflict, invalid, today, versionedUpdate } from "@/server/services/common";
import { audit, card, dateValue, findRecord, insertFx, loadRecords, save, switchedOn, text, updateFx, visibleCards, type Fx } from "@/server/services/vip-work/store";

export type Case = { type: "public_offer" | "impersonation" | "collusion"; evidence: string; noticeDate: string; answer?: string; finding?: boolean; action?: string; decisionReason?: string };

const enabled = () => switchedOn("AFHOMES_MISUSE_LIVE");
/** Ending a card also needs a Grant or Terms of Use that allows it. */
const terminationOn = () => switchedOn("AFHOMES_TERMINATION_LIVE");
const TYPES = [{ value: "public_offer", label: "Offering the discount to the public" }, { value: "impersonation", label: "Pretending to be the cardholder" }, { value: "collusion", label: "Arrangement with staff" }];

const findings = (cases: Awaited<ReturnType<typeof loadRecords<Case>>>) => cases.filter((item) => item.data.type === "public_offer" && item.data.finding).map((item) => item.date);

export async function view(actor: Actor): Promise<VipView> {
  const [cards, cases] = await Promise.all([visibleCards(actor), loadRecords<Case>("case")]);
  const names = new Map(cards.map((item) => [item.membershipId, item]));
  const decider = hasOperationPermission(actor.identity, "vip.case.decide");
  return {
    enabled: enabled(),
    notice: "A person always decides. Nothing is punished automatically.",
    forms: !enabled() || !hasOperationPermission(actor.identity, "vip.case.record") ? [] : [{
      key: "open", label: "Open Case", description: "The member has 7 days from the notice to answer.",
      fields: [
        { name: "card", label: "Card", type: "select", required: true, options: cards.map((item) => ({ value: item.membershipId, label: item.label })) },
        { name: "type", label: "What Happened", type: "select", required: true, options: TYPES },
        { name: "date", label: "Date It Happened", type: "date", required: true },
        { name: "evidence", label: "Evidence And Where It Is Kept", placeholder: "What proof you have, and where it is filed", type: "textarea", required: true },
        { name: "noticeDate", label: "Date The Notice Was Given", type: "date", required: true },
      ],
    }],
    // A terminated card is no longer active, so its case still lists by its own record.
    rows: cases.map((item) => {
      const earlier = findings(cases.filter((other) => other.membershipRef === item.membershipRef && other.id !== item.id));
      const next = ladderStep(earlier, item.date);
      return {
        id: item.id, title: names.get(item.membershipRef!)?.name ?? "Card no longer active", kind: TYPES.find((type) => type.value === item.data.type)!.label, date: item.date,
        status: humanize(item.status), summary: item.data.action ?? (item.data.type === "public_offer" ? `Next step: ${next.label}` : "Needs management review"),
        details: [
          { label: "Evidence", value: item.data.evidence }, { label: "Notice given", value: formatDate(item.data.noticeDate) },
          { label: "Answer due", value: formatDate(addDaysToDate(item.data.noticeDate, 7)!) }, { label: "Member's answer", value: item.data.answer ?? "" },
          { label: "Findings in the last 3 years", value: String(next.step - 1) }, { label: "Decision", value: item.data.decisionReason ?? "" },
        ],
        actions: !enabled() || item.status !== "open" ? [] : [
          { key: "answer", label: "Record Answer", fields: [{ name: "answer", label: "Member's Answer", placeholder: "What the member said, in their own words", type: "textarea" as const, required: true }] },
          ...(decider ? [{ key: "decide", label: "Decide Case", danger: true, fields: [
            { name: "finding", label: "Decision", type: "select" as const, required: true, options: [{ value: "yes", label: "Misuse found" }, { value: "no", label: "No misuse" }] },
            { name: "reason", label: "Written Reason", placeholder: "What proof supports this decision?", type: "textarea" as const, required: true },
            ...(terminationOn() && item.data.type !== "public_offer" ? [{ name: "terminate", label: "End the card (management approval)", type: "checkbox" as const }] : []),
          ] }] : []),
        ],
      };
    }),
  };
}

export async function act(actor: Actor, input: VipActionInput): Promise<VipActionResult> {
  if (!enabled()) throw conflict("misuse_off", "Misuse cases are not switched on yet.");
  if (input.action === "open") {
    requireOperation(actor, "vip.case.record");
    const { membership } = await card(actor, text(input, "card", "the card"));
    const type = text(input, "type", "what happened") as Case["type"];
    if (!TYPES.some((item) => item.value === type)) throw invalid("Choose what happened.", { type: "Choose one." });
    const date = dateValue(input, "date", "the date");
    const noticeDate = dateValue(input, "noticeDate", "the notice date");
    if (date > today() || noticeDate > today() || noticeDate < date) throw invalid("Check the dates.", { noticeDate: "The notice comes after the event, not in the future." });
    const data: Case = { type, evidence: text(input, "evidence", "the evidence"), noticeDate };
    await save(actor, [insertFx("row", actor, { kind: "case", status: "open", date, membershipId: membership.id, data })], [audit(BUSINESS_AUDIT_ACTIONS.MISUSE_CASE_OPENED, membership.id, "membership", { displayReference: membership.cardId, newValue: type })]);
    return { message: "Case opened." };
  }
  const found = await findRecord<Case>(input.id, "case");
  if (found.status !== "open") throw conflict("decided", "This case is already decided.");
  const { membership } = await card(actor, found.membershipRef!);
  if (input.action === "answer") {
    requireOperation(actor, "vip.case.record");
    await save(actor, [updateFx("row", found, "open", { ...found.data, answer: text(input, "answer", "the answer") })], [audit(BUSINESS_AUDIT_ACTIONS.MISUSE_ANSWER_RECORDED, membership.id, "membership", { displayReference: membership.cardId })]);
    return { message: "Answer recorded." };
  }
  if (input.action !== "decide") throw invalid("Choose a valid action.");
  requireOperation(actor, "vip.case.decide");
  if (!found.data.answer && today() <= addDaysToDate(found.data.noticeDate, 7)!) throw conflict("answer_time", "The member still has time to answer.");
  const reason = text(input, "reason", "the reason");
  const finding = text(input, "finding", "the decision") === "yes";
  const terminate = finding && input.values["terminate"] === "true";
  if (terminate && (!terminationOn() || !activeRoles(actor.identity).includes("super_admin"))) throw conflict("termination_off", "Ending a card needs management approval and is not switched on.");
  const earlier = findings((await loadRecords<Case>("case", { membershipId: membership.id })).filter((item) => item.id !== found.id));
  const step = finding && found.data.type === "public_offer" ? ladderStep(earlier, found.date) : null;
  const parts: Fx[] = [updateFx("row", found, "decided", { ...found.data, finding, decisionReason: reason, action: terminate ? "Card ended" : step?.label ?? (finding ? "Misuse recorded" : "No misuse") })];
  if (terminate || (step && step.status !== "active")) {
    const state: CardState = { issueNumber: 1, ...membership.cardState, ...(step ? { companion: { status: step.status, ...(step.until ? { until: step.until } : {}) } } : {}) };
    parts.push({
      definition: "$member: UUID!, $mv: Int!, $state: Any!",
      field: versionedUpdate("membership", "member", "member", "mv", `cardState: $state${terminate ? ', status: "cancelled"' : ""}`),
      variables: { member: membership.id, mv: membership.version ?? 0, state },
    });
  }
  await save(actor, parts, [audit(BUSINESS_AUDIT_ACTIONS.MISUSE_CASE_DECIDED, membership.id, "membership", { displayReference: membership.cardId, newValue: terminate ? "card ended" : step?.label ?? String(finding), reason })]);
  return { message: step || terminate ? "Decided. Export a new POS card list." : "Decided." };
}
