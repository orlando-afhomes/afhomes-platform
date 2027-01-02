import "server-only";
import type { VipActionInput } from "@/data/contracts/vip-work";
import { canSeeContractRecord } from "@/modules/identity/record-scope";
import { activeRoles } from "@/modules/identity/active-roles";
import { hasOperationPermission } from "@/modules/identity/permissions";
import { parseManilaDateOnly } from "@/shared/lib/dates";
import { formatDate } from "@/shared/lib/format-date";
import type { Actor } from "@/server/auth/actor";
import { listAll, uniqueViolation } from "@/server/db";
import { loadContract, loadCustomers, loadMembership, loadMemberships } from "@/server/repositories/records";
import { conflict, invalid, newId, notFound, today, transact, type AuditSpec } from "@/server/services/common";

/** A feature that waits for a company paper stays off on the live site until its switch is set. */
export const switchedOn = (name: string) => process.env[name] === "true" || Boolean(process.env.DATA_CONNECT_EMULATOR_HOST);

export type Record_<T> = { id: string; kind: string; key: string | null; status: string; date: string; membershipRef: string | null; data: T; version: number; createdByUser: string; createdAt: string };
const FIELDS = "id kind key status date membershipRef data version createdByUser createdAt";

export function loadRecords<T>(kind: string, filter: { membershipId?: string } = {}): Promise<Record_<T>[]> {
  const byMember = filter.membershipId ? ", membershipRef: { eq: $m }" : "";
  return listAll<Record_<T>>("vipRecords", FIELDS, {
    where: `{ kind: { eq: $kind }${byMember} }`, orderBy: "[{ createdAt: DESC }, { id: ASC }]",
    variableDefinitions: `$kind: String!${filter.membershipId ? ", $m: String!" : ""}`,
    variables: { kind, ...(filter.membershipId ? { m: filter.membershipId } : {}) },
  });
}

export async function findRecord<T>(id: string | null, kind: string): Promise<Record_<T>> {
  const found = (await loadRecords<T>(kind)).find((item) => item.id === id);
  if (!found) throw notFound("Record");
  return found;
}

export type Fx = { definition: string; field: string; variables: Record<string, unknown> };

export type NewRecord = { id?: string; kind: string; key?: string; status: string; date?: string; membershipId?: string; data: unknown };

export function insertFx(alias: string, actor: Actor | null, record: NewRecord): Fx {
  return {
    definition: `$${alias}: VipRecord_Data!`,
    field: `${alias}: vipRecord_insert(data: $${alias})`,
    variables: { [alias]: { id: record.id ?? newId(), kind: record.kind, key: record.key ?? null, status: record.status, date: record.date ?? today(), membershipRef: record.membershipId ?? null, data: record.data, createdByUser: actor?.userId ?? "system" } },
  };
}

/** Commits only when nobody changed the record since it was read. */
export function updateFx(alias: string, record: { id: string; version: number }, status: string, data: unknown): Fx {
  return {
    definition: `$${alias}Id: UUID!, $${alias}V: Int!, $${alias}Status: String!, $${alias}Data: Any!`,
    field: `${alias}: vipRecord_updateMany(where: { id: { eq: $${alias}Id }, version: { eq: $${alias}V } }, data: { status: $${alias}Status, data: $${alias}Data, version_update: { inc: 1 } }) @check(expr: "this == 1", message: "STALE_ROW")`,
    variables: { [`${alias}Id`]: record.id, [`${alias}V`]: record.version, [`${alias}Status`]: status, [`${alias}Data`]: data },
  };
}

export async function save(actor: Actor | null, parts: Fx[], audit: AuditSpec[], duplicate = "This was already recorded."): Promise<void> {
  try {
    await transact(actor, {
      variableDefinitions: parts.map((part) => part.definition).join(", "),
      fields: parts.map((part) => part.field).join("\n"),
      variables: Object.assign({}, ...parts.map((part) => part.variables)),
      audit,
    });
  } catch (error) {
    if (uniqueViolation(error)) throw conflict("duplicate_record", duplicate);
    throw error;
  }
}

export const audit = (action: string, id: string, module: "membership" | "stay-points", details: Record<string, unknown> = {}): AuditSpec =>
  ({ action, entityType: "membership", entityId: id, details: { module, ...details } });

/** Settings saved by name; the given value is used until someone saves one. */
export async function loadSetting<T>(name: string, fallback: T): Promise<{ record: Record_<T> | null; value: T }> {
  const record = (await loadRecords<T>("setting")).find((item) => item.key === `setting:${name}`) ?? null;
  return { record, value: record?.data ?? fallback };
}

/** Numbered slips such as EN-20261227-0003. The unique key stops two people taking the same number. */
export async function nextNumber(kind: string, prefix: string): Promise<string> {
  const stem = `${prefix}-${today().replaceAll("-", "")}-`;
  const used = (await loadRecords<unknown>(kind)).filter((item) => item.key?.startsWith(stem)).map((item) => Number(item.key!.slice(stem.length)));
  return `${stem}${String(Math.max(0, ...used) + 1).padStart(4, "0")}`;
}

export type CardChoice = { membershipId: string; name: string; vipNumber: string; label: string };

/** Every issued card this person may see, with its contract and customer. */
export async function visibleMemberships(actor: Actor) {
  const [memberships, customers] = await Promise.all([loadMemberships(), loadCustomers()]);
  const found = await Promise.all(memberships.filter((membership) => membership.cardId).map(async (membership) => {
    const record = await loadContract(membership.contractId);
    if (!record || !canSeeContractRecord(actor.identity, record.contract)) return null;
    return { membership, contract: record.contract, customer: customers.find((item) => item.id === membership.customerId) };
  }));
  return found.filter((item) => item !== null);
}

/** The active cards this person may see. */
export async function visibleCards(actor: Actor): Promise<CardChoice[]> {
  const [memberships, customers] = await Promise.all([loadMemberships(), loadCustomers()]);
  const cards: CardChoice[] = [];
  for (const membership of memberships) {
    if (membership.status !== "active" || !membership.cardId) continue;
    const found = await loadContract(membership.contractId);
    if (!found || !canSeeContractRecord(actor.identity, found.contract)) continue;
    const name = customers.find((item) => item.id === membership.customerId)?.displayName ?? "Unknown customer";
    cards.push({ membershipId: membership.id, name, vipNumber: membership.cardId, label: `${name} · ${membership.cardId}` });
  }
  return cards.sort((left, right) => left.label.localeCompare(right.label));
}

export async function card(actor: Actor, membershipId: string) {
  const membership = await loadMembership(membershipId);
  const found = membership ? await loadContract(membership.contractId) : null;
  if (!membership || !found || !canSeeContractRecord(actor.identity, found.contract)) throw notFound("Card");
  const customer = (await loadCustomers()).find((item) => item.id === membership.customerId);
  return { membership, contract: found.contract, customer, name: customer?.displayName ?? "Unknown customer" };
}

/**
 * Why this card cannot be used on a date, in words for the desk; null when it can. Status and payment hold are known only as they are
 * now, so an earlier date is checked against the card's own dates.
 */
export function problemOf(membership: Awaited<ReturnType<typeof card>>["membership"], date = today()): string | null {
  const now = date >= today();
  const stopped = membership.cardState?.stopped;
  if (stopped && (now || stopped.date <= date)) return "Card was stopped";
  if (now && membership.status !== "active") return "Card is not active";
  if (now && membership.financialHold) return "Card is on payment hold";
  if (!membership.validityEndDate || membership.validityEndDate < date) return membership.validityEndDate ? `Card expired on ${formatDate(membership.validityEndDate)}` : "Card has no validity date";
  if (membership.cardClaimDate && membership.cardClaimDate > date) return `Card was claimed on ${formatDate(membership.cardClaimDate)}`;
  return null;
}

/** The same rule as assertSecondPerson, for leaving out an action before its form is filled in. */
export const mayDecide = (actor: Actor, recordedBy: string) => recordedBy !== actor.userId || activeRoles(actor.identity).includes("super_admin");

/** A card list follows the record scope, so a role without it sees none. */
export const noCards = (actor: Actor, cards: CardChoice[]) =>
  cards.length || hasOperationPermission(actor.identity, "sales.viewAll") ? undefined : "No cards are shown. Your role also needs the record scope All sales. Ask an Administrator to add it.";

// ---------------------------------------------------------------- form values
export const text = (input: VipActionInput, name: string, label: string, required = true): string => {
  const value = (input.values[name] ?? "").trim();
  if (required && !value) throw invalid(`Enter ${label}.`, { [name]: `Enter ${label}.` });
  return value;
};
export const dateValue = (input: VipActionInput, name: string, label: string): string => {
  const value = text(input, name, label);
  if (!parseManilaDateOnly(value)) throw invalid(`Enter a valid date for ${label}.`, { [name]: "Use YYYY-MM-DD." });
  return value;
};
export const count = (input: VipActionInput, name: string, label: string, min = 0, max = 1_000_000): number => {
  const value = Number(text(input, name, label));
  if (!Number.isInteger(value) || value < min || value > max) throw invalid(`Enter ${label} from ${min} to ${max}.`, { [name]: "Check this number." });
  return value;
};
export const money = (input: VipActionInput, name: string, label: string, required = true): number => {
  const raw = text(input, name, label, required).replaceAll(",", "");
  if (!raw) return 0;
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(raw)) throw invalid(`Enter a valid amount for ${label}.`, { [name]: "Check the amount." });
  const [whole, cents = ""] = raw.split(".");
  return Number(whole) * 100 + Number(cents.padEnd(2, "0"));
};
