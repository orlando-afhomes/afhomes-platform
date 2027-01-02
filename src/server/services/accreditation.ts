import "server-only";
import { ApiError } from "@/server/api/errors";
import { hasOperationPermission } from "@/modules/identity/permissions";
import { getVisibleMemberIds } from "@/modules/identity/record-scope";
import type { Actor } from "@/server/auth/actor";
import { requireModuleAction } from "@/server/auth/authorize";
import type {
  AaNumberResolution,
  AccreditationStatusRequest,
  EndAccreditationInput,
  LiftSuspensionInput,
  PublicAccreditationResult,
  RenewAccreditationInput,
  SuspendAccreditationInput,
} from "@/data/contracts/accreditation-repository";
import type { AccreditationAdminStatus, AccreditationRecord, AccreditationSuspensionPeriod } from "@/modules/accreditation/types";
import { validateExistingAaIdentifier } from "@/modules/accreditation/identifiers";
import { maskPublicName } from "@/modules/accreditation/public-name";
import { addOneYear, calculateRenewedExpiry, classifyRenewalTiming, formatManilaDateParts, manilaToday, parseManilaDateOnly } from "@/modules/accreditation/dates";
import { getCurrentAccreditationRecord, getSellerStanding, hasAmbiguousAccreditation, resolveAaNumber as resolveQuotedAaNumber } from "@/modules/accreditation/eligibility";
import { findOpenSuspension, getSuspensionPeriods } from "@/modules/accreditation/periods";
import { canRunAccreditationLifecycle, canTransitionAccreditationStatus, transitionRequiresReason } from "@/modules/accreditation/transitions";
import { toAaYearMonth } from "@/modules/accreditation/issuance";
import { loadAccreditations, loadAccreditationsByMember, loadAccreditation, loadMembers, loadSeatVacancies, type MemberRecord } from "@/server/repositories/sales-network";
import { vacancyStartDate, type SeatVacancy } from "@/modules/sales-network/vacancy";
import { conflict, invalid, newId, notFound, nowIso, transact, type AuditSpec } from "@/server/services/common";
import { withAaAllocation } from "@/server/services/sales-network";

/** Doc 03 section 9.1: the Administrator (Supervisor) or Super Administrator approves and changes seller accreditation. */
const canApproveAccreditation = (actor: Actor) => hasOperationPermission(actor.identity, "accreditation.approve");
const isAdmin = (actor: Actor) => canApproveAccreditation(actor);

function visibleMemberIds(actor: Actor, members: MemberRecord[]): Set<string> {
  return isAdmin(actor) ? new Set(members.map((member) => member.id)) : getVisibleMemberIds(actor.identity, { members });
}

const audit = (action: string, entityId: string, details: Record<string, unknown>, relatedRecordIds?: string[]) => ({
  action,
  entityType: "accreditation",
  entityId,
  details: { module: "accreditation", ...details, ...(relatedRecordIds?.length ? { relatedRecordIds } : {}) },
});

const SENSITIVE_HISTORY = new Set(["suspended", "suspension_lifted", "revoked"]);

/** The suspension/end reason is for the Administrator, Super Administrator and audit log only (2026-12-08). */
function redactSensitiveHistory(record: AccreditationRecord, actor: Actor): AccreditationRecord {
  if (isAdmin(actor) || !record.history.some((entry) => SENSITIVE_HISTORY.has(entry.operation) && entry.reason)) return record;
  return {
    ...record,
    history: record.history.map((entry) => SENSITIVE_HISTORY.has(entry.operation) ? { ...entry, reason: null } : entry),
  };
}

// ---------------------------------------------------------------- reads
export async function listAccreditations(actor: Actor): Promise<AccreditationRecord[]> {
  requireModuleAction(actor, "sales-network-members", "view");
  const [members, records] = await Promise.all([loadMembers(), loadAccreditations()]);
  const visible = visibleMemberIds(actor, members);
  return records.filter((record) => visible.has(record.memberId)).map((record) => redactSensitiveHistory(record, actor));
}

export async function getAccreditation(actor: Actor, id: string): Promise<AccreditationRecord> {
  requireModuleAction(actor, "sales-network-members", "view");
  const record = await loadAccreditation(id);
  if (!record) throw notFound("Accreditation");
  const members = await loadMembers();
  if (!visibleMemberIds(actor, members).has(record.memberId)) throw notFound("Accreditation");
  return redactSensitiveHistory(record, actor);
}

export async function listMemberAccreditations(actor: Actor, memberId: string): Promise<AccreditationRecord[]> {
  requireModuleAction(actor, "sales-network-members", "view");
  const members = await loadMembers();
  if (!visibleMemberIds(actor, members).has(memberId)) return [];
  return (await loadAccreditationsByMember(memberId)).map((record) => redactSensitiveHistory(record, actor));
}

export async function currentMemberAccreditation(actor: Actor, memberId: string): Promise<AccreditationRecord | null> {
  const records = await listMemberAccreditations(actor, memberId);
  return getCurrentAccreditationRecord(records);
}

/** Public verification by exact AA number; restricted projection (doc 03 section 9). */
export async function verifyPublic(aaNumber: string): Promise<PublicAccreditationResult | null> {
  if (!validateExistingAaIdentifier(aaNumber).ok) return null;
  const [records, members] = await Promise.all([loadAccreditations(), loadMembers()]);
  const resolved = resolveQuotedAaNumber(records, aaNumber);
  const record = resolved?.record;
  if (!resolved || !record?.aaNumber) return null;
  const memberRecords = records.filter((item) => item.memberId === record.memberId);
  if (hasAmbiguousAccreditation(memberRecords) || getCurrentAccreditationRecord(memberRecords)?.id !== record.id) return null;
  const standing = getSellerStanding(record, manilaToday());
  if (standing.state === "blocked") return null;
  const member = members.find((item) => item.id === record.memberId);
  return {
    aaNumber: record.aaNumber,
    status: standing.state === "expired" ? "expired" : "valid",
    classification: record.classification,
    validUntil: record.classification === "OST" ? record.expiryDate : null,
    quotedNumberSuperseded: !resolved.quotedNumberIsCurrent,
    maskedName: maskPublicName(member?.displayName),
    photoUrl: member?.sellerProfile?.profilePhotoUrl ?? null,
  };
}

export async function resolveAaNumberForActor(actor: Actor, aaNumber: string): Promise<AaNumberResolution | null> {
  const [records, members] = await Promise.all([loadAccreditations(), loadMembers()]);
  const visible = visibleMemberIds(actor, members);
  const resolved = resolveQuotedAaNumber(records.filter((record) => visible.has(record.memberId)), aaNumber);
  if (!resolved?.record.aaNumber) return null;
  return { memberId: resolved.record.memberId, recordId: resolved.record.id, currentAaNumber: resolved.record.aaNumber, quotedNumberIsCurrent: resolved.quotedNumberIsCurrent };
}

// ---------------------------------------------------------------- writes
export async function updateAccreditationStatus(
  actor: Actor,
  recordId: string,
  requested: AccreditationStatusRequest,
  expectedPrevious?: AccreditationAdminStatus,
  reason?: string,
): Promise<AccreditationRecord> {
  if (!canApproveAccreditation(actor)) throw new ApiError(403, "forbidden", "Accreditation status changes require Administrator or Super Administrator authorization.");
  requireModuleAction(actor, "sales-network-members", "edit");
  const [records, members] = await Promise.all([loadAccreditations(), loadMembers()]);
  const record = records.find((item) => item.id === recordId);
  if (!record) throw notFound("Accreditation");
  if (!visibleMemberIds(actor, members).has(record.memberId)) throw notFound("Accreditation");
  const memberRecords = records.filter((item) => item.memberId === record.memberId);
  if (hasAmbiguousAccreditation(memberRecords)) throw conflict("ambiguous_accreditation", "Accreditation records for this seller are ambiguous; resolve them before updating.");
  if (expectedPrevious && record.adminStatus !== expectedPrevious) throw conflict("stale_accreditation", "Accreditation status changed since this view loaded; refresh and try again.");
  const allowed = canTransitionAccreditationStatus(record.adminStatus, requested);
  if (!allowed.ok) throw invalid(allowed.message);
  const trimmedReason = reason?.trim() || null;
  if (transitionRequiresReason(record.adminStatus, requested) && !trimmedReason) throw invalid("A reason is required for this status change.");
  if (requested === "active") {
    if (!record.aaNumber) throw invalid("Accreditation cannot be approved without an issued accreditation number.");
    if (!record.effectiveDate || !record.expiryDate) throw invalid("Accreditation cannot be approved without complete original and expiry dates.");
  }
  const nextStatus: AccreditationAdminStatus = requested === "active" ? "active" : requested === "cancel" ? "cancelled" : "pending";
  const previousStatus = record.adminStatus;
  const history = [
    ...record.history,
    {
      operation: nextStatus === "active" ? ("reactivated" as const) : nextStatus === "cancelled" ? ("cancelled" as const) : ("reverted" as const),
      reason: trimmedReason ?? (nextStatus === "active" ? "Approved (pending → active)" : `Status changed (${previousStatus} → ${nextStatus})`),
      actorId: actor.userId,
      changedAt: nowIso(),
    },
  ];
  const activateLogin = previousStatus === "pending" && nextStatus === "active";
  const activation = activateLogin ? '\naccount: userAccount_updateMany(where: { memberId: { eq: $seller }, portal: { eq: "sales" }, status: { eq: "pending" }, staffId: { isNull: true } }, data: { status: "active" })' : "";
  await transact(actor, {
    variableDefinitions: "$id: UUID!, $status: String!, $history: Any!, $previousStatus: String!, $version: Int!" + (activateLogin ? ", $seller: UUID!" : ""),
    fields: "accreditation: accreditation_updateMany(where: { id: { eq: $id }, adminStatus: { eq: $previousStatus }, rowVersion: { eq: $version } }, data: { adminStatus: $status, history: $history, rowVersion_update: { inc: 1 } }) @check(expr: \"this == 1\", message: \"STALE_ACCREDITATION\")" + activation,
    variables: { id: recordId, status: nextStatus, history, previousStatus, version: record.rowVersion ?? 0, ...(activateLogin ? { seller: record.memberId } : {}) },
    audit: [audit(nextStatus === "cancelled" ? "ACCREDITATION_CANCELLED" : "ACCREDITATION_STATUS_CHANGED", recordId, { previousValue: previousStatus, newValue: nextStatus, ...(trimmedReason ? { reason: trimmedReason } : {}), ...(record.aaNumber ? { aaNumber: record.aaNumber } : {}) }, [record.memberId])],
    markers: { STALE_ACCREDITATION: conflict("stale_accreditation", "Accreditation changed since this view loaded; refresh and try again.") },
  });
  return { ...record, adminStatus: nextStatus, history };
}

function lifecycleReason(value: string): string {
  const text = value.trim();
  if (!text) throw invalid("A reason is required for this change.");
  if (text.length > 500) throw invalid("The reason must be 500 characters or fewer.");
  return text;
}

/**
 * A legacy suspension stored only its start in `suspensionEffectiveDate`, with no
 * `suspended` history entry. Before the field is cleared, add that entry so the
 * period survives the lift or end and a backdated sale stays blocked.
 */
function historyWithOpenSuspension(
  record: AccreditationRecord,
  open: AccreditationSuspensionPeriod,
): AccreditationRecord["history"] {
  const history = [...record.history];
  if (!history.some((entry) => entry.operation === "suspended")) {
    history.push({
      operation: "suspended",
      newValue: open.startDate,
      reason: open.reason,
      actorId: open.actorId,
      changedAt: open.changedAt,
    });
  }
  return history;
}

function actionDate(value: string, label: string): string {
  if (!parseManilaDateOnly(value)) throw invalid(`${label} must be a valid date.`);
  return value.trim();
}

async function loadLifecycleTarget(actor: Actor, recordId: string, expectedPrevious?: AccreditationAdminStatus): Promise<AccreditationRecord> {
  if (!canApproveAccreditation(actor)) throw new ApiError(403, "forbidden", "Accreditation changes require Administrator or Super Administrator authorization.");
  const [records, members] = await Promise.all([loadAccreditations(), loadMembers()]);
  const record = records.find((item) => item.id === recordId);
  if (!record) throw notFound("Accreditation");
  if (!visibleMemberIds(actor, members).has(record.memberId)) throw notFound("Accreditation");
  const memberRecords = records.filter((item) => item.memberId === record.memberId);
  if (hasAmbiguousAccreditation(memberRecords)) throw conflict("ambiguous_accreditation", "Accreditation records for this seller are ambiguous; resolve them before changing the status.");
  if (getCurrentAccreditationRecord(memberRecords)?.id !== record.id) throw conflict("not_current", "Only the seller's current accreditation can be changed.");
  if (expectedPrevious && record.adminStatus !== expectedPrevious) throw conflict("stale_accreditation", "Accreditation status changed since this view loaded; refresh and try again.");
  return record;
}

/** Record a rights suspension; new sales and sponsoring dated on or after the start date are blocked (doc 03 §9). */
export async function suspendAccreditation(actor: Actor, recordId: string, input: SuspendAccreditationInput): Promise<AccreditationRecord> {
  requireModuleAction(actor, "sales-network-members", "edit");
  const record = await loadLifecycleTarget(actor, recordId, input.expectedPrevious);
  const allowed = canRunAccreditationLifecycle(record.adminStatus, "suspend");
  if (!allowed.ok) throw invalid(allowed.message);
  const startDate = actionDate(input.startDate, "Suspension start date");
  const reason = lifecycleReason(input.reason);
  const periods = getSuspensionPeriods(record);
  if (periods.some((period) => period.endDate === null)) throw conflict("suspension_open", "This seller already has an open suspension.");
  // The new suspension is open, so any earlier period that ends after its start overlaps it. A suspension cancelled before it began never ran.
  if (periods.some((period) => (period.endDate ?? "9999-12-31") > startDate && (period.endDate ?? "9999-12-31") > period.startDate)) throw invalid("The suspension overlaps an earlier period.");
  const history: AccreditationRecord["history"] = [
    ...record.history,
    { operation: "suspended", newValue: startDate, reason, actorId: actor.userId, changedAt: nowIso() },
  ];
  await transact(actor, {
    variableDefinitions: "$id: UUID!, $startDate: Date!, $history: Any!, $previousStatus: String!, $version: Int!",
    fields: "accreditation: accreditation_updateMany(where: { id: { eq: $id }, adminStatus: { eq: $previousStatus }, rowVersion: { eq: $version } }, data: { adminStatus: \"suspended\", suspensionEffectiveDate: $startDate, history: $history, rowVersion_update: { inc: 1 } }) @check(expr: \"this == 1\", message: \"STALE_ACCREDITATION\")",
    variables: { id: record.id, startDate, history, previousStatus: record.adminStatus, version: record.rowVersion ?? 0 },
    audit: [audit("ACCREDITATION_SUSPENDED", record.id, { previousValue: record.adminStatus, newValue: "suspended", startDate, reason }, [record.memberId])],
    markers: { STALE_ACCREDITATION: conflict("stale_accreditation", "Accreditation changed since this view loaded; refresh and try again.") },
  });
  return { ...record, adminStatus: "suspended", suspensionEffectiveDate: startDate, history };
}

/** Lift the open suspension; the lift date is today or earlier, and selling resumes from it. */
export async function liftSuspension(actor: Actor, recordId: string, input: LiftSuspensionInput): Promise<AccreditationRecord> {
  requireModuleAction(actor, "sales-network-members", "edit");
  const record = await loadLifecycleTarget(actor, recordId, input.expectedPrevious);
  const allowed = canRunAccreditationLifecycle(record.adminStatus, "lift_suspension");
  if (!allowed.ok) throw invalid(allowed.message);
  const liftDate = actionDate(input.liftDate, "Lift date");
  if (liftDate > manilaToday()) throw invalid("The lift date cannot be in the future.");
  const reason = lifecycleReason(input.reason);
  const open = findOpenSuspension(getSuspensionPeriods(record));
  if (!open) throw conflict("no_open_suspension", "This seller has no open suspension to lift.");
  // A suspension that has not started yet (a mistyped date) is cancelled; both entries stay in the history.
  const cancelled = open.startDate > manilaToday();
  if (!cancelled && liftDate < open.startDate) throw invalid("The lift date cannot be before the suspension start.");
  const history: AccreditationRecord["history"] = [
    ...historyWithOpenSuspension(record, open),
    { operation: "suspension_lifted", newValue: liftDate, reason: cancelled ? `Cancelled before it started. ${reason}` : reason, actorId: actor.userId, changedAt: nowIso() },
  ];
  await transact(actor, {
    variableDefinitions: "$id: UUID!, $liftDate: Date!, $history: Any!, $startDate: Date!, $version: Int!",
    fields: "accreditation: accreditation_updateMany(where: { id: { eq: $id }, adminStatus: { eq: \"suspended\" }, suspensionEffectiveDate: { eq: $startDate }, rowVersion: { eq: $version } }, data: { adminStatus: \"active\", suspensionEffectiveDate: null, history: $history, rowVersion_update: { inc: 1 } }) @check(expr: \"this == 1\", message: \"STALE_ACCREDITATION\")",
    variables: { id: record.id, liftDate, history, startDate: open.startDate, version: record.rowVersion ?? 0 },
    audit: [audit("ACCREDITATION_SUSPENSION_LIFTED", record.id, { previousValue: record.adminStatus, newValue: "active", liftDate, reason }, [record.memberId])],
    markers: { STALE_ACCREDITATION: conflict("stale_accreditation", "Accreditation changed since this view loaded; refresh and try again.") },
  });
  return { ...record, adminStatus: "active", suspensionEffectiveDate: null, history };
}

/** Record a resignation or termination; sales after the end date are blocked and the login is off after it. */
export async function endAccreditation(actor: Actor, recordId: string, input: EndAccreditationInput): Promise<AccreditationRecord> {
  requireModuleAction(actor, "sales-network-members", "edit");
  const record = await loadLifecycleTarget(actor, recordId, input.expectedPrevious);
  const allowed = canRunAccreditationLifecycle(record.adminStatus, "end");
  if (!allowed.ok) throw invalid(allowed.message);
  const endDate = actionDate(input.endDate, "End date");
  const reason = lifecycleReason(input.reason);
  if (record.effectiveDate && endDate < record.effectiveDate) throw invalid("The end date cannot be before the accreditation start.");
  const open = findOpenSuspension(getSuspensionPeriods(record));
  if (open && endDate < open.startDate && open.startDate <= manilaToday()) throw invalid("The end date cannot be before the suspension start.");
  const history: AccreditationRecord["history"] = open ? historyWithOpenSuspension(record, open) : [...record.history];
  if (open) {
    history.push({ operation: "suspension_lifted", newValue: endDate, reason: `Accreditation ended (${input.kind}). ${reason}`, actorId: actor.userId, changedAt: nowIso() });
  }
  history.push({ operation: "revoked", newValue: endDate, reason: `${input.kind === "resigned" ? "Resigned" : "Terminated"}: ${reason}`, actorId: actor.userId, changedAt: nowIso() });

  // A leader seat starts a vacancy the day after the end date (doc 02 §5.1.1).
  const [members, vacancies] = await Promise.all([loadMembers(), loadSeatVacancies()]);
  const member = members.find((item) => item.id === record.memberId);
  const isLeader = Boolean(member && (member.designation === "SVD" || member.designation === "SSM" || member.designation === "SM"));
  const openVacancy = isLeader ? vacancies.find((vacancy) => vacancy.seatMemberId === record.memberId && vacancy.filledOn === null) : undefined;
  const newVacancy: SeatVacancy | null = isLeader && member && !openVacancy
    ? {
        id: newId(), seatMemberId: member.id, holderEndDate: endDate, startDate: vacancyStartDate(endDate),
        filledOn: null, filledMethod: null, filledByMemberId: null, recordedBy: actor.userId, recordedAt: nowIso(),
      }
    : null;
  const vacancyUpdate = openVacancy && openVacancy.holderEndDate !== endDate
    ? { id: openVacancy.id, holderEndDate: endDate, startDate: vacancyStartDate(endDate) }
    : null;
  const definitions = ["$id: UUID!", "$endDate: Date!", "$history: Any!", "$previousStatus: String!", "$version: Int!"];
  const fields = ["accreditation: accreditation_updateMany(where: { id: { eq: $id }, adminStatus: { eq: $previousStatus }, rowVersion: { eq: $version } }, data: { adminStatus: \"revoked\", endDate: $endDate, suspensionEffectiveDate: null, history: $history, rowVersion_update: { inc: 1 } }) @check(expr: \"this == 1\", message: \"STALE_ACCREDITATION\")"];
  const variables: Record<string, unknown> = { id: record.id, endDate, history, previousStatus: record.adminStatus, version: record.rowVersion ?? 0 };
  const audits: AuditSpec[] = [audit("ACCREDITATION_ENDED", record.id, { previousValue: record.adminStatus, newValue: "revoked", kind: input.kind, endDate, reason }, [record.memberId])];
  if (newVacancy && member) {
    definitions.push("$vacancy: SeatVacancy_Data!");
    fields.push("vacancy: seatVacancy_insert(data: $vacancy)");
    variables.vacancy = {
      id: newVacancy.id, seatMemberId: member.id, holderEndDate: newVacancy.holderEndDate, startDate: newVacancy.startDate, recordedById: actor.userId,
    };
    audits.push({ action: "SEAT_VACANCY_RECORDED", entityType: "member", entityId: member.id, details: { module: "sales-network", newValue: newVacancy.startDate, reason: "Accreditation ended", relatedRecordIds: [newVacancy.id] } });
  }
  if (vacancyUpdate) {
    definitions.push("$vacancyId: UUID!", "$vacancyEnd: Date!", "$vacancyStart: Date!");
    fields.push("vacancyUpdate: seatVacancy_update(id: $vacancyId, data: { holderEndDate: $vacancyEnd, startDate: $vacancyStart })");
    variables.vacancyId = vacancyUpdate.id;
    variables.vacancyEnd = vacancyUpdate.holderEndDate;
    variables.vacancyStart = vacancyUpdate.startDate;
    audits.push({ action: "SEAT_VACANCY_RECORDED", entityType: "member", entityId: record.memberId, details: { module: "sales-network", previousValue: openVacancy?.holderEndDate, newValue: vacancyUpdate.holderEndDate, reason: "Accreditation ended", relatedRecordIds: [vacancyUpdate.id] } });
  }
  await transact(actor, {
    variableDefinitions: definitions.join(", "), fields: fields.join("\n"), variables, audit: audits,
    markers: { STALE_ACCREDITATION: conflict("stale_accreditation", "Accreditation changed since this view loaded; refresh and try again.") },
  });
  return { ...record, adminStatus: "revoked", endDate, suspensionEffectiveDate: null, history };
}

export async function issuePendingAccreditation(actor: Actor, memberId: string): Promise<AccreditationRecord> {
  requireModuleAction(actor, "sales-network-members", "edit");
  if (!canApproveAccreditation(actor)) throw new ApiError(403, "forbidden", "Accreditation issuance requires Administrator or Super Administrator authorization.");
  const [members, records] = await Promise.all([loadMembers(), loadAccreditations()]);
  const member = members.find((item) => item.id === memberId);
  if (!member) throw notFound("Member");
  if (!visibleMemberIds(actor, members).has(memberId)) throw notFound("Member");
  if (records.some((record) => record.memberId === memberId)) throw conflict("accreditation_exists", "This seller already has accreditation records.");
  const approvedStart = manilaToday();
  const startParts = parseManilaDateOnly(approvedStart);
  if (!startParts) throw invalid("Approved Start must be a valid date.");
  if (startParts.month === 2 && startParts.day === 29) throw invalid("February 29 starts need owner policy confirmation before issuance.");
  const classification = member.designation === "OST" ? "OST" : "IST";
  const prefix = classification === "IST" ? "AAI" : "AAO";
  const yymm = toAaYearMonth(approvedStart)!;
  const expiryDate = formatManilaDateParts(addOneYear(startParts));
  const recordId = newId();
  const aaNumber = await withAaAllocation(prefix, yymm, async (number, sequence) => {
    await transact(actor, {
      variableDefinitions: "$accreditation: Accreditation_Data!, $number: AccreditationNumber_Data!, $reservation: IssuedNumberReservation_Data!, $memberId: UUID!, $aaNumber: String!",
      fields: [
        "accreditation: accreditation_insert(data: $accreditation)",
        "number: accreditationNumber_insert(data: $number)",
        "reservation: issuedNumberReservation_insert(data: $reservation)",
        "member: member_update(id: $memberId, data: { aaNumber: $aaNumber, rowVersion: 1 })",
      ].join("\n"),
      variables: {
        accreditation: { id: recordId, memberId, classification, adminStatus: "pending", originalAccreditationDate: approvedStart, effectiveDate: approvedStart, expiryDate, aaNumber: number, history: [{ operation: "created", actorId: actor.userId, changedAt: nowIso() }], rowVersion: 0 },
        number: { aaNumber: number, memberId, accreditationId: recordId, month: yymm, sequence, issuedOn: approvedStart },
        reservation: { numberType: "AA", number, month: yymm, sequence },
        memberId,
        aaNumber: number,
      },
      audit: [audit("ACCREDITATION_ISSUED", recordId, { newValue: "pending", aaNumber: number }, [memberId])],
    });
    return number;
  });
  return {
    id: recordId,
    memberId,
    classification,
    adminStatus: "pending",
    originalAccreditationDate: approvedStart,
    effectiveDate: approvedStart,
    expiryDate,
    aaNumber,
    history: [{ operation: "created", actorId: actor.userId, changedAt: nowIso() }],
  };
}

export async function correctAccreditationDate(

  actor: Actor,
  recordId: string,
  input: { correctedDate: string; expectedOriginalDate?: string; reason: string },
): Promise<AccreditationRecord> {
  if (!isAdmin(actor)) throw new ApiError(403, "forbidden", "Accreditation date correction requires Administrator or Super Administrator authorization.");
  requireModuleAction(actor, "sales-network-members", "edit");
  const reason = input.reason.trim();
  if (!reason) throw invalid("A reason is required for a data correction.");
  const [records, members] = await Promise.all([loadAccreditations(), loadMembers()]);
  const record = records.find((item) => item.id === recordId);
  if (!record) throw notFound("Accreditation");
  if (!visibleMemberIds(actor, members).has(record.memberId)) throw notFound("Accreditation");
  const memberRecords = records.filter((item) => item.memberId === record.memberId);
  if (hasAmbiguousAccreditation(memberRecords)) throw conflict("ambiguous_accreditation", "Accreditation records for this seller are ambiguous; resolve them before correcting the date.");
  if (getCurrentAccreditationRecord(memberRecords)?.id !== record.id) throw conflict("not_current", "Only the seller's current accreditation date can be corrected.");
  const previousDate = record.originalAccreditationDate;
  if (!previousDate) throw conflict("date_missing", "This accreditation has no original date to correct.");
  if (input.expectedOriginalDate && previousDate !== input.expectedOriginalDate) {
    throw conflict("stale_accreditation", "The accreditation date changed since this view loaded; refresh and try again.");
  }
  const correctedDate = input.correctedDate;
  const correctedParts = parseManilaDateOnly(correctedDate);
  if (!correctedParts) throw invalid("The corrected date must be a valid date.");
  if (correctedDate > manilaToday()) throw invalid("The corrected date cannot be in the future.");
  if (correctedParts.month === 2 && correctedParts.day === 29) throw invalid("February 29 corrections need owner policy confirmation before issuance.");

  // Renewal is detected from history because a conversion also changes the current number.
  const hasRenewal = (record.history ?? []).some((entry) => entry.operation === "renewed");
  const history = [
    ...(record.history ?? []),
    {
      operation: "date_corrected" as const,
      previousValue: previousDate,
      newValue: correctedDate,
      reason,
      actorId: actor.userId,
      changedAt: nowIso(),
    },
  ];
  const previousNumber = record.aaNumber;
  if (hasRenewal) {
    // After a renewal only the original date is corrected; the current number, effective date and expiry stay.
    await transact(actor, {
      variableDefinitions: "$id: UUID!, $history: Any!, $date: Date!, $version: Int!",
      fields: "accreditation: accreditation_updateMany(where: { id: { eq: $id }, rowVersion: { eq: $version } }, data: { originalAccreditationDate: $date, history: $history, rowVersion_update: { inc: 1 } }) @check(expr: \"this == 1\", message: \"STALE_ACCREDITATION\")",
      variables: { id: record.id, history, date: correctedDate, version: record.rowVersion ?? 0 },
      audit: [audit("ACCREDITATION_DATE_CORRECTED", record.id, { previousValue: previousDate, newValue: correctedDate, reason, ...(previousNumber ? { aaNumber: previousNumber } : {}) }, [record.memberId])],
      markers: { STALE_ACCREDITATION: conflict("stale_accreditation", "Accreditation changed since this view loaded; refresh and try again.") },
    });
    return { ...record, originalAccreditationDate: correctedDate, history };
  }

  const newExpiry = formatManilaDateParts(addOneYear(correctedParts));
  const correctedYymm = toAaYearMonth(correctedDate);
  if (!newExpiry || !correctedYymm) throw invalid("The corrected date must be a valid date.");
  const currentParts = previousNumber ? validateExistingAaIdentifier(previousNumber) : null;
  const monthChanged = Boolean(previousNumber) && (!currentParts?.ok || currentParts.parts.yymm !== correctedYymm);
  if (!monthChanged) {
    await transact(actor, {
      variableDefinitions: "$id: UUID!, $history: Any!, $date: Date!, $effective: Date!, $expiry: Date!, $version: Int!",
      fields: "accreditation: accreditation_updateMany(where: { id: { eq: $id }, rowVersion: { eq: $version } }, data: { originalAccreditationDate: $date, effectiveDate: $effective, expiryDate: $expiry, history: $history, rowVersion_update: { inc: 1 } }) @check(expr: \"this == 1\", message: \"STALE_ACCREDITATION\")",
      variables: { id: record.id, history, date: correctedDate, effective: correctedDate, expiry: newExpiry, version: record.rowVersion ?? 0 },
      audit: [audit("ACCREDITATION_DATE_CORRECTED", record.id, { previousValue: previousDate, newValue: correctedDate, reason, ...(previousNumber ? { aaNumber: previousNumber } : {}) }, [record.memberId])],
      markers: { STALE_ACCREDITATION: conflict("stale_accreditation", "Accreditation changed since this view loaded; refresh and try again.") },
    });
    return { ...record, originalAccreditationDate: correctedDate, effectiveDate: correctedDate, expiryDate: newExpiry, history };
  }

  const prefix: "AAI" | "AAO" = record.classification === "IST" ? "AAI" : "AAO";
  const newNumber = await withAaAllocation(prefix, correctedYymm, async (aaNumber, sequence) => {
    await transact(actor, {
      variableDefinitions: "$id: UUID!, $aaNumber: String!, $date: Date!, $effective: Date!, $expiry: Date!, $history: Any!, $oldNumber: String!, $replacedOn: Date!, $memberId: UUID!, $month: String!, $sequence: Int!, $reservation: IssuedNumberReservation_Data!, $version: Int!",
      fields: [
        "replaced: accreditationNumber_updateMany(where: { accreditationId: { eq: $id }, aaNumber: { eq: $oldNumber } }, data: { replacedOn: $replacedOn })",
        "accreditation: accreditation_updateMany(where: { id: { eq: $id }, rowVersion: { eq: $version } }, data: { aaNumber: $aaNumber, originalAccreditationDate: $date, effectiveDate: $effective, expiryDate: $expiry, history: $history, rowVersion_update: { inc: 1 } }) @check(expr: \"this == 1\", message: \"STALE_ACCREDITATION\")",
        "number: accreditationNumber_insert(data: { aaNumber: $aaNumber, memberId: $memberId, accreditationId: $id, month: $month, sequence: $sequence, issuedOn: $effective })",
        "reservation: issuedNumberReservation_insert(data: $reservation)",
        "member: member_update(id: $memberId, data: { aaNumber: $aaNumber })",
        `query @redact { accreditation(id: $id) @check(expr: "response.replaced == 1", message: "NUMBER_MISSING") { id } }`,
      ].join("\n"),
      variables: { id: record.id, aaNumber, date: correctedDate, effective: correctedDate, expiry: newExpiry, history, oldNumber: previousNumber ?? "", replacedOn: manilaToday(), memberId: record.memberId, month: correctedYymm, sequence, reservation: { numberType: "AA", number: aaNumber, month: correctedYymm, sequence }, version: record.rowVersion ?? 0 },
      audit: [audit("ACCREDITATION_DATE_CORRECTED", record.id, { previousValue: previousDate, newValue: correctedDate, reason, ...(previousNumber ? { aaNumber: previousNumber } : {}), relatedRecordIds: [record.memberId] }, [record.memberId])],
      markers: { NUMBER_MISSING: conflict("number_missing", "The current number record is missing; reconcile the accreditation numbers first."), STALE_ACCREDITATION: conflict("stale_accreditation", "Accreditation changed since this view loaded; refresh and try again.") },
    });
    return aaNumber;
  });
  return { ...record, aaNumber: newNumber, originalAccreditationDate: correctedDate, effectiveDate: correctedDate, expiryDate: newExpiry, history };
}

export async function renewAccreditation(actor: Actor, recordId: string, input: RenewAccreditationInput = {}): Promise<AccreditationRecord> {
  if (!isAdmin(actor)) throw new ApiError(403, "forbidden", "Accreditation renewal requires Administrator or Super Administrator authorization.");
  requireModuleAction(actor, "sales-network-members", "edit");
  const [records, members] = await Promise.all([loadAccreditations(), loadMembers()]);
  const record = records.find((item) => item.id === recordId);
  if (!record) throw notFound("Accreditation");
  if (!visibleMemberIds(actor, members).has(record.memberId)) throw notFound("Accreditation");
  const memberRecords = records.filter((item) => item.memberId === record.memberId);
  if (hasAmbiguousAccreditation(memberRecords)) throw conflict("ambiguous_accreditation", "Accreditation records for this seller are ambiguous; resolve them before renewing.");
  if (getCurrentAccreditationRecord(memberRecords)?.id !== record.id) throw conflict("not_current", "Only the seller's current accreditation can be renewed.");
  if (input.expectedAaNumber && record.aaNumber?.toUpperCase() !== input.expectedAaNumber.trim().toUpperCase()) {
    throw conflict("already_renewed", "This accreditation has already been renewed since this view loaded; refresh and check the new number.");
  }
  if (record.endDate) throw conflict("ended", "A person who resigned or was terminated is not renewed; they are accredited again under a new number.");
  if ((record.adminStatus !== "active" && record.adminStatus !== "suspended") || !record.aaNumber || !record.expiryDate) {
    throw conflict("not_renewable", "Only an approved accreditation can be renewed. A person who resigned or was terminated is accredited again under a new number.");
  }
  const today = manilaToday();
  const renewalDate = input.renewalDate ?? today;
  const renewalParts = parseManilaDateOnly(renewalDate);
  if (!renewalParts) throw invalid("The renewal date must be a valid date.");
  if (renewalDate > today) throw invalid("The renewal date cannot be in the future.");
  if (renewalParts.month === 2 && renewalParts.day === 29) throw invalid("February 29 renewals need owner policy confirmation before issuance.");
  if (classifyRenewalTiming(record.expiryDate, renewalDate) === "too_early") throw conflict("too_early", "A renewal is recorded in the expiry month or later. Hold early papers until the expiry month.");
  const newExpiry = calculateRenewedExpiry(record.expiryDate, renewalDate);
  const yymm = toAaYearMonth(renewalDate);
  if (!newExpiry || !yymm) throw invalid("The renewal date must be a valid date.");
  const prefix = record.classification === "IST" ? "AAI" : "AAO";
  const previousNumber = record.aaNumber;
  const history = [
    ...record.history,
    { operation: "renewed" as const, previousValue: previousNumber, newValue: "", reason: `Renewed on ${renewalDate}; valid until ${newExpiry}`, actorId: actor.userId, changedAt: nowIso() },
  ];
  const aaNumber = await withAaAllocation(prefix, yymm, async (number, sequence) => {
    history[history.length - 1].newValue = number;
    await transact(actor, {
      variableDefinitions: "$id: UUID!, $aaNumber: String!, $expiryDate: Date!, $effectiveDate: Date!, $history: Any!, $oldNumber: String!, $replacedOn: Date!, $memberId: UUID!, $month: String!, $sequence: Int!, $reservation: IssuedNumberReservation_Data!, $version: Int!",
      fields: [
        "replaced: accreditationNumber_updateMany(where: { accreditationId: { eq: $id }, aaNumber: { eq: $oldNumber } }, data: { replacedOn: $replacedOn })",
        "accreditation: accreditation_updateMany(where: { id: { eq: $id }, rowVersion: { eq: $version } }, data: { aaNumber: $aaNumber, effectiveDate: $effectiveDate, expiryDate: $expiryDate, history: $history, rowVersion_update: { inc: 1 } }) @check(expr: \"this == 1\", message: \"STALE_ACCREDITATION\")",
        "number: accreditationNumber_insert(data: { aaNumber: $aaNumber, memberId: $memberId, accreditationId: $id, month: $month, sequence: $sequence, issuedOn: $effectiveDate })",
        "reservation: issuedNumberReservation_insert(data: $reservation)",
        "member: member_update(id: $memberId, data: { aaNumber: $aaNumber })",
        `query @redact { accreditation(id: $id) @check(expr: "response.replaced == 1", message: "NUMBER_MISSING") { id } }`,
      ].join("\n"),
      variables: { id: record.id, aaNumber: number, expiryDate: newExpiry, effectiveDate: renewalDate, history, oldNumber: previousNumber, replacedOn: renewalDate, memberId: record.memberId, month: yymm, sequence, reservation: { numberType: "AA", number, month: yymm, sequence }, version: record.rowVersion ?? 0 },
      audit: [audit("ACCREDITATION_RENEWED", record.id, { previousValue: previousNumber, newValue: number, reason: `Renewed on ${renewalDate}`, aaNumber: number }, [record.memberId])],
      markers: { NUMBER_MISSING: conflict("number_missing", "The current number record is missing; reconcile the accreditation numbers first."), STALE_ACCREDITATION: conflict("stale_accreditation", "Accreditation changed since this view loaded; refresh and try again.") },
    });
    return number;
  });
  return { ...record, aaNumber, effectiveDate: renewalDate, expiryDate: newExpiry, history };
}
