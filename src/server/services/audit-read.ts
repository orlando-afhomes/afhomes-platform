import "server-only";
import { ApiError } from "@/server/api/errors";
import type { Actor } from "@/server/auth/actor";
import { requireModuleAction, requireOperation } from "@/server/auth/authorize";
import { activeRoles } from "@/modules/identity/active-roles";
import { getGrantedModuleIds, hasOperationPermission, type AdminModuleId } from "@/modules/identity/permissions";
import { canSeeAuditEvent, isSellerActivityModule, type AuditSurface, type AuditViewer } from "@/modules/audit/event-access";
import { hasContinuousSupervision, type ReportingEdge } from "@/modules/audit/team-scope";
import { listAll } from "@/server/db";
import {
  AUDIT_DEFAULT_PAGE_SIZE,
  AUDIT_MAX_LATEST,
  AUDIT_MAX_PAGE_SIZE,
  AUDIT_MODULE_BY_ENTITY,
  SYSTEM_ACTOR_ID,
  type AuditActorOption,
  type AuditEvent,
  type AuditEventView,
  type AuditPage,
  type AuditQuery,
} from "@/modules/audit/types";
import { humanize } from "@/shared/lib/humanize";
import { recordLabel } from "@/shared/lib/record-label";
import { auditModuleOf } from "@/server/services/common";

type Json = Record<string, unknown>;
type AuditRow = {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  module: string | null;
  occurredAt: string;
  correlationId: string | null;
  details: Json | null;
  actorClass: string | null;
  actor: { id: string; displayName: string; member: { id: string } | null; staff: { id: string } | null } | null;
};
type RoleRow = { role: string; status: string; user: { id: string } | null };
type MemberRow = { id: string; parent: { id: string } | null; parentHistory: unknown };

const ROW_FIELDS = "id action entityType entityId module occurredAt correlationId details actorClass actor { id displayName member { id } staff { id } }";
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** A date-only bound means the whole Asia/Manila business day (UTC+8; no daylight saving). */
const startOfDay = (value: string) => (DATE_ONLY.test(value) ? `${value}T00:00:00.000+08:00` : value);
const endOfDay = (value: string) => (DATE_ONLY.test(value) ? `${value}T23:59:59.999+08:00` : value);

const textOf = (value: unknown): string | null => (typeof value === "string" && value ? value : null);

function moduleOf(row: AuditRow): AuditEvent["module"] {
  return auditModuleOf(row) as AuditEvent["module"];
}

function entityNameOf(row: AuditRow): string | null {
  return textOf(row.details?.displayReference) ?? null;
}

function relatedIdsOf(row: AuditRow): string[] {
  const value = row.details?.relatedRecordIds;
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

/** Who acted, for an event that never had a staff account behind it. */
const ACTOR_NAME: Record<string, string | undefined> = { customer: "VIP member", system: "System", public: "Website visitor" };

function viewOf(row: AuditRow, rolesByActor: Map<string, string[]>): AuditEventView {
  const name = entityNameOf(row);
  const actorId = row.actor?.id ?? SYSTEM_ACTOR_ID;
  const actorName = row.actor?.displayName
    ?? (row.entityType === "registration_application" ? "Applicant" : ACTOR_NAME[row.actorClass ?? ""] ?? "Deleted user");
  return {
    id: row.id,
    timestamp: row.occurredAt,
    actorId,
    actorName,
    // Roles are read as they stand now; the event itself keeps the actor's identity.
    actorRoles: rolesByActor.get(actorId) ?? [],
    module: moduleOf(row),
    action: row.action,
    entityType: row.entityType as AuditEventView["entityType"],
    entityId: row.entityId,
    entityLabel: recordLabel(humanize(row.entityType), name),
    entityName: name,
    entityDetail: null,
    // Every stored row is a committed change: the audit row is written in the same transaction as the
    // action, so a failed action leaves no row (doc 12 section 22.2). No other outcome is stored.
    outcome: "success",
    displayReference: name,
    previousValue: textOf(row.details?.previousValue),
    newValue: textOf(row.details?.newValue),
    reason: textOf(row.details?.reason),
    reasonRecorded: Boolean(row.details?.reason),
    relatedRecordIds: relatedIdsOf(row),
  };
}

type ValidatedQuery = {
  page: number;
  pageSize: number;
  module?: string;
  entityType?: string;
  action?: string;
  actorId?: string;
  entityId?: string;
  from?: string;
  to?: string;
  surface: AuditSurface;
  latest: boolean;
};

/** Validates paging and filter values; an invalid audit query is a controlled 422, never a 500. */
function validateQuery(query: AuditQuery): ValidatedQuery {
  const latest = query.latest === true;
  const page = latest ? 1 : query.page ?? 1;
  const maxSize = latest ? AUDIT_MAX_LATEST : AUDIT_MAX_PAGE_SIZE;
  const pageSize = query.pageSize ?? AUDIT_DEFAULT_PAGE_SIZE;
  if (!Number.isInteger(page) || page < 1) throw new ApiError(422, "invalid_audit_query", "page must be a whole number of 1 or more.");
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > maxSize) throw new ApiError(422, "invalid_audit_query", `pageSize must be a whole number between 1 and ${maxSize}.`);
  if (query.from !== undefined && Number.isNaN(Date.parse(query.from))) throw new ApiError(422, "invalid_audit_query", "from must be a valid date or timestamp.");
  if (query.to !== undefined && Number.isNaN(Date.parse(query.to))) throw new ApiError(422, "invalid_audit_query", "to must be a valid date or timestamp.");
  if (query.from !== undefined && query.to !== undefined && Date.parse(query.from) > Date.parse(query.to)) {
    throw new ApiError(422, "invalid_audit_query", "from must not be later than to.");
  }
  return {
    page, pageSize, latest,
    module: query.module, entityType: query.entityType, action: query.action,
    actorId: query.actorId, entityId: query.entityId, from: query.from, to: query.to,
    surface: query.surface === "security" ? "security" : query.surface === "activity" ? "activity" : "audit",
  };
}

/** The caller's own filters, and `ownerId` when the viewer can see only their own rows. Visibility is applied to the returned rows by the shared policy. */
function filterOf(query: ValidatedQuery, ownerId: string | null): { where: string; variableDefinitions: string; variables: Record<string, unknown> } {
  const clauses: string[] = [];
  const definitions: string[] = [];
  const variables: Record<string, unknown> = {};
  if (query.module) {
    // The stored module, plus pre-F8 rows that predate the column: the view shows those under their
    // record type's module, so the filter matches the same rows (filter and display agree).
    const legacyTypes = Object.entries(AUDIT_MODULE_BY_ENTITY).filter(([, moduleId]) => moduleId === query.module).map(([type]) => type);
    definitions.push("$module: String!", "$moduleEntities: [String!]!");
    variables.module = query.module;
    variables.moduleEntities = legacyTypes;
    clauses.push(`{ _or: [ { module: { eq: $module } }, { _and: [ { module: { isNull: true } }, { entityType: { in: $moduleEntities } } ] } ] }`);
  }
  if (query.entityType) { definitions.push("$entityType: String!"); variables.entityType = query.entityType; clauses.push("{ entityType: { eq: $entityType } }"); }
  if (query.action) { definitions.push("$action: String!"); variables.action = query.action; clauses.push("{ action: { eq: $action } }"); }
  if (query.actorId) { definitions.push("$actor: UUID!"); variables.actor = query.actorId; clauses.push("{ actor: { id: { eq: $actor } } }"); }
  if (ownerId) { definitions.push("$owner: UUID!"); variables.owner = ownerId; clauses.push("{ actor: { id: { eq: $owner } } }"); }
  if (query.entityId) { definitions.push("$entityId: String!"); variables.entityId = query.entityId; clauses.push("{ entityId: { eq: $entityId } }"); }
  if (query.from) { definitions.push("$from: Timestamp!"); variables.from = startOfDay(query.from); clauses.push("{ occurredAt: { ge: $from } }"); }
  if (query.to) { definitions.push("$to: Timestamp!"); variables.to = endOfDay(query.to); clauses.push("{ occurredAt: { le: $to } }"); }
  return {
    where: clauses.length > 0 ? `{ _and: [${clauses.join(", ")}] }` : "",
    variableDefinitions: definitions.join(", "),
    variables,
  };
}

function viewerOf(actor: Actor): AuditViewer {
  return {
    id: actor.userId,
    roles: activeRoles(actor.identity),
    memberId: actor.identity.memberId ?? null,
    modules: getGrantedModuleIds(actor.identity),
    oversight: hasOperationPermission(actor.identity, "audit.oversight"),
  };
}

const SALES_LEADER_ROLES = new Set(["svd", "ssm", "sm"]);

function isSalesLeader(viewer: AuditViewer): boolean {
  return Boolean(viewer.memberId) && viewer.roles.some((role) => SALES_LEADER_ROLES.has(role));
}

/** The acting seller, only when the event is proven seller work. Dual staff accounts keep staff work out of the tree. */
function actingSellerId(row: AuditRow): string | null {
  const memberId = row.actor?.member?.id;
  if (!memberId) return null;
  if (row.actor?.staff?.id && !isSellerActivityModule(moduleOf(row))) return null;
  return memberId;
}

function supervisionTree(members: readonly MemberRow[]): Record<string, { parentId: string | null; history: readonly ReportingEdge[] }> {
  const tree: Record<string, { parentId: string | null; history: readonly ReportingEdge[] }> = {};
  for (const member of members) {
    tree[member.id] = {
      parentId: member.parent?.id ?? null,
      history: Array.isArray(member.parentHistory) ? (member.parentHistory as ReportingEdge[]) : [],
    };
  }
  return tree;
}

/** Rows the viewer may see, already ordered newest first. Every other surface is built from this. */
async function visibleRows(actor: Actor, query: ValidatedQuery): Promise<{ viewer: AuditViewer; rows: AuditRow[] }> {
  const viewer = viewerOf(actor);
  if (query.surface === "security" && !viewer.oversight) {
    throw new ApiError(403, "forbidden", "You do not have permission to view security history.");
  }
  const leader = isSalesLeader(viewer);
  const tree = leader ? supervisionTree(await listAll<MemberRow>("members", "id parent { id } parentHistory")) : null;
  const supervision = new Map<string, boolean>();
  const visible = (row: AuditRow) => {
    const sellerId = actingSellerId(row);
    let supervised = false;
    if (leader && tree && sellerId && row.actorClass === "operator") {
      const key = `${sellerId}|${row.occurredAt}`;
      supervised = supervision.get(key) ?? hasContinuousSupervision(tree, viewer.memberId!, sellerId, row.occurredAt);
      supervision.set(key, supervised);
    }
    return canSeeAuditEvent(viewer, {
      actorId: row.actor?.id ?? null,
      actorClass: row.actorClass,
      actorMemberId: sellerId,
      module: moduleOf(row),
      action: row.action,
      supervised,
    }, query.surface);
  };
  // canSeeAuditEvent shows other people's rows only to an administrator or a sales leader.
  const ownOnly = !leader && !viewer.roles.some((role) => role === "super_admin" || role === "admin");
  const rows: AuditRow[] = [];
  await listAll<AuditRow>("auditEvents", ROW_FIELDS, {
    ...filterOf(query, ownOnly ? viewer.id : null),
    orderBy: "[{ occurredAt: DESC }, { id: DESC }]",
    pageSize: 500,
    until: (page) => {
      rows.push(...page.filter(visible));
      return query.latest && rows.length >= query.pageSize;
    },
  });
  return { viewer, rows: query.latest ? rows.slice(0, query.pageSize) : rows };
}

async function rolesByActor(actorIds: readonly string[]): Promise<Map<string, string[]>> {
  if (actorIds.length === 0) return new Map();
  const wanted = new Set(actorIds);
  const rows = await listAll<RoleRow>("roleAssignments", "role status user { id }", { orderBy: "[{ role: ASC }]" });
  const grouped = new Map<string, string[]>();
  for (const row of rows) {
    const id = row.user?.id;
    if (!id || !wanted.has(id) || row.status !== "active") continue;
    grouped.set(id, [...(grouped.get(id) ?? []), row.role]);
  }
  return grouped;
}

const recordId = (value: string) => value.replaceAll("-", "").toLowerCase();
const CUSTOM_ROLE = /custom:([0-9a-f]{32})/gi;

/**
 * Puts the present name on account, staff, role and department events, which record only an id, and a role's name in place of its
 * code. A viewer gets a name only when one of their own modules already shows that record.
 */
async function withRecordNames(viewer: AuditViewer, items: AuditEventView[]): Promise<AuditEventView[]> {
  const may = (...modules: AdminModuleId[]) => modules.some((id) => viewer.modules.has(id));
  const unnamed = (type: string) => items.filter((item) => item.entityType === type && !item.entityName).map((item) => recordId(item.entityId));
  const coded = items.flatMap((item) => [...`${item.previousValue ?? ""} ${item.newValue ?? ""}`.matchAll(CUSTOM_ROLE)].map((match) => match[1].toLowerCase()));
  const named = async <T extends { id: string }>(field: string, selection: string, ids: string[], nameOf: (row: T) => string | null) => {
    const wanted = [...new Set(ids.filter((id) => /^[0-9a-f]{32}$/.test(id)))];
    const rows = wanted.length ? await listAll<T>(field, `id ${selection}`, { where: "{ id: { in: $ids } }", variableDefinitions: "$ids: [UUID!]!", variables: { ids: wanted } }) : [];
    return new Map(rows.map((row) => [recordId(row.id), nameOf(row)]));
  };
  type Named = { id: string; name: string };
  const [account, staff, role, department] = await Promise.all([
    named<{ id: string; displayName: string; staff: { id: string } | null }>("userAccounts", "displayName staff { id }", may("accounts", "staff") ? unnamed("account") : [], (row) => (may("accounts") || row.staff ? row.displayName : null)),
    named<{ id: string; displayName: string }>("staffMembers", "displayName", may("staff") ? unnamed("staff") : [], (row) => row.displayName),
    named<Named>("customRoles", "name", may("roles", "accounts") ? [...unnamed("custom-role"), ...coded] : [], (row) => row.name),
    named<Named>("departments", "name", may("departments") ? unnamed("department") : [], (row) => row.name),
  ]);
  const names: Record<string, Map<string, string | null> | undefined> = { account, staff, "custom-role": role, department };
  const readable = (value: string | null) => value?.replace(CUSTOM_ROLE, (_code, id: string) => role.get(id.toLowerCase()) ?? "Custom role") ?? null;
  return items.map((item) => {
    const name = item.entityName ?? (item.entityType === "system-role" ? humanize(item.entityId) : names[item.entityType]?.get(recordId(item.entityId)) ?? null);
    return { ...item, entityName: name, entityLabel: recordLabel(humanize(item.entityType), name), previousValue: readable(item.previousValue), newValue: readable(item.newValue) };
  });
}

async function pageOf(viewer: AuditViewer, rows: readonly AuditRow[], query: ValidatedQuery, roles: Map<string, string[]>): Promise<AuditPage> {
  const start = (query.page - 1) * query.pageSize;
  return {
    items: await withRecordNames(viewer, rows.slice(start, start + query.pageSize).map((row) => viewOf(row, roles))),
    page: query.page,
    pageSize: query.pageSize,
    total: rows.length,
  };
}

/**
 * Read-only, privacy-projected audit history (doc 12 section 19). The shared
 * visibility policy scopes rows and the total before anything is serialized;
 * paging is applied to the visible set so a page never leaks a hidden row.
 */
export async function listAuditEvents(actor: Actor, query: AuditQuery = {}): Promise<AuditPage> {
  requireOperation(actor, "audit.read");
  requireModuleAction(actor, "audit-logs", "view");
  const validated = validateQuery(query);
  const { viewer, rows } = await visibleRows(actor, validated);
  const roles = await rolesByActor(rows.map((row) => row.actor?.id).filter((id): id is string => Boolean(id)));
  return pageOf(viewer, rows, validated, roles);
}

/**
 * The bell and Activity: eligible business history for every signed-in person,
 * including their own completed actions and, for a sales leader, their
 * continuously supervised downline. No Audit Logs permission is needed, and no
 * security row is ever returned.
 */
export async function listActivity(actor: Actor, query: AuditQuery = {}): Promise<AuditPage> {
  const validated = validateQuery({ ...query, surface: "activity" });
  const { viewer, rows } = await visibleRows(actor, validated);
  const roles = await rolesByActor(rows.map((row) => row.actor?.id).filter((id): id is string => Boolean(id)));
  return pageOf(viewer, rows, validated, roles);
}

async function actorOptions(actor: Actor, query: AuditQuery): Promise<AuditActorOption[]> {
  const { rows } = await visibleRows(actor, validateQuery(query));
  const seen = new Map<string, string>();
  for (const row of rows) {
    if (row.actor) seen.set(row.actor.id, row.actor.displayName);
  }
  return [...seen.entries()]
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/** Everyone who appears as an actor in the visible audit history, for the Audit Logs filter. */
export async function listAuditActors(actor: Actor, query: AuditQuery = {}): Promise<AuditActorOption[]> {
  requireOperation(actor, "audit.read");
  requireModuleAction(actor, "audit-logs", "view");
  return actorOptions(actor, { ...query, surface: query.surface === "security" ? "security" : undefined });
}

/** Everyone who appears in the viewer's own Activity, without needing the Audit Logs grant. */
export async function listActivityActors(actor: Actor, query: AuditQuery = {}): Promise<AuditActorOption[]> {
  return actorOptions(actor, { ...query, surface: "activity" });
}
