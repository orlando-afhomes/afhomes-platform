import "server-only";
import { getAuth } from "firebase-admin/auth";
import { createFirebaseLogin } from "@/server/auth/firebase-login";
import { ApiError } from "@/server/api/errors";
import { customRoleIdOf, getGrantedModuleIds, getGrantedOperations, hasModuleAction, hasOperationPermission } from "@/modules/identity/permissions";
import { isSuperAdmin } from "@/server/auth/guards";
import { getDescendantIds, getUplineSummaries, getVisibleMemberIds } from "@/modules/identity/record-scope";
import type { Actor } from "@/server/auth/actor";
import type { AccreditationRecord } from "@/modules/accreditation/types";
import { getCurrentAccreditationRecord, canReaccreditSeller, hasAmbiguousAccreditation, resolveEffectiveAccreditationEligibility, resolveAaNumber } from "@/modules/accreditation/eligibility";
import { manilaToday, parseManilaDateOnly } from "@/modules/accreditation/dates";
import { calculateApprovedExpiry, programHasCardLevel, validateAccreditedSellerFields, validateCardLevelForProgram } from "@/modules/sales-network/accredited-seller";
import { allocateSharedAaNumber, toAaYearMonth } from "@/modules/accreditation/issuance";
import { validateExistingAaIdentifier } from "@/modules/accreditation/identifiers";
import type { OrgMember } from "@/modules/organization/types";
import { composeDisplayName } from "@/modules/organization/name";
import { slimMemberForList } from "@/modules/sales-network/list-view";
import type {
  AccreditedSellerResult,
  CreateAccreditedSellerInput,
  CreateSalesNetworkMemberInput,
  ReferralSponsorVerificationResult,
  TransferSalesNetworkMemberTarget,
  UpdateSalesNetworkMemberInput,
} from "@/modules/sales-network/types";
import type { FillSeatVacancyInput } from "@/data/contracts/member-repository";
import { findOpenVacancy, vacancyStartDate, type SeatVacancy } from "@/modules/sales-network/vacancy";
import { normalizeBusinessAddress, sameBusinessAddress } from "@/modules/sales-network/business-address";
import { getDirectChildren, isValidParentEdge, validateSalesParent } from "@/modules/sales-network/genealogy";
import { designationLabel } from "@/modules/sales-network/display";
import { salesRoleForDesignation } from "@/modules/sales-network/sales-role";
import { hasOfficeAccess } from "@/modules/sales-network/mixed-account";
import { AUDIT_ACTIONS, BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import { allowedValues } from "@/modules/settings/lists";
import { normalizeTin } from "@/shared/utils/input-sanitizers";
import { validateBusinessAddressParts } from "@/shared/forms/validation/address";
import { validateGovIdNumber } from "@/shared/forms/validation/identification";
import { getAdminApp } from "@/server/firebase-admin";
import { requireAnyModule, requireModuleAction, requireOperation } from "@/server/auth/authorize";
import {
  hasMemberReferralCode,
  memberIdLinkedToAccount,
  sellerMemberIdByProfileEmail,
  sellerMembersByProfileEmail,
  loadAccreditationNumberOwner,
  loadAccreditations,
  loadAccreditationsByMember,
  loadMember,
  loadMembers,
  loadSeatVacancies,
  memberColumns,
  type MemberRecord,
} from "@/server/repositories/sales-network";
import {
  deleteSellerAvatarMeta,
  readSellerAvatar,
  sellerAvatarFileOf,
  writeSellerAvatarObject,
} from "@/server/storage";
import { loadAccount } from "@/server/repositories/organization";
import { loadAssignment, workflowRoleChangeFields, remainingSuperAdmin, SUPER_ADMIN_MARKERS, superAdminLock } from "@/server/services/role-approval";
import { assertCanChangeSalesAccountRole, planLinkedAccountRemoval, saveWithSignInEmail } from "@/server/services/organization";
import { loadReferenceEntries } from "@/server/repositories/content";
import { dbRead, listAll, uniqueViolation } from "@/server/db";
import { timed } from "@/server/api/timing";
import { conflict, invalid, newId, notFound, nowIso, transact, type AuditSpec } from "@/server/services/common";
import { eligibleForReferralCode, newAvailableReferralCode, newReferralCode } from "@/server/services/referral-code";

const MODULE = "sales-network" as const;

export function canManageNetwork(actor: Actor): boolean {
  if (!getGrantedModuleIds(actor.identity).has(MODULE)) return false;
  return hasModuleAction(actor.identity, MODULE, "edit");
}

const isAdmin = (actor: Actor) => hasOperationPermission(actor.identity, "sales-network.oversight");

function requireManager(actor: Actor): void {
  if (!canManageNetwork(actor)) throw new ApiError(403, "forbidden", "Sales Network changes are not allowed for this account.");
}

function visibleIds(actor: Actor, members: OrgMember[]): Set<string> {
  return isAdmin(actor) ? new Set(members.map((member) => member.id)) : getVisibleMemberIds(actor.identity, { members });
}

function visibleMember(actor: Actor, members: MemberRecord[], id: string): MemberRecord {
  if (!visibleIds(actor, members).has(id)) throw notFound("Member");
  const member = members.find((item) => item.id === id);
  if (!member) throw notFound("Member");
  return member;
}

function assertParent(actor: Actor, designation: OrgMember["designation"], parent: OrgMember | null, members: OrgMember[], accreditations: AccreditationRecord[], childId?: string): void {
  const validation = validateSalesParent(designation, parent, members, childId, accreditations);
  if (!validation.ok) throw invalid(validation.message);
  if (parent && !visibleIds(actor, members).has(parent.id) && !isAdmin(actor)) throw new ApiError(403, "outside_scope", "The selected parent is outside the authorized scope.");
}

function isProfileInput(input: UpdateSalesNetworkMemberInput): boolean {
  return Object.entries(input).some(([key, value]) => key !== "displayName" && value !== undefined);
}

const audit = (action: string, entityType: "member", entityId: string, details: Record<string, unknown>, relatedRecordIds?: string[]) => ({
  action,
  entityType,
  entityId,
  details: { module: MODULE, ...details, ...(relatedRecordIds?.length ? { relatedRecordIds } : {}) },
});

// ---------------------------------------------------------------- reads
export async function listMembers(actor: Actor): Promise<OrgMember[]> {
  // Sales Network owns the directory; Customer Management needs the same seller choices for drafts and contracts.
  requireAnyModule(actor, ["sales-network", "customers"]);
  const members = await loadMembers();
  const visible = visibleIds(actor, members);
  // The list carries contact and photo only; the single-member read (getMember) carries the whole seller profile.
  return members.filter((member) => visible.has(member.id)).map(slimMemberForList);
}

export async function getMember(actor: Actor, id: string): Promise<OrgMember> {
  requireAnyModule(actor, ["sales-network", "customers"]);
  return visibleMember(actor, await loadMembers(), id);
}

export async function findMemberByAaNumber(actor: Actor, aaNumber: string): Promise<OrgMember | null> {
  const normalized = aaNumber.trim().toUpperCase();
  if (!normalized) return null;
  const [members, accreditations] = await Promise.all([loadMembers(), loadAccreditations()]);
  const visible = visibleIds(actor, members);
  const resolved = resolveAaNumber(accreditations.filter((record) => visible.has(record.memberId)), normalized);
  const memberId = resolved?.record.memberId;
  return members.find((member) => visible.has(member.id) && (member.aaNumber?.toUpperCase() === normalized || member.id === memberId)) ?? null;
}

export async function listEligibleParents(actor: Actor, childDesignation: OrgMember["designation"]): Promise<OrgMember[]> {
  if (!getGrantedModuleIds(actor.identity).has(MODULE)) return [];
  const [members, accreditations] = await Promise.all([loadMembers(), loadAccreditations()]);
  const visible = visibleIds(actor, members);
  return members
    .filter((member) => visible.has(member.id))
    .filter((parent) => validateSalesParent(childDesignation, parent, members, undefined, accreditations).ok);
}

export async function directDownline(actor: Actor, id: string): Promise<OrgMember[]> {
  const members = await loadMembers();
  const visible = visibleIds(actor, members);
  if (!visible.has(id)) return [];
  return getDirectChildren(id, members).filter((member) => visible.has(member.id));
}

export async function descendants(actor: Actor, id: string): Promise<OrgMember[]> {
  const members = await loadMembers();
  const visible = visibleIds(actor, members);
  if (!visible.has(id)) return [];
  const ids = getDescendantIds(id, members);
  return members.filter((member) => ids.has(member.id) && visible.has(member.id));
}

export async function memberParentHistory(actor: Actor, id: string) {
  const member = await getMember(actor, id);
  return member.parentHistory ?? [];
}

export async function uplineSummaries(actor: Actor) {
  if (actor.identity.status !== "active") return [];
  return getUplineSummaries(actor.identity, { members: await loadMembers() });
}

/** Public referral check shared by the OST registration form (doc 03 section 9.2). */
export async function resolveReferralSponsor(code: string): Promise<ReferralSponsorVerificationResult> {
  const normalized = code.trim();
  if (!normalized) return { ok: false, reason: "EMPTY_INPUT", publicMessage: "Referral code is invalid or currently unavailable." };
  const [members, accreditations] = await Promise.all([loadMembers(), loadAccreditations()]);
  const matches = members.filter((member) => member.referralCode === normalized);
  if (matches.length === 0) return { ok: false, reason: "NOT_FOUND", publicMessage: "Referral code is invalid or currently unavailable." };
  if (matches.length > 1) return { ok: false, reason: "AMBIGUOUS_CODE", publicMessage: "Referral code is invalid or currently unavailable." };
  const sponsor = matches[0];
  if (!["SVD", "SSM", "SM"].includes(sponsor.designation)) return { ok: false, reason: "INELIGIBLE_DESIGNATION", publicMessage: "Referral code is invalid or currently unavailable." };
  if (sponsor.status !== "active") return { ok: false, reason: "INACTIVE_SPONSOR", publicMessage: "Referral code is invalid or currently unavailable." };
  if (!resolveEffectiveAccreditationEligibility(sponsor, accreditations).eligible) {
    return { ok: false, reason: "INELIGIBLE_ACCREDITATION", publicMessage: "Referral code is invalid or currently unavailable." };
  }
  if (!validateSalesParent("OST", sponsor, members, undefined, accreditations).ok) {
    return { ok: false, reason: "INVALID_SPONSOR", publicMessage: "Referral code is invalid or currently unavailable." };
  }
  return { ok: true, sponsor: { memberId: sponsor.id, displayName: sponsor.displayName, designation: sponsor.designation, status: sponsor.status } };
}

// ---------------------------------------------------------------- member writes
export const newBranchId = () => `branch-${newId().slice(0, 8)}`;

async function hasActiveCustomRole(roleIds: readonly string[]): Promise<boolean> {
  const ids = [...new Set(roleIds.map(customRoleIdOf).filter((id): id is string => id !== null))];
  if (ids.length === 0) return false;
  const result = await dbRead<{ customRoles: Array<{ status: string }> }>(
    "query($ids: [UUID!]!) { customRoles(where: { id: { in: $ids } }) { status } }",
    { ids },
  );
  return result.customRoles.some((role) => role.status === "active");
}

export function createHistoryEntry(actor: Actor, parentId: string | null, branchId: string): NonNullable<OrgMember["parentHistory"]>[number] {
  return { previousParentId: null, newParentId: parentId, previousBranchId: branchId, newBranchId: branchId, operation: "create", actorId: actor.userId, changedAt: nowIso() };
}

export async function createMember(actor: Actor, input: CreateSalesNetworkMemberInput): Promise<OrgMember> {
  requireManager(actor);
  requireModuleAction(actor, "sales-network-members", "create");
  const [members, accreditations] = await Promise.all([loadMembers(), loadAccreditations()]);
  const displayName = input.displayName.trim();
  if (!displayName) throw invalid("Member name is required.");
  if (input.designation === "OST") throw invalid("Outsourced Seller creation uses the referral registration workflow.");
  if (input.designation === "SVD" && input.parentId !== null) throw invalid("A Sales Vice Director cannot have a parent.");
  const parent = input.parentId ? (members.find((member) => member.id === input.parentId) ?? null) : null;
  if (input.designation !== "SVD" && !parent) throw invalid("Parent member does not exist.");
  if (parent) assertParent(actor, input.designation, parent, members, accreditations);
  const branchId = input.designation === "SVD" ? input.branchId?.trim() || newBranchId() : parent!.branchId;
  const referralCode = eligibleForReferralCode(input.designation) ? newReferralCode(members.map((item) => item.referralCode)) : null;
  const member: OrgMember = {
    id: newId(),
    displayName,
    designation: input.designation,
    branchId,
    parentId: parent?.id ?? null,
    status: input.status ?? "active",
    departmentId: null,
    accountId: input.accountId ?? null,
    teamName: input.designation === "SVD" ? input.teamName?.trim() || null : null,
    referralCode,
    aaNumber: input.aaNumber ?? null,
    mockAccreditationEligible: input.mockAccreditationEligible ?? true,
    parentHistory: [createHistoryEntry(actor, parent?.id ?? null, branchId)],
  };
  const { columns, details } = memberColumns(member);
  const salesRole = member.accountId ? salesRoleForDesignation(input.designation) : null;
  if (member.accountId && salesRole) {
    await assertCanChangeSalesAccountRole(actor, member.accountId, [salesRole]);
    if (members.some((item) => item.accountId === member.accountId)) throw conflict("account_linked", "This account is already linked to a member.");
  }
  const definitionParts = ["$d: Member_Data!"];
  const fieldParts = ["member: member_insert(data: $d)"];
  const variables: Record<string, unknown> = { d: { id: member.id, ...columns, details } };
  const audits: AuditSpec[] = [audit("MEMBER_CREATED", "member", member.id, { newValue: member.designation }, member.accountId ? [member.accountId] : undefined)];
  if (referralCode) {
    audits.push({ action: BUSINESS_AUDIT_ACTIONS.REFERRAL_CODE_ISSUED, entityType: "member", entityId: member.id, details: { module: MODULE, newValue: "issued" } });
  }
  if (member.accountId && salesRole) {
    // Link and role change commit with the member in one transaction, so neither can exist without the other.
    const roleChange = await workflowRoleChangeFields(actor, "role", {
      userId: member.accountId,
      role: salesRole,
      action: "assign",
      baseAssignment: await loadAssignment(member.accountId, salesRole),
      workflow: { kind: "member-create", memberId: member.id, designation: member.designation },
    });
    definitionParts.push("$accountId: UUID!", "$memberId: UUID!");
    fieldParts.push('account: userAccount_updateMany(where: { id: { eq: $accountId }, memberId: { isNull: true }, status: { ne: "deleted" } }, data: { memberId: $memberId }) @check(expr: "this == 1", message: "STALE_ROW")');
    Object.assign(variables, { accountId: member.accountId, memberId: member.id });
    if (roleChange) {
      if (!roleChange.pending) fieldParts.unshift(superAdminLock);
      definitionParts.push(roleChange.variableDefinitions);
      fieldParts.push(roleChange.fields);
      Object.assign(variables, roleChange.variables);
      audits.push({
        action: roleChange.pending ? AUDIT_ACTIONS.ACCOUNT_ROLE_CHANGE_REQUESTED : AUDIT_ACTIONS.ACCOUNT_ROLE_ASSIGNED,
        entityType: "account",
        entityId: member.accountId,
        details: { module: "organization", newValue: salesRole, ...(roleChange.approvalId ? { approvalId: roleChange.approvalId } : {}) },
      });
    }
  }
  await transact(actor, {
    variableDefinitions: definitionParts.join(", "),
    fields: fieldParts.join("\n"),
    variables,
    audit: audits,
  });
  return member;
}

export async function updateMember(actor: Actor, id: string, input: UpdateSalesNetworkMemberInput): Promise<OrgMember> {
  requireManager(actor);
  requireModuleAction(actor, "sales-network-members", "edit");
  const members = await loadMembers();
  const member = visibleMember(actor, members, id);
  if (isProfileInput(input) && !member.sellerProfile) throw invalid("This member has no seller profile, so profile fields cannot be edited.");
  const profile = member.sellerProfile;
  let changed = false;
  let emailChanged = false;
  const account = member.accountId ? await loadAccount(member.accountId) : null;

  if (profile) {
    const setText = (key: "firstName" | "lastName" | "mobileNumber" | "dateOfBirth" | "governmentIdType" | "governmentIdNumber" | "cardApplicationDate" | "programCategory" | "gender" | "civilStatus", value: string | undefined) => {
      if (value === undefined) return;
      const trimmed = value.trim();
      if ((profile[key] as string) !== trimmed) {
        (profile as Record<string, unknown>)[key] = trimmed;
        changed = true;
      }
    };
    const setNullableText = (key: "middleName" | "suffix" | "telephone" | "facebook" | "tin" | "businessEmployer" | "jobPosition", value: string | null | undefined) => {
      if (value === undefined) return;
      const trimmed = value?.trim() ? value.trim() : null;
      if ((profile[key] as string | null) !== trimmed) {
        (profile as Record<string, unknown>)[key] = trimmed;
        changed = true;
      }
    };
    const setAddressText = (key: "street" | "province" | "city" | "barangay" | "postalCode", value: string | undefined) => {
      if (value === undefined) return;
      const trimmed = value.trim();
      if (profile.address[key] !== trimmed) {
        profile.address[key] = trimmed;
        changed = true;
      }
    };
    if ([input.firstName, input.middleName, input.noMiddleName, input.lastName, input.suffix].some((part) => part !== undefined)) {
      const pick = (value: string | null | undefined, current: string | null | undefined) => (value === undefined ? (current?.trim() ? current.trim() : null) : value?.trim() ? value.trim() : null);
      const firstName = (input.firstName ?? profile.firstName).trim();
      const middleName = input.noMiddleName ? null : pick(input.middleName, profile.middleName);
      const lastName = (input.lastName ?? profile.lastName).trim();
      const suffix = pick(input.suffix, profile.suffix);
      const displayName = [firstName, middleName, lastName, suffix].filter(Boolean).join(" ");
      if (!displayName) throw invalid("Member name is required.");
      if (displayName !== member.displayName) {
        member.displayName = displayName;
        changed = true;
      }
      setText("firstName", firstName);
      setNullableText("middleName", middleName);
      setText("lastName", lastName);
      setNullableText("suffix", suffix);
    }
    setText("mobileNumber", input.mobileNumber?.trim());
    setText("dateOfBirth", input.dateOfBirth);
    if (input.email !== undefined) {
      const email = input.email.trim();
      const normalizedEmail = email.toLowerCase();
      if (!normalizedEmail) throw invalid("Email is required.");
      // Checked only on a change: a re-accredited seller shares the email with their own earlier record.
      if (profile.email.toLowerCase() !== normalizedEmail) {
        if (members.some((item) => item.id !== id && item.sellerProfile?.email.toLowerCase() === normalizedEmail)) throw conflict("seller_email_exists", "Email already has seller.");
        const result = await dbRead<{ userAccounts: Array<{ id: string }> }>(`query($email: String!) { userAccounts(where: { email: { eq: $email } }) { id } }`, { email });
        if (result.userAccounts.some((item) => item.id !== member.accountId)) throw conflict("account_email_exists", "Email already has account.");
        profile.email = email;
        changed = true;
        emailChanged = true;
      }
    }
    setAddressText("street", input.street);
    setAddressText("province", input.province);
    setAddressText("city", input.city);
    setAddressText("barangay", input.barangay);
    setAddressText("postalCode", input.postalCode?.trim());
    setNullableText("telephone", input.telephone);
    setNullableText("facebook", input.facebook);
    const tin = normalizeTin(input.tin);
    if (tin !== undefined) setNullableText("tin", tin);
    setNullableText("businessEmployer", input.businessEmployer);
    if (input.businessAddress !== undefined) {
      const nextBusinessAddress = normalizeBusinessAddress(input.businessAddress);
      const addressError = validateBusinessAddressParts(nextBusinessAddress);
      if (addressError) throw invalid(addressError, { businessAddress: addressError });
      const currentBusinessAddress = normalizeBusinessAddress(profile.businessAddress);
      if (!sameBusinessAddress(currentBusinessAddress, nextBusinessAddress)) {
        profile.businessAddress = nextBusinessAddress;
        changed = true;
      }
    }
    setNullableText("jobPosition", input.jobPosition);
    setText("gender", input.gender);
    setText("civilStatus", input.civilStatus);
    // A stored legacy ID stays saveable while it is unchanged; the current format applies when the ID is edited.
    const previousGovernmentIdType = profile.governmentIdType || null;
    const previousGovernmentIdNumber = profile.governmentIdNumber || null;
    setText("governmentIdType", input.governmentIdType);
    setText("governmentIdNumber", input.governmentIdNumber?.trim());
    setText("cardApplicationDate", input.cardApplicationDate);
    setText("programCategory", input.programCategory);
    // A Non-VIP Client holds no card, so its level is always empty; any other category needs a valid level.
    const nextCardLevel = programHasCardLevel(profile.programCategory) ? (input.vipCardLevel ?? profile.vipCardLevel) : "";
    if (input.vipCardLevel !== undefined || !programHasCardLevel(profile.programCategory)) {
      const levelError = validateCardLevelForProgram(profile.programCategory, nextCardLevel);
      if (levelError) throw invalid(levelError, { vipCardLevel: levelError });
    }
    if (profile.vipCardLevel !== nextCardLevel) {
      profile.vipCardLevel = nextCardLevel;
      changed = true;
    }
    const governmentIdChanged = (profile.governmentIdType || null) !== previousGovernmentIdType || (profile.governmentIdNumber || null) !== previousGovernmentIdNumber;
    if (governmentIdChanged && profile.governmentIdNumber) {
      const error = validateGovIdNumber(profile.governmentIdNumber, profile.governmentIdType ?? undefined);
      if (error) throw invalid(error, { governmentIdNumber: error });
    }
  }
  if (input.displayName !== undefined) {
    const name = input.displayName.trim();
    if (!name) throw invalid("Member name is required.");
    if (name !== member.displayName) {
      member.displayName = name;
      changed = true;
    }
  }
  if (!changed) return member;
  const { columns, details } = memberColumns(member);
  const syncAccount = Boolean(account && (account.displayName !== member.displayName || emailChanged));
  const save = () => transact(actor, {
    variableDefinitions: ["$id: UUID!", "$d: Member_Data!", ...(syncAccount ? ["$accountId: UUID!", "$account: UserAccount_Data!"] : [])].join(", "),
    fields: ["member: member_update(id: $id, data: $d)", ...(syncAccount ? ["account: userAccount_update(id: $accountId, data: $account)"] : [])].join("\n"),
    variables: {
      id,
      d: { ...columns, details, rowVersion: member.rowVersion + 1 },
      ...(syncAccount
        ? { accountId: account!.id, account: { displayName: member.displayName, ...(emailChanged && profile ? { email: profile.email } : {}) } }
        : {}),
    },
    audit: [
      audit("MEMBER_UPDATED", "member", id, { newValue: member.displayName }),
      ...(account && profile && emailChanged
        ? [{ action: AUDIT_ACTIONS.ACCOUNT_UPDATED, entityType: "account", entityId: account.id, details: { module: "organization", previousValue: `email:${account.email}`, newValue: `email:${profile.email}` } }]
        : []),
    ],
  });
  await (account && profile && emailChanged ? saveWithSignInEmail(actor, account, profile.email, save) : save());
  return member;
}

/** The Clerk who enters sellers also sets the photo, but only until the accreditation is approved (doc 03 section 9.1). */
async function canPhotoPendingSeller(actor: Actor, id: string): Promise<boolean> {
  if (!getGrantedOperations(actor.identity).has("sales-network.create") || !hasModuleAction(actor.identity, "sales-network-members", "create")) return false;
  return getCurrentAccreditationRecord(await loadAccreditationsByMember(id, { includeNumberHistory: false }))?.adminStatus === "pending";
}

/** Uploads one seller profile photo to private storage and points the seller profile at it. */
export async function uploadSellerProfilePhoto(actor: Actor, id: string, bytes: Buffer, originalName: string | null): Promise<{ avatarUrl: string }> {
  if (canManageNetwork(actor) || !(await canPhotoPendingSeller(actor, id))) {
    requireManager(actor);
    requireModuleAction(actor, "sales-network-members", "edit");
  }
  const visible = visibleMember(actor, await loadMembers(), id);
  if (!visible.sellerProfile) throw invalid("This member has no seller profile.");
  const { meta, photoUrl } = await writeSellerAvatarObject(actor.userId, id, bytes, originalName);
  try {
    const latest = (await loadMember(id)) ?? visible;
    if (!latest.sellerProfile) throw invalid("This member has no seller profile.");
    const previous = sellerAvatarFileOf(latest.sellerProfile as unknown as Record<string, unknown>);
    latest.sellerProfile = {
      ...latest.sellerProfile,
      profilePhotoUrl: photoUrl,
      profilePhotoName: meta.fileName,
      profilePhotoFile: meta,
    };
    const { columns, details } = memberColumns(latest);
    await transact(actor, {
      variableDefinitions: "$id: UUID!, $d: Member_Data!",
      fields: "member: member_update(id: $id, data: $d)",
      variables: { id, d: { ...columns, details, rowVersion: latest.rowVersion + 1 } },
      audit: [audit("MEMBER_UPDATED", "member", id, { newValue: "profile photo" })],
    });
    if (previous && previous.storagePath !== meta.storagePath) await deleteSellerAvatarMeta(previous).catch(() => undefined);
  } catch (error) {
    await deleteSellerAvatarMeta(meta).catch(() => undefined);
    throw error;
  }
  return { avatarUrl: photoUrl };
}

/** Removes the seller profile photo reference, then best-effort deletes the stored object. */
export async function deleteSellerProfilePhoto(actor: Actor, id: string): Promise<void> {
  requireManager(actor);
  requireModuleAction(actor, "sales-network-members", "edit");
  const visible = visibleMember(actor, await loadMembers(), id);
  if (!visible.sellerProfile) throw invalid("This member has no seller profile.");
  const latest = (await loadMember(id)) ?? visible;
  if (!latest.sellerProfile) throw invalid("This member has no seller profile.");
  const previous = sellerAvatarFileOf(latest.sellerProfile as unknown as Record<string, unknown>);
  if (!latest.sellerProfile.profilePhotoUrl && !previous) return;
  latest.sellerProfile = {
    ...latest.sellerProfile,
    profilePhotoUrl: null,
    profilePhotoName: null,
    profilePhotoFile: null,
  };
  const { columns, details } = memberColumns(latest);
  await transact(actor, {
    variableDefinitions: "$id: UUID!, $d: Member_Data!",
    fields: "member: member_update(id: $id, data: $d)",
    variables: { id, d: { ...columns, details, rowVersion: latest.rowVersion + 1 } },
    audit: [audit("MEMBER_UPDATED", "member", id, { newValue: "profile photo removed" })],
  });
  if (previous) await deleteSellerAvatarMeta(previous).catch(() => undefined);
}

/** Streams one private seller photo after the actor passes the member visibility check. */
export async function downloadSellerProfilePhoto(actor: Actor, id: string, fileId: string) {
  const member = visibleMember(actor, await loadMembers(), id);
  return readSellerAvatar(member.sellerProfile as unknown as Record<string, unknown> | undefined, fileId);
}

export async function transferMember(actor: Actor, id: string, newParentId: string | null, options?: TransferSalesNetworkMemberTarget): Promise<OrgMember> {
  requireManager(actor);
  requireModuleAction(actor, "sales-network-members", "edit");
  const [members, accreditations] = await Promise.all([loadMembers(), loadAccreditations()]);
  const member = visibleMember(actor, members, id);
  const newDesignation = options?.designation ?? member.designation;
  // Authorize the linked account change before any business-rule refusal, so a
  // manager without Accounts authority gets 403 rather than learning the state.
  const roleChange = newDesignation !== member.designation && member.accountId
    ? { accountId: member.accountId, oldRole: salesRoleForDesignation(member.designation), newRole: salesRoleForDesignation(newDesignation) }
    : null;
  if (roleChange) await assertCanChangeSalesAccountRole(actor, roleChange.accountId, [roleChange.oldRole, roleChange.newRole]);
  const memberAccreditations = accreditations.filter((item) => item.memberId === id);
  if (hasAmbiguousAccreditation(memberAccreditations)) {
    throw conflict("accreditation_ambiguous", "The current accreditation is ambiguous. Resolve it before changing the seller's class.");
  }
  const currentAccreditation = getCurrentAccreditationRecord(memberAccreditations);
  const targetClassification = newDesignation === "OST" ? "OST" : "IST";
  const conversion = currentAccreditation && currentAccreditation.classification !== targetClassification ? currentAccreditation : null;
  if (conversion && (conversion.adminStatus === "cancelled" || conversion.adminStatus === "revoked" || conversion.endDate)) {
    throw conflict("accreditation_closed", "A cancelled or ended seller cannot be converted; accredit them again under a new number.");
  }
  const conversionParts = conversion ? validateExistingAaIdentifier(conversion.aaNumber) : null;
  if (conversion && !conversionParts?.ok) {
    throw conflict("accreditation_number_invalid", "The current accreditation number cannot be converted. Review the accreditation record first.");
  }
  if (member.designation === "SVD" && newDesignation === "SVD") throw invalid("A Sales Vice Director at the top of a team cannot be transferred.");
  if (newDesignation === "SVD" && newParentId !== null) throw invalid("A Sales Vice Director cannot have a parent.");
  if (member.parentId === newParentId && newDesignation === member.designation) throw invalid("Member already belongs to the selected parent.");
  const newParent = newParentId ? (members.find((item) => item.id === newParentId) ?? null) : null;
  if (newDesignation !== "SVD" && !newParent) throw invalid("Receiving parent does not exist.");
  assertParent(actor, newDesignation, newParent, members, accreditations, member.id);
  if (newDesignation !== member.designation) {
    for (const child of getDirectChildren(member.id, members)) {
      if (!isValidParentEdge(child.designation, newDesignation)) throw invalid(`Transfer blocked: ${child.displayName} (${designationLabel(child.designation)}) would lose an eligible sponsor.`);
    }
  }
  if (newDesignation === "SVD" && !(options?.teamName ?? "").trim()) throw invalid("Team name is required for a Sales Vice Director.");
  const targetBranchId = newDesignation === "SVD" ? newBranchId() : newParent!.branchId;
  const movedIds = new Set([member.id, ...getDescendantIds(member.id, members)]);
  const moved = members.filter((item) => movedIds.has(item.id)).map((item): MemberRecord => {
    const isRoot = item.id === member.id;
    const entry = {
      previousParentId: item.parentId,
      newParentId: isRoot ? (newParent?.id ?? null) : item.parentId,
      previousBranchId: item.branchId,
      newBranchId: targetBranchId,
      operation: "transfer" as const,
      actorId: actor.userId,
      changedAt: nowIso(),
    };
    return {
      ...item,
      designation: isRoot ? newDesignation : item.designation,
      parentId: isRoot ? (newParent?.id ?? null) : item.parentId,
      branchId: targetBranchId,
      teamName: isRoot && newDesignation === "SVD" ? (options?.teamName ?? "").trim() : isRoot ? null : item.teamName,
      parentHistory: [...(item.parentHistory ?? []), entry],
    };
  });
  let convertedAa: { aaNumber: string; sequence: number; reusesReservation: boolean; restore: boolean; reservedAhead: boolean } | null = null;
  if (conversion && conversionParts?.ok) {
    const targetPrefix: "AAI" | "AAO" = targetClassification === "IST" ? "AAI" : "AAO";
    const { yymm, sequence } = conversionParts.parts;
    const preferred = `${targetPrefix}${yymm}${sequence}`;
    const [reserved, preferredOwner] = await Promise.all([loadReservedNumbers(yymm), loadAccreditationNumberOwner(preferred)]);
    if (preferredOwner?.memberId === member.id) {
      // A round trip restores the seller's own earlier number (doc 03 §7.5).
      convertedAa = { aaNumber: preferred, sequence: Number(sequence), reusesReservation: true, restore: true, reservedAhead: false };
    } else if (preferredOwner || reserved.has(preferred)) {
      // Another member owns it: allocate a new unique number and reserve it before the main save.
      const allocated = await reserveNewAaNumber(actor, targetPrefix, yymm);
      convertedAa = { ...allocated, reusesReservation: false, restore: false, reservedAhead: true };
    } else {
      convertedAa = { aaNumber: preferred, sequence: Number(sequence), reusesReservation: true, restore: false, reservedAhead: false };
    }
    moved[0].aaNumber = convertedAa.aaNumber;
  }
  const referralCode = eligibleForReferralCode(newDesignation) && !member.referralCode
    ? newReferralCode(members.map((item) => item.referralCode))
    : null;
  if (referralCode) moved[0].referralCode = referralCode;

  const definitions: string[] = ["$rootId: UUID!", "$rootVersion: Int!", "$root: Member_Data!"];
  const fields: string[] = ["rootUpdate: member_updateMany(where: { id: { eq: $rootId }, rowVersion: { eq: $rootVersion } }, data: $root)"];
  const variables: Record<string, unknown> = {
    rootId: member.id,
    rootVersion: member.rowVersion,
    root: { ...memberColumns(moved[0]).columns, details: memberColumns(moved[0]).details, rowVersion: member.rowVersion + 1 },
  };
  moved.slice(1).forEach((item, index) => {
    const { columns, details } = memberColumns(item);
    definitions.push(`$id${index}: UUID!`, `$m${index}: Member_Data!`);
    fields.push(`m${index}: member_update(id: $id${index}, data: $m${index})`);
    variables[`id${index}`] = item.id;
    variables[`m${index}`] = { ...columns, details, rowVersion: item.rowVersion + 1 };
  });
  if (roleChange) {
    const workflow = { kind: "member-transfer" as const, memberId: member.id, designation: newDesignation, previousRole: roleChange.oldRole };
    for (const [alias, role, action] of [["oldRole", roleChange.oldRole, "remove"], ["newRole", roleChange.newRole, "assign"]] as const) {
      const change = await workflowRoleChangeFields(actor, alias, { userId: roleChange.accountId, role, action, baseAssignment: await loadAssignment(roleChange.accountId, role), workflow });
      if (!change) continue;
      if (!change.pending && fields[0] !== superAdminLock) fields.unshift(superAdminLock);
      definitions.push(change.variableDefinitions);
      fields.push(change.fields);
      Object.assign(variables, change.variables);
    }
  }
  if (conversion && convertedAa && conversionParts?.ok) {
    const today = manilaToday();
    const { yymm } = conversionParts.parts;
    definitions.push(
      "$accId: UUID!", "$acc: Accreditation_Data!", "$accVersion: Int!",
      "$oldAa: String!", "$replacedOn: Date!", "$convertedNumberValue: String!",
    );
    if (!convertedAa.restore) definitions.push("$convertedNumber: AccreditationNumber_Data!");
    fields.push(
      "accreditation: accreditation_updateMany(where: { id: { eq: $accId }, rowVersion: { eq: $accVersion } }, data: $acc) @check(expr: \"this == 1\", message: \"STALE_ACCREDITATION\")",
      convertedAa.restore
        ? "restoredNumber: accreditationNumber_updateMany(where: { aaNumber: { eq: $convertedNumberValue } }, data: { replacedOn: null })"
        : "convertedNumber: accreditationNumber_insert(data: $convertedNumber)",
      "oldNumber: accreditationNumber_updateMany(where: { aaNumber: { eq: $oldAa } }, data: { replacedOn: $replacedOn })",
    );
    // The AA sequence is shared across AAI and AAO, so a prefix swap keeps the same
    // reservation row (unique by month and sequence) and moves it to the new number.
    if (convertedAa.reusesReservation) {
      fields.push("conversionReservation: issuedNumberReservation_updateMany(where: { number: { eq: $oldAa } }, data: { number: $convertedNumberValue })");
    } else if (!convertedAa.reservedAhead) {
      definitions.push("$conversionReservation: IssuedNumberReservation_Data!");
      fields.push("conversionReservation: issuedNumberReservation_insert(data: $conversionReservation)");
      variables.conversionReservation = { numberType: "AA", number: convertedAa.aaNumber, month: yymm, sequence: convertedAa.sequence };
    }
    variables.convertedNumberValue = convertedAa.aaNumber;
    variables.accId = conversion.id;
    variables.accVersion = conversion.rowVersion ?? 0;
    variables.acc = {
      classification: targetClassification,
      aaNumber: convertedAa.aaNumber,
      rowVersion: (conversion.rowVersion ?? 0) + 1,
      history: [
        ...(conversion.history ?? []),
        {
          operation: "identifier_changed",
          previousValue: conversion.aaNumber,
          newValue: convertedAa.aaNumber,
          reason: convertedAa.restore ? `Restored previous number after converting to ${targetClassification}` : `Converted to ${targetClassification}`,
          actorId: actor.userId,
          changedAt: nowIso(),
        },
      ],
    };
    if (!convertedAa.restore) {
      variables.convertedNumber = { aaNumber: convertedAa.aaNumber, memberId: id, accreditationId: conversion.id, month: yymm, sequence: convertedAa.sequence, issuedOn: today };
    }
    variables.oldAa = conversion.aaNumber;
    variables.replacedOn = today;
  }
  fields.push(`query @redact { member(id: $rootId) @check(expr: "response.rootUpdate == 1", message: "STALE_MEMBER") { id } }`);
  const audits: AuditSpec[] = [audit("MEMBER_TRANSFERRED", "member", member.id, { previousValue: member.parentId, newValue: newParent?.id ?? null }, newParent ? [newParent.id] : undefined)];
  if (referralCode) {
    audits.push({ action: BUSINESS_AUDIT_ACTIONS.REFERRAL_CODE_ISSUED, entityType: "member", entityId: member.id, details: { module: MODULE, newValue: "issued" } });
  }
  if (conversion && convertedAa) {
    audits.push({
      action: "ACCREDITATION_IDENTIFIER_CHANGED",
      entityType: "accreditation",
      entityId: conversion.id,
      details: { module: "accreditation", previousValue: conversion.aaNumber, newValue: convertedAa.aaNumber, reason: `Converted to ${targetClassification}` },
    });
  }
  if (roleChange) {
    const pending = !isSuperAdmin(actor);
    audits.push(
      { action: pending ? AUDIT_ACTIONS.ACCOUNT_ROLE_CHANGE_REQUESTED : AUDIT_ACTIONS.ACCOUNT_ROLE_REVOKED, entityType: "account", entityId: roleChange.accountId, details: { module: "organization", previousValue: roleChange.oldRole } },
      { action: pending ? AUDIT_ACTIONS.ACCOUNT_ROLE_CHANGE_REQUESTED : AUDIT_ACTIONS.ACCOUNT_ROLE_ASSIGNED, entityType: "account", entityId: roleChange.accountId, details: { module: "organization", newValue: roleChange.newRole } },
    );
  }
  await transact(actor, {
    variableDefinitions: definitions.join(", "),
    fields: fields.join("\n"),
    variables,
    audit: audits,
    markers: {
      STALE_MEMBER: conflict("member_changed", "The network changed while you were working. Reload and try again."),
      STALE_ACCREDITATION: conflict("stale_accreditation", "Accreditation changed while you were working. Reload and try again."),
    },
  });
  return moved[0];
}

const MEMBER_ACCOUNT_CAUSE = "sales-network-member-status";

type AccountStatusEventRow = { reason: string | null; newStatus: string };

async function latestAccountStatusEvent(accountId: string): Promise<AccountStatusEventRow | null> {
  const result = await dbRead<{ userAccount: { accountStatusEvents_on_account: AccountStatusEventRow[] } | null }>(
    `query($id: UUID!) {
      userAccount(id: $id) {
        accountStatusEvents_on_account(orderBy: [{ occurredAt: DESC }], limit: 1) { reason newStatus }
      }
    }`,
    { id: accountId },
  );
  return result.userAccount?.accountStatusEvents_on_account[0] ?? null;
}

export async function changeMemberStatus(actor: Actor, id: string, status: OrgMember["status"]): Promise<OrgMember> {
  requireManager(actor);
  requireOperation(actor, "sales-network.status");
  // Delete is the safe deactivate action; reactivation is the normal Edit action.
  requireModuleAction(actor, "sales-network-members", status === "active" ? "edit" : "delete");
  const members = await loadMembers();
  const member = visibleMember(actor, members, id);
  const admin = isAdmin(actor);
  if (status !== "active" && actor.identity.memberId === member.id && !admin) {
    throw new ApiError(403, "forbidden", "You cannot deactivate your own seller record. Ask an Administrator to do it.");
  }
  if (status === "active" && (member.status === "inactive" || member.status === "suspended") && !admin) {
    throw new ApiError(403, "forbidden", "Reactivation requires administrator authorization.");
  }

  // A team leader changes only the member record. An Administrator also turns
  // the seller login off when the account has no other active office role; a
  // mixed account keeps its office access (owner decision, 2026-12-08).
  let accountUpdate: {
    accountId: string;
    status: "active" | "deactivated";
    event: { accountId: string; actorId: string; previousStatus: string; newStatus: string; reason: string };
  } | null = null;
  if (admin && member.accountId && (status === "inactive" || status === "active")) {
    const account = await assertCanChangeSalesAccountRole(actor, member.accountId, []);
    if (status === "inactive") {
      const hasOfficeRole = hasOfficeAccess({
        roleIds: account.roleIds,
        activeCustomRole: await hasActiveCustomRole(account.roleIds),
      });
      if (account.status === "active" && !hasOfficeRole) {
        accountUpdate = {
          accountId: account.id,
          status: "deactivated",
          event: { accountId: account.id, actorId: actor.userId, previousStatus: account.status, newStatus: "deactivated", reason: `${MEMBER_ACCOUNT_CAUSE}:${member.id}` },
        };
      }
    } else if (account.status === "deactivated") {
      const latest = await latestAccountStatusEvent(account.id);
      if (latest?.newStatus === "deactivated" && latest.reason === `${MEMBER_ACCOUNT_CAUSE}:${member.id}`) {
        accountUpdate = {
          accountId: account.id,
          status: "active",
          event: { accountId: account.id, actorId: actor.userId, previousStatus: account.status, newStatus: "active", reason: `Reactivated with Sales Network member:${member.id}` },
        };
      }
    }
  }

  const definitions = [
    "$id: UUID!", "$status: String!", "$version: Int!", "$nextVersion: Int!",
    ...(accountUpdate ? ["$accountId: UUID!", "$accountStatus: String!", "$previousAccountStatus: String!", "$accountEvent: AccountStatusEvent_Data!"] : []),
  ].join(", ");
  const fields = [
    ...(accountUpdate ? [superAdminLock] : []),
    "memberUpdate: member_updateMany(where: { id: { eq: $id }, rowVersion: { eq: $version } }, data: { status: $status, rowVersion: $nextVersion })",
    ...(accountUpdate
      ? ['account: userAccount_updateMany(where: { id: { eq: $accountId }, status: { eq: $previousAccountStatus }, roleAssignments_on_user: { exist: { role: { eq: "super_admin" }, status: { eq: "active" } }, count: { eq: 0 } } }, data: { status: $accountStatus }) @check(expr: "this == 1", message: "STALE_ROW")', "accountEvent: accountStatusEvent_insert(data: $accountEvent)"]
      : []),
    `query @redact { member(id: $id) @check(expr: "response.memberUpdate == 1", message: "STALE_MEMBER") { id } ${accountUpdate?.status === "deactivated" ? remainingSuperAdmin : ""} }`,
  ].join("\n");
  const audits: AuditSpec[] = [
    audit("MEMBER_STATUS_CHANGED", "member", id, { previousValue: member.status, newValue: status, ...(accountUpdate ? { accountId: accountUpdate.accountId } : {}) }),
    ...(accountUpdate
      ? [{
          action: AUDIT_ACTIONS.ACCOUNT_STATUS_CHANGED,
          entityType: "account",
          entityId: accountUpdate.accountId,
          details: { module: "organization", previousValue: accountUpdate.event.previousStatus, newValue: accountUpdate.status, reason: accountUpdate.event.reason },
        }]
      : []),
  ];
  await transact(actor, {
    variableDefinitions: definitions,
    fields,
    variables: {
      id,
      status,
      version: member.rowVersion,
      nextVersion: member.rowVersion + 1,
      ...(accountUpdate ? { accountId: accountUpdate.accountId, accountStatus: accountUpdate.status, previousAccountStatus: accountUpdate.event.previousStatus, accountEvent: accountUpdate.event } : {}),
    },
    audit: audits,
    markers: { ...SUPER_ADMIN_MARKERS, STALE_MEMBER: conflict("member_changed", "The network changed while you were working. Reload and try again.") },
  });
  return { ...member, status };
}

/**
 * Why this seller cannot be removed, or null when they can. Archive and retention are internal company
 * rules outside the system (owner ruling 2026-12-06); these guards only keep the network itself valid.
 */
export function memberDeleteBlock(actor: Actor, member: MemberRecord, members: MemberRecord[]): string | null {
  if (!isAdmin(actor)) return "Only an Administrator or Super Administrator can delete a seller.";
  if (actor.identity.memberId === member.id) return "You cannot delete your own seller record.";
  if (getDirectChildren(member.id, members).length > 0) return "Move this seller's team first (Transfer), then delete.";
  return null;
}

/**
 * Removes a seller from the system: hidden from the network and pickers, open accreditation cancelled,
 * sign-in account removed. Sales, contracts, commissions and points keep the seller's name.
 */
export async function deleteMember(actor: Actor, id: string): Promise<void> {
  const members = await loadMembers();
  const member = visibleMember(actor, members, id);
  const block = memberDeleteBlock(actor, member, members);
  if (block) throw new ApiError(409, "deletion_blocked", block);
  const account = member.accountId ? await planLinkedAccountRemoval(actor, member.accountId) : null;
  await transact(actor, {
    variableDefinitions: ["$id: UUID!", "$version: Int!", "$today: Date!", ...(account?.definitions ?? [])].join(", "),
    fields: [
      'member: member_update(id: $id, data: { status: "deleted", rowVersion: $version })',
      'accreditations: accreditation_updateMany(where: { member: { id: { eq: $id } }, adminStatus: { in: ["pending", "active", "suspended"] } }, data: { adminStatus: "cancelled", endDate: $today, rowVersion_update: { inc: 1 } })',
      ...(account?.fields ?? []),
    ].join("\n"),
    variables: { id, version: member.rowVersion + 1, today: manilaToday(), ...(account?.variables ?? {}) },
    markers: SUPER_ADMIN_MARKERS,
    audit: [audit("MEMBER_DELETED", "member", id, { previousValue: member.status, newValue: "deleted" }, member.accountId ? [member.accountId] : undefined), ...(account ? [account.audit] : [])],
  });
  await account?.finish();
}

// ---------------------------------------------------------------- seat vacancies
export async function listSeatVacancies(actor: Actor): Promise<SeatVacancy[]> {
  requireModuleAction(actor, "sales-network-members", "view");
  const members = await loadMembers();
  const visible = visibleIds(actor, members);
  return (await loadSeatVacancies()).filter((vacancy) => visible.has(vacancy.seatMemberId));
}

export async function recordSeatVacancy(actor: Actor, seatMemberId: string, holderEndDate: string): Promise<SeatVacancy> {
  requireModuleAction(actor, "sales-network-members", "edit");
  if (!isAdmin(actor)) throw new ApiError(403, "forbidden", "Recording a vacant seat requires Administrator or Super Administrator authorization.");
  const [members, vacancies, accreditations] = await Promise.all([loadMembers(), loadSeatVacancies(), loadAccreditations()]);
  const seat = visibleMember(actor, members, seatMemberId);
  if (seat.designation === "OST") throw invalid("Only a leader seat (Sales Vice Director, Senior Sales Manager or Sales Manager) can be vacant.");
  if (!parseManilaDateOnly(holderEndDate)) throw invalid("The holder's end date must be a valid date.");
  if (findOpenVacancy(vacancies, seatMemberId)) throw conflict("seat_vacant", "This seat is already vacant.");
  const current = getCurrentAccreditationRecord(accreditations.filter((record) => record.memberId === seatMemberId));
  if (current?.endDate && current.endDate !== holderEndDate) throw conflict("end_date_exists", "The holder already has a different end date recorded.");
  const vacancy: SeatVacancy = { id: newId(), seatMemberId, holderEndDate, startDate: vacancyStartDate(holderEndDate), filledOn: null, filledMethod: null, filledByMemberId: null, recordedBy: actor.userId, recordedAt: nowIso() };
  const definitions = ["$vacancy: SeatVacancy_Data!", ...(current ? ["$recordId: UUID!", "$endDate: Date!", "$version: Int!", "$nextVersion: Int!"] : [])].join(", ");
  await transact(actor, {
    variableDefinitions: definitions,
    fields: [
      "vacancy: seatVacancy_insert(data: $vacancy)",
      ...(current ? ["accreditation: accreditation_updateMany(where: { id: { eq: $recordId }, rowVersion: { eq: $version } }, data: { endDate: $endDate, rowVersion: $nextVersion }) @check(expr: \"this == 1\", message: \"STALE_ACCREDITATION\")"] : []),
    ].join("\n"),
    variables: {
      vacancy: { id: vacancy.id, seatMemberId, holderEndDate, startDate: vacancy.startDate, recordedById: actor.userId },
      ...(current ? { recordId: current.id, endDate: holderEndDate, version: current.rowVersion ?? 0, nextVersion: (current.rowVersion ?? 0) + 1 } : {}),
    },
    audit: [audit("SEAT_VACANCY_RECORDED", "member", seatMemberId, { newValue: vacancy.startDate })],
    markers: { STALE_ACCREDITATION: conflict("stale_accreditation", "Accreditation changed while you were working. Reload and try again.") },
  });
  return vacancy;
}

export async function fillSeatVacancy(actor: Actor, vacancyId: string, input: FillSeatVacancyInput): Promise<SeatVacancy> {
  requireModuleAction(actor, "sales-network-members", "edit");
  if (!isAdmin(actor)) throw new ApiError(403, "forbidden", "Filling a vacant seat requires Administrator or Super Administrator authorization.");
  const [members, vacancies] = await Promise.all([loadMembers(), loadSeatVacancies()]);
  const vacancy = vacancies.find((item) => item.id === vacancyId);
  if (!vacancy) throw notFound("Vacancy");
  if (vacancy.filledOn) throw conflict("seat_filled", "This seat is already filled.");
  if (input.method !== "promotion" && input.method !== "transfer") throw invalid("A vacant seat is filled only by promotion or team transfer.");
  if (!parseManilaDateOnly(input.filledOn)) throw invalid("The fill date must be a valid date.");
  if (input.filledOn < vacancy.startDate) throw invalid("The fill date must be on or after the vacancy starts.");
  if (input.newHolderMemberId === vacancy.seatMemberId || !members.some((item) => item.id === input.newHolderMemberId)) throw invalid("Choose the member who fills the seat.");
  await transact(actor, {
    variableDefinitions: "$id: UUID!, $filledOn: Date!, $method: String!, $holder: UUID!",
    fields: "vacancy: seatVacancy_update(id: $id, data: { filledOn: $filledOn, filledMethod: $method, filledByMemberId: $holder })",
    variables: { id: vacancyId, filledOn: input.filledOn, method: input.method, holder: input.newHolderMemberId },
    audit: [audit("SEAT_VACANCY_FILLED", "member", vacancy.seatMemberId, { previousValue: vacancy.startDate, newValue: input.method }, [vacancyId, input.newHolderMemberId])],
  });
  return { ...vacancy, filledOn: input.filledOn, filledMethod: input.method, filledByMemberId: input.newHolderMemberId };
}

// ---------------------------------------------------------------- accredited sellers
const ALLOCATION_ATTEMPTS = 5;

async function loadReservedNumbers(month: string): Promise<Set<string>> {
  // Match legacy prefixes, casing and whitespace. The allocator validates the normalized number.
  const filter = { variableDefinitions: "$month: String!", variables: { month } };
  const [numbers, members, reservations] = await Promise.all([
    listAll<{ aaNumber: string }>("accreditationNumbers", "aaNumber", { ...filter, where: "{ aaNumber: { contains: $month } }" }),
    listAll<{ aaNumber: string | null }>("members", "aaNumber", { ...filter, where: "{ aaNumber: { contains: $month } }" }),
    listAll<{ number: string }>("issuedNumberReservations", "number", { ...filter, where: '{ numberType: { eq: "AA" }, number: { contains: $month } }' }),
  ]);
  const reserved = new Set<string>();
  for (const row of numbers) reserved.add(row.aaNumber.trim().toUpperCase());
  for (const row of members) if (row.aaNumber) reserved.add(row.aaNumber.trim().toUpperCase());
  for (const row of reservations) reserved.add(row.number.trim().toUpperCase());
  return reserved;
}

/** Reserves one new AA number for a conversion, retrying when a simultaneous save takes it first. */
async function reserveNewAaNumber(actor: Actor, prefix: "AAI" | "AAO", yymm: string): Promise<{ aaNumber: string; sequence: number }> {
  let allocated: { aaNumber: string; sequence: number } | null = null;
  await withAaAllocation(prefix, yymm, async (aaNumber, sequence) => {
    allocated = { aaNumber, sequence };
    await transact(actor, {
      variableDefinitions: "$reservation: IssuedNumberReservation_Data!",
      fields: "reservation: issuedNumberReservation_insert(data: $reservation)",
      variables: { reservation: { numberType: "AA", number: aaNumber, month: yymm, sequence } },
      audit: [],
    });
    return undefined;
  });
  if (!allocated) throw conflict("aa_exhausted", "The accreditation number sequence is busy. Try again.");
  return allocated;
}

/** Allocates the next shared AA number and runs `commit`, retrying when another request took it first. */
export async function withAaAllocation<T>(prefix: "AAI" | "AAO", yymm: string, commit: (aaNumber: string, sequence: number) => Promise<T>): Promise<T> {
  for (let attempt = 0; attempt < ALLOCATION_ATTEMPTS; attempt += 1) {
    const reserved = await loadReservedNumbers(yymm);
    const { aaNumber, sequence } = allocateSharedAaNumber(prefix, yymm, reserved);
    try {
      return await commit(aaNumber, sequence);
    } catch (error) {
      const constraint = (uniqueViolation(error) ?? "").toLowerCase();
      if (constraint.includes("aanumber") || constraint.includes("issued_number_reservation")) continue;
      throw error;
    }
  }
  throw conflict("aa_exhausted", "The accreditation number sequence is busy. Try again.");
}

export async function createAccreditedSeller(actor: Actor, input: CreateAccreditedSellerInput): Promise<AccreditedSellerResult> {
  // Seller entry is its own operation (Clerk, Administrator, Super Administrator), so it must
  // not inherit the manager-only guard used by later network changes. Sellers can view the
  // network but never enter another seller (doc 01 section 3.7, doc 03 section 9.1).
  if (!getGrantedModuleIds(actor.identity).has(MODULE)) {
    throw new ApiError(403, "forbidden", "Sales Network changes are not allowed for this account.");
  }
  if (!getGrantedOperations(actor.identity).has("sales-network.create")) {
    throw new ApiError(403, "forbidden", "Seller entry is not allowed for this account.");
  }
  requireModuleAction(actor, "sales-network-members", "create");
  return commitAccreditedSeller(actor, input, undefined, "seller-entry");
}

/**
 * Validated all-or-nothing commit of seller + account + accreditation + AA number.
 * The caller authorizes: createAccreditedSeller (Super Admin) and registration approval (Administrator or Super Admin).
 */
export async function commitAccreditedSeller(actor: Actor, input: CreateAccreditedSellerInput, keepProgramCategory?: string, workflowKind: "seller-entry" | "registration" = keepProgramCategory ? "registration" : "seller-entry"): Promise<AccreditedSellerResult> {
  const referenceEntries = await loadReferenceEntries("program-category");
  const fieldError = validateAccreditedSellerFields(input, allowedValues(referenceEntries, "program-category", [keepProgramCategory]));
  if (fieldError) throw invalid(fieldError);
  if (input.designation === "SVD" && input.parentId !== null) throw invalid("A Sales Vice Director cannot have a parent.");
  const yymm = toAaYearMonth(input.approvedStart);
  const expiryDate = calculateApprovedExpiry(input.approvedStart);
  if (!yymm || !expiryDate) throw invalid("Start date must be valid.");
  if (input.aaMethod === "manual") throw invalid("Accreditation numbers are issued automatically.");

  const email = input.email.trim();
  const displayName = composeDisplayName(input);
  // Observe rejection immediately, but preserve validation errors and clean up a login that finishes later.
  const firebaseLogin = input.sellerIdentity === "existing" ? undefined
    : Promise.allSettled([timed("fbuser", () => createSalesUser(email, displayName, input.initialPassword))]);
  try {
    return await saveAccreditedSeller(actor, input, { email, displayName, yymm, expiryDate, firebaseLogin, workflowKind });
  } catch (error) {
    const login = (await firebaseLogin)?.[0];
    if (login?.status === "fulfilled") await getAuth(getAdminApp()).deleteUser(login.value).catch(() => undefined);
    throw error;
  }
}

async function saveAccreditedSeller(
  actor: Actor,
  input: CreateAccreditedSellerInput,
  { email, displayName, yymm, expiryDate, firebaseLogin, workflowKind }: {
    email: string; displayName: string; yymm: string; expiryDate: string;
    firebaseLogin?: Promise<[PromiseSettledResult<string>]>;
    workflowKind: "seller-entry" | "registration";
  },
): Promise<AccreditedSellerResult> {
  const parentId = input.designation === "SVD" ? null : input.parentId;
  const needsScope = Boolean(parentId) && !isAdmin(actor);
  const normalizedEmail = email.toLowerCase();
  const existingAccountId = input.sellerIdentity === "existing" ? input.existingAccountId : undefined;
  const [members, sponsor, accreditations, account, linkedMemberId, accounts, sellerByEmailId, returningMember, returningAccreditations, emailMatches] = await Promise.all([
    needsScope ? loadMembers() : [],
    parentId && !needsScope ? loadMember(parentId) : null,
    parentId ? loadAccreditationsByMember(parentId, { includeNumberHistory: false }) : [],
    existingAccountId ? loadAccount(existingAccountId) : null,
    existingAccountId ? memberIdLinkedToAccount(existingAccountId) : null,
    input.sellerIdentity === "existing" ? null
      : dbRead<{ userAccounts: Array<{ id: string }> }>(`query($email: String!) { userAccounts(where: { email: { eq: $email } }, limit: 1) { id } }`, { email: normalizedEmail }),
    sellerMemberIdByProfileEmail(normalizedEmail),
    input.returningMemberId ? loadMember(input.returningMemberId) : null,
    input.returningMemberId ? loadAccreditationsByMember(input.returningMemberId, { includeNumberHistory: false }) : [],
    input.returningMemberId ? sellerMembersByProfileEmail(normalizedEmail) : Promise.resolve([]),
  ]);

  let linkAccountId: string | null = null;
  const createNewAccount = input.sellerIdentity !== "existing";
  if (input.returningMemberId) {
    if (!returningMember) throw invalid("Returning seller not found.");
    const current = getCurrentAccreditationRecord(returningAccreditations);
    if (!canReaccreditSeller(current, manilaToday())) {
      throw conflict("not_returning", "Only a cancelled or ended seller can be accredited again after the end date.");
    }
    if (returningMember.accountId) {
      if (input.sellerIdentity !== "existing" || !existingAccountId) throw invalid("A returning seller with a login must use their existing login.");
      if (returningMember.accountId !== existingAccountId) throw invalid("Use the returning seller's own login.");
      if (linkedMemberId && linkedMemberId !== input.returningMemberId) throw conflict("account_linked", "This login belongs to another seller.");
    } else if (input.sellerIdentity !== "new") {
      throw invalid("This returning seller has no login; create a new login.");
    }
    for (const match of emailMatches) {
      if (match.id === input.returningMemberId) continue;
      if (match.accountIds.length > 0) throw conflict("seller_email_exists", "Email belongs to another seller.");
      const historicalRecords = await loadAccreditationsByMember(match.id, { includeNumberHistory: false });
      const historical = getCurrentAccreditationRecord(historicalRecords);
      if (!historical || !(historical.adminStatus === "cancelled" || historical.adminStatus === "revoked" || historical.endDate)) {
        throw conflict("seller_email_exists", "Email belongs to another seller.");
      }
    }
  }
  if (!createNewAccount) {
    if (!account) throw invalid("Selected employee account missing.");
    if (account.email.toLowerCase() !== normalizedEmail) throw invalid("Email must match account.");
    if (linkedMemberId && linkedMemberId !== input.returningMemberId) throw conflict("account_linked", "Employee already has affiliation.");
    linkAccountId = account.id;
  } else {
    if (accounts?.userAccounts.length) throw conflict("account_email_exists", "Email already has account.");
    // A returning seller's own historical member rows are not another person.
    if (!input.returningMemberId && sellerByEmailId) throw conflict("seller_email_exists", "Email already has seller.");
  }

  const parent = needsScope ? members.find((member) => member.id === parentId) ?? null : sponsor;
  if (input.designation !== "SVD") {
    if (!parent) throw invalid("Selected sponsor no longer exists.");
    if (needsScope && !visibleIds(actor, members).has(parent.id)) throw new ApiError(403, "outside_scope", "Sponsor outside authorized scope.");
    assertParent(actor, input.designation, parent, members, accreditations);
  }

  const memberId = newId();
  const accreditationId = newId();
  const branchId = input.designation === "SVD" ? newBranchId() : parent!.branchId;
  const firstName = input.firstName.trim();
  const lastName = input.lastName.trim();
  const middleName = input.noMiddleName ? null : input.middleName.trim();
  const suffix = input.suffix?.trim() ? input.suffix.trim() : null;
  // Only the approver roles may enter an already-accredited seller. A Clerk's entry always waits
  // for approval, even when the form was opened with the accredited option.
  const adminStatus = isAdmin(actor) && input.accreditationStatus === "accredited" ? "active" : "pending";
  const referralCode = eligibleForReferralCode(input.designation) ? await newAvailableReferralCode(hasMemberReferralCode) : null;
  const member: OrgMember = {
    id: memberId,
    displayName,
    designation: input.designation,
    branchId,
    parentId: parent?.id ?? null,
    status: "active",
    departmentId: null,
    accountId: linkAccountId,
    teamName: input.designation === "SVD" ? (input.teamName ?? "").trim() || null : null,
    referralCode,
    aaNumber: null,
    mockAccreditationEligible: true,
    parentHistory: [createHistoryEntry(actor, parent?.id ?? null, branchId)],
    sellerProfile: {
      firstName, middleName, lastName, suffix,
      mobileNumber: input.mobileNumber.trim(), dateOfBirth: input.dateOfBirth.trim(), email,
      profilePhotoName: input.profilePhotoName ?? null, profilePhotoUrl: null,
      address: { street: input.street.trim(), province: input.province.trim(), city: input.city.trim(), barangay: input.barangay.trim(), postalCode: input.postalCode.trim() },
      governmentIdType: input.governmentIdType.trim(), governmentIdNumber: input.governmentIdNumber.trim(),
      cardApplicationDate: input.cardApplicationDate.trim(), programCategory: input.programCategory.trim(), vipCardLevel: input.vipCardLevel,
      gender: input.gender.trim(), civilStatus: input.civilStatus.trim(),
      telephone: input.telephone?.trim() ? input.telephone.trim() : null,
      facebook: input.facebook?.trim() ? input.facebook.trim() : null,
      tin: input.tin?.trim() ? input.tin.trim() : null,
      businessEmployer: input.businessEmployer?.trim() ? input.businessEmployer.trim() : null,
      businessAddress: normalizeBusinessAddress(input.businessAddress),
      jobPosition: input.jobPosition?.trim() ? input.jobPosition.trim() : null,
      sellerSource: "manual-admin",
      originalAccreditationDate: input.approvedStart.trim(), expiryDate,
    },
  };
  const accreditation: AccreditationRecord = {
    id: accreditationId, memberId, classification: input.mode, adminStatus,
    originalAccreditationDate: input.approvedStart.trim(), effectiveDate: input.approvedStart.trim(), expiryDate,
    aaNumber: null, history: [{ operation: "created", actorId: actor.userId, changedAt: nowIso() }],
  };
  const prefix: "AAI" | "AAO" = input.mode === "IST" ? "AAI" : "AAO";
  const accountId = createNewAccount ? newId() : linkAccountId!;
  return withAaAllocation(prefix, yymm, async (aaNumber, sequence) => {
    const login = (await firebaseLogin)?.[0];
    if (login?.status === "rejected") throw login.reason;
    const firebaseUid = login?.value;
    member.aaNumber = aaNumber;
    accreditation.aaNumber = aaNumber;
    const { columns, details } = memberColumns(member);
    const definitionParts = ["$member: Member_Data!", "$accreditation: Accreditation_Data!", "$number: AccreditationNumber_Data!", "$reservation: IssuedNumberReservation_Data!"];
    const fieldParts = ["member: member_insert(data: $member)"];
    const variables: Record<string, unknown> = {
      member: { id: memberId, ...columns, details },
      accreditation: { id: accreditationId, memberId, ...accreditationColumns(accreditation) },
      number: { aaNumber, memberId, accreditationId, month: yymm, sequence, issuedOn: manilaToday() },
      reservation: { numberType: "AA", number: aaNumber, month: yymm, sequence },
    };
    if (createNewAccount) {
      definitionParts.unshift("$account: UserAccount_Data!");
      fieldParts.push("account: userAccount_insert(data: $account)");
      // Doc 02 section 4.2: a Sales Network account becomes Active when its seller record is approved.
      variables.account = { id: accountId, email, displayName, status: adminStatus === "active" ? "active" : "pending", portal: "sales", memberId, firebaseUid };
    } else {
      definitionParts.unshift("$accountId: UUID!", "$memberId: UUID!");
      if (input.returningMemberId) definitionParts.unshift("$previousMemberId: UUID!");
      fieldParts.push(
        `account: userAccount_updateMany(where: { id: { eq: $accountId }, status: { ne: "deleted" }, ${input.returningMemberId ? "memberId: { eq: $previousMemberId }" : "memberId: { isNull: true }"} }, data: { memberId: $memberId }) @check(expr: "this == 1", message: "STALE_RETURN")`,
      );
      Object.assign(variables, {
        accountId,
        memberId,
        ...(input.returningMemberId ? { previousMemberId: input.returningMemberId } : {}),
      });
    }
    const salesRole = salesRoleForDesignation(input.designation);
    const previousSalesRole = returningMember && returningMember.designation !== input.designation
      ? salesRoleForDesignation(returningMember.designation)
      : null;
    const workflow = { kind: workflowKind, memberId, accreditationId, designation: input.designation, previousRole: previousSalesRole ?? undefined };
    const roleAudits: AuditSpec[] = [];
    for (const [alias, role, action] of [["previousRole", previousSalesRole, "remove"], ["role", salesRole, "assign"]] as const) {
      if (!role) continue;
      const change = await workflowRoleChangeFields(actor, alias, { userId: accountId, role, action, baseAssignment: await loadAssignment(accountId, role), workflow, waitForAccreditation: adminStatus !== "active" });
      if (!change) continue;
      if (!change.pending && fieldParts[0] !== superAdminLock) fieldParts.unshift(superAdminLock);
      definitionParts.push(change.variableDefinitions);
      fieldParts.push(change.fields);
      Object.assign(variables, change.variables);
      roleAudits.push({ action: change.pending ? AUDIT_ACTIONS.ACCOUNT_ROLE_CHANGE_REQUESTED : action === "assign" ? AUDIT_ACTIONS.ACCOUNT_ROLE_ASSIGNED : AUDIT_ACTIONS.ACCOUNT_ROLE_REVOKED, entityType: "account", entityId: accountId, details: { module: "organization", role, action, approvalId: change.approvalId } });
    }
    fieldParts.push("accreditation: accreditation_insert(data: $accreditation)", "number: accreditationNumber_insert(data: $number)", "reservation: issuedNumberReservation_insert(data: $reservation)");
    // A new seller follows the dated position rate schedule automatically; no seller-specific copy is created (doc 08 §9).
    const audits: AuditSpec[] = [
      { action: "MEMBER_CREATED", entityType: "member", entityId: memberId, details: { module: MODULE, newValue: input.designation } },
      { action: "ACCREDITATION_ISSUED", entityType: "accreditation", entityId: accreditationId, details: { module: "accreditation", newValue: "pending", aaNumber } },
      ...roleAudits,
    ];
    if (referralCode) {
      audits.push({ action: BUSINESS_AUDIT_ACTIONS.REFERRAL_CODE_ISSUED, entityType: "member", entityId: memberId, details: { module: MODULE, newValue: "issued" } });
    }
    if (returningMember) {
      audits.push({
        action: "MEMBER_REACCREDITED",
        entityType: "member",
        entityId: memberId,
        details: {
          module: MODULE,
          previousValue: returningMember.id,
          newValue: memberId,
          oldAaNumber: getCurrentAccreditationRecord(returningAccreditations)?.aaNumber ?? null,
          newAaNumber: aaNumber,
        },
      });

    }
    await transact(actor, {
      variableDefinitions: definitionParts.join(", "),
      fields: fieldParts.join("\n"),
      variables,
      audit: audits,
      markers: { STALE_RETURN: conflict("already_reaccredited", "This seller was already re-accredited. Reload and check the new record.") },
    });
    return { memberId, accountId, accreditationId, aaNumber, expiryDate, adminStatus };
  });
}

async function createSalesUser(email: string, displayName: string, password?: string): Promise<string> {
  try {
    return await createFirebaseLogin(email, displayName, password);
  } catch (error) {
    const code = error instanceof Error && "code" in error ? String((error as { code: unknown }).code) : "";
    if (code === "auth/email-already-exists") throw conflict("account_email_exists", "An account with this email already exists.");
    throw error;
  }
}

function accreditationColumns(record: AccreditationRecord) {
  return {
    classification: record.classification,
    adminStatus: record.adminStatus,
    originalAccreditationDate: record.originalAccreditationDate ?? undefined,
    effectiveDate: record.effectiveDate ?? undefined,
    expiryDate: record.expiryDate ?? undefined,
    aaNumber: record.aaNumber ?? undefined,
    history: record.history,
  };
}
