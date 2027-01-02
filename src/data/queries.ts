"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { CustomerPageQuery } from "@/data/contracts/customer-repository";
import type { FillSeatVacancyInput } from "@/data/contracts/member-repository";
import type { AdminModuleId } from "@/modules/identity/permissions";
import type { DevRole } from "@/modules/identity/types";
import type { CustomerDraftInput } from "@/modules/customers/types";
import type { PurgeType } from "@/modules/data-cleanup/types";
import type { Designation, StaffMember } from "@/modules/organization/types";
import type { CustomRoleStatus } from "@/data/contracts/custom-role";
import type { CreateAccreditedSellerInput, CreateSalesNetworkMemberInput, UpdateSalesNetworkMemberInput } from "@/modules/sales-network/types";
import { sellerEntryMayChangeOwnAccess } from "@/modules/sales-network/accredited-seller";
import type { AccreditationStatusRequest, EndAccreditationInput, LiftSuspensionInput, SuspendAccreditationInput } from "@/data/contracts/accreditation-repository";
import type { AccreditationAdminStatus, RegistrationApplicant, RegistrationCompletion } from "@/modules/accreditation/types";
import type { SubmitRegistrationRequest } from "@/data/contracts/registration-repository";
import { useDevIdentity } from "@/shared/providers/identity-provider";
import { ACCESS_QUERY_KEY, useAccessSnapshot } from "@/data/access-snapshot";
import { createHttpRepositories } from "@/data/http/repositories";
import { ApiRequestError } from "@/data/http/client";
import { queryKeys } from "@/data/query-keys";
import type { AuditQuery } from "@/modules/audit/types";

/**
 * The repositories every screen reads: the real local backend over /api/v1.
 * Repositories outside the pilot reject with NotConnectedError, so their screens
 * show the honest not-connected state.
 */
const repositories = createHttpRepositories();

export function useRepositories() {
  return repositories;
}

export function usePurgeSettings() {
  const { identity } = useDevIdentity();
  const { operations } = useAccessSnapshot();
  return useQuery({
    queryKey: ["data-cleanup-settings", identity.id],
    queryFn: ({ signal }) => repositories.dataCleanup.settings(signal),
    enabled: operations.has("data.purge"),
    refetchOnWindowFocus: "always",
    retry: false,
  });
}

export function useSetTestingMode() {
  const { identity } = useDevIdentity();
  const client = useQueryClient();
  const key = ["data-cleanup-settings", identity.id];
  return useMutation({
    mutationFn: (enabled: boolean) => repositories.dataCleanup.setTestingMode(enabled),
    onSuccess: (settings) => { client.setQueryData(key, settings); invalidateAudit(client); },
    onSettled: () => client.invalidateQueries({ queryKey: key }),
  });
}

export function usePurgeRecords() {
  const repositories = useRepositories();
  const { identity } = useDevIdentity();
  return useQuery({
    queryKey: ["data-cleanup-records", identity.id],
    queryFn: () => repositories.dataCleanup.listRecords(),
  });
}

function useRefreshPurgeSettingsOnDenial() {
  const client = useQueryClient();
  const { identity } = useDevIdentity();
  return (error: unknown) => {
    if (error instanceof ApiRequestError && error.code === "testing_mode_off") {
      client.setQueryData(["data-cleanup-settings", identity.id], { testingMode: false, updatedAt: null });
      void client.invalidateQueries({ queryKey: ["data-cleanup-settings", identity.id] });
    }
  };
}

export function usePurgePreview() {
  const repositories = useRepositories();
  const onError = useRefreshPurgeSettingsOnDenial();
  return useMutation({
    onError,
    mutationFn: (input: { type: PurgeType; customerId?: string; paymentId?: string; saleId?: string; memberId?: string; staffId?: string; departmentId?: string; roleId?: string; accountId?: string; tierLevelId?: string; productCode?: string; outletId?: string; referenceEntryId?: string; igpUnitId?: string; igpProjectId?: string; ids?: string[] }) =>
      repositories.dataCleanup.preview(input),
  });
}

export function useRunPurge() {
  const repositories = useRepositories();
  const queryClient = useQueryClient();
  const { identity } = useDevIdentity();
  const onError = useRefreshPurgeSettingsOnDenial();
  return useMutation({
    onError,
    meta: { affectsAccess: true },
    mutationFn: (input: { type: PurgeType; customerId?: string; paymentId?: string; saleId?: string; memberId?: string; staffId?: string; departmentId?: string; roleId?: string; accountId?: string; tierLevelId?: string; productCode?: string; outletId?: string; referenceEntryId?: string; igpUnitId?: string; igpProjectId?: string; ids?: string[]; confirmation: string; reason: string }) =>
      repositories.dataCleanup.purge(input),
    onSuccess: () => {
      invalidateAudit(queryClient);
      queryClient.invalidateQueries({ queryKey: ["data-cleanup-records", identity.id] });
      queryClient.invalidateQueries();
    },
  });
}

/** Deletes the delete notes themselves; no audit entry and no replacement note is written. */
export function useDeletePurgeRecords() {
  const repositories = useRepositories();
  const queryClient = useQueryClient();
  const { identity } = useDevIdentity();
  const onError = useRefreshPurgeSettingsOnDenial();
  return useMutation({
    onError,
    mutationFn: (input: { ids?: string[]; all?: boolean }) => repositories.dataCleanup.deleteRecords(input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["data-cleanup-records", identity.id] });
    },
  });
}

/** One page of deletable records for the chosen type, so the page never loads whole tables. */

export function useMembers() {
  const repositories = useRepositories();
  const { identity } = useDevIdentity();
  return useQuery({
    queryKey: ["members", identity.id],
    queryFn: ({ signal }) => repositories.members.list({ signal }),
  });
}

export function useCustomers() {
  const repositories = useRepositories();
  const { identity } = useDevIdentity();
  return useQuery({
    queryKey: ["customers", identity.id],
    queryFn: ({ signal }) => repositories.customers.list({ signal }),
  });
}

/** The next automatic Customer ID and whether a typed one is already taken, both from the server. */
export function useCustomerNumberPreview(check: string, selfId?: string) {
  const repositories = useRepositories();
  const { identity } = useDevIdentity();
  const typed = check.trim();
  return useQuery({
    queryKey: ["customers", identity.id, "number-preview", typed, selfId ?? null],
    queryFn: ({ signal }) => repositories.customers.numberPreview({ check: typed || undefined, selfId }, { signal }),
  });
}

/** The customers created in a period (the Customer Growth report's rows). */
export function usePeriodCustomers(range: { from: string; to: string }) {
  const repositories = useRepositories();
  const { identity } = useDevIdentity();
  return useQuery({
    queryKey: ["customers", identity.id, "period", range.from, range.to],
    queryFn: ({ signal }) => repositories.customers.listPeriod(range, { signal }),
  });
}

/** One customer by id, from the single-record endpoint. */
export function useCustomer(customerId: string | undefined) {
  const repositories = useRepositories();
  const { identity } = useDevIdentity();
  return useQuery({
    queryKey: ["customers", identity.id, "one", customerId],
    queryFn: ({ signal }) => repositories.customers.getById(customerId!, { signal }),
    enabled: Boolean(customerId),
  });
}

/**
 * One server-searched, filtered and sorted page of customers (IR-4B0E), with the status counts and each customer's contract link.
 * The key starts with ["customers", identity] so every customer change refreshes it. `placeholderData` keeps the previous page on screen while the next loads.
 */
export function useCustomersPage(query: CustomerPageQuery, { enabled = true } = {}) {
  const repositories = useRepositories();
  const { identity } = useDevIdentity();
  return useQuery({
    queryKey: ["customers", identity.id, "page", query],
    queryFn: ({ signal }) => repositories.customers.listPage(query, { signal }),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useProducts(options: { enabled?: boolean } = {}) {
  const repositories = useRepositories();
  return useQuery({
    queryKey: ["products"],
    queryFn: ({ signal }) => repositories.products.list({ signal }),
    enabled: options.enabled ?? true,
  });
}

export function useDepartments() {
  const repositories = useRepositories();
  const { identity } = useDevIdentity();
  return useQuery({
    queryKey: ["departments", identity.id],
    queryFn: ({ signal }) => repositories.departments.list({ signal }),
  });
}

export function useStaff() {
  const repositories = useRepositories();
  const { identity } = useDevIdentity();
  return useQuery({
    queryKey: ["staff", identity.id],
    queryFn: ({ signal }) => repositories.staff.list({ signal }),
  });
}

export function useAccounts(options: { enabled?: boolean } = {}) {
  const repositories = useRepositories();
  const { identity } = useDevIdentity();
  return useQuery({
    queryKey: ["accounts", identity.id],
    queryFn: ({ signal }) => repositories.accounts.list({ signal }),
    enabled: options.enabled ?? true,
  });
}

/** Account Management actions the active identity may take (presentation only). */
export function useAccountPolicies() {
  const repositories = useRepositories();
  const { identity } = useDevIdentity();
  return useQuery({
    queryKey: ["account-policies", identity.id],
    queryFn: ({ signal }) => repositories.accounts.getPolicies({ signal }),
  });
}

/** Staff record actions and linked-account summaries for the active identity. */
export function useStaffPolicies() {
  const repositories = useRepositories();
  const { identity } = useDevIdentity();
  return useQuery({
    queryKey: ["staff-policies", identity.id],
    queryFn: ({ signal }) => repositories.staff.listPolicies({ signal }),
  });
}

/** The active identity's own staff record and linked-account summary. */
export function useMyProfile() {
  const repositories = useRepositories();
  const { identity } = useDevIdentity();
  return useQuery({
    queryKey: ["my-profile", identity.id],
    queryFn: ({ signal }) => repositories.staff.getSelf({ signal }),
  });
}

/**
 * Read-only, privacy-projected audit history (Admin and Super Admin only).
 * Partitioned by identity and eligibility; unobserved results are discarded
 * immediately (gcTime 0) and never carried across key changes. Errors from
 * authorization or validation are deterministic, so they are not retried.
 */
export function useAuditEvents(query?: AuditQuery, { enabled = true } = {}) {
  const repositories = useRepositories();
  const { identity } = useDevIdentity();
  const access = useAccessSnapshot();
  // Activity is scoped server-side for every signed-in person; the Audit Logs
  // surface keeps its own explicit read permission.
  const surface = query?.surface === "activity" ? "activity" : "audit";
  const eligibility = !access.ready
    ? "pending"
    : surface === "activity"
      ? "activity"
      : access.operations.has("audit.read") ? "read" : "denied";
  return useQuery({
    queryKey: queryKeys.audit.list(identity.id, eligibility, query),
    queryFn: ({ signal }) => repositories.audit.list(query, { signal }),
    enabled,
    retry: false,
    gcTime: 0,
  });
}

/** Everyone who appears as an actor in the audit history (System included), for the actor filter. Same access rules as `useAuditEvents`. */
export function useAuditActors(surface: "audit" | "security" | "activity" = "audit") {
  const repositories = useRepositories();
  const { identity } = useDevIdentity();
  const access = useAccessSnapshot();
  const eligibility = !access.ready
    ? "pending"
    : surface === "activity"
      ? "activity"
      : access.operations.has("audit.read") ? "read" : "denied";
  return useQuery({
    queryKey: [...queryKeys.audit.all, identity.id, eligibility, "actors", surface] as const,
    queryFn: ({ signal }) => repositories.audit.listActors({ surface: surface === "activity" ? "activity" : surface === "security" ? "security" : undefined }, { signal }),
    retry: false,
    gcTime: 0,
  });
}

/** Audited mutations append events, so every cached audit view is refreshed after one succeeds. */
function invalidateAudit(queryClient: ReturnType<typeof useQueryClient>) {
  queryClient.invalidateQueries({ queryKey: queryKeys.audit.all });
}

/**
 * Organization and account records affect each other (linked accounts,
 * role options, policies), so their mutations refresh every dependent view.
 */
function invalidateOrganization(queryClient: ReturnType<typeof useQueryClient>, identityId: string) {
  invalidateAudit(queryClient);
  for (const key of ["staff", "staff-policies", "my-profile", "accounts", "account-policies", "departments", "custom-roles", "role-approvals"]) {
    queryClient.invalidateQueries({ queryKey: [key, identityId] });
  }
}

/** Pending and decided manual role-approval requests plus custom role choices for the account screens. */
export function useRoleApprovals(options: { enabled?: boolean } = {}) {
  const repositories = useRepositories();
  const { identity } = useDevIdentity();
  return useQuery({
    queryKey: ["role-approvals", identity.id],
    queryFn: ({ signal }) => repositories.accounts.listRoleApprovals({ signal }),
    enabled: options.enabled ?? true,
  });
}

export function useDecideRoleApproval() {
  const repositories = useRepositories();
  const queryClient = useQueryClient();
  const { identity } = useDevIdentity();
  return useMutation({
    meta: { affectsAccess: true },
    mutationFn: (input: { id: string; decision: "approve" | "reject" }) => repositories.accounts.decideRoleApproval(input.id, input.decision),
    onSuccess: () => invalidateOrganization(queryClient, identity.id),
  });
}

export function useUpdateLinkedAccountStatus() {
  const repositories = useRepositories();
  const queryClient = useQueryClient();
  const { identity } = useDevIdentity();
  return useMutation({
    meta: { affectsAccess: true },
    mutationFn: (input: { staffId: string; status: "active" | "suspended" | "deactivated" }) =>
      repositories.staff.updateLinkedAccountStatus(input.staffId, input.status),
    onSuccess: () => invalidateOrganization(queryClient, identity.id),
  });
}

/** Effective System and Custom role module grants for the active identity. */
export function useEffectiveModuleIds(): Set<AdminModuleId> {
  return useAccessSnapshot().modules;
}

export function useCreateDepartment() {
  const repositories = useRepositories();
  const queryClient = useQueryClient();
  const { identity } = useDevIdentity();
  return useMutation({
    meta: { affectsAccess: true },
    mutationFn: (input: { name: string; status?: "active" | "deactivated" }) => repositories.departments.create(input),
    onSuccess: () => invalidateOrganization(queryClient, identity.id),
  });
}

export function useUpdateDepartment() {
  const repositories = useRepositories();
  const queryClient = useQueryClient();
  const { identity } = useDevIdentity();
  return useMutation({
    meta: { affectsAccess: true },
    mutationFn: ({ id, ...body }: { id: string; name?: string; status?: "active" | "deactivated" }) =>
      repositories.departments.update(id, body),
    onSuccess: () => invalidateOrganization(queryClient, identity.id),
  });
}

export function useCustomRoles(options: { enabled?: boolean } = {}) {
  const repositories = useRepositories();
  const { identity } = useDevIdentity();
  return useQuery({
    queryKey: ["custom-roles", identity.id],
    queryFn: ({ signal }) => repositories.customRoles.list({ signal }),
    enabled: options.enabled ?? true,
  });
}

function invalidateCustomRoles(queryClient: ReturnType<typeof useQueryClient>, identityId: string) {
  invalidateOrganization(queryClient, identityId);
  void queryClient.invalidateQueries({ queryKey: ACCESS_QUERY_KEY });
}

export function useCreateCustomRole() {
  const repositories = useRepositories();
  const queryClient = useQueryClient();
  const { identity } = useDevIdentity();
  return useMutation({
    meta: { affectsAccess: true },
    mutationFn: (input: { name: string; grants: string[]; status?: CustomRoleStatus }) => repositories.customRoles.create(input),
    onSuccess: () => invalidateCustomRoles(queryClient, identity.id),
  });
}

export function useUpdateCustomRole() {
  const repositories = useRepositories();
  const queryClient = useQueryClient();
  const { identity } = useDevIdentity();
  return useMutation({
    meta: { affectsAccess: true },
    mutationFn: ({ id, ...input }: {
      id: string;
      name?: string;
      grants?: string[];
      status?: CustomRoleStatus;
      version: number;
      confirmNoHolder?: boolean;
    }) => repositories.customRoles.update(id, input),
    onSuccess: () => invalidateCustomRoles(queryClient, identity.id),
  });
}

export function useDeleteCustomRole() {
  const repositories = useRepositories();
  const queryClient = useQueryClient();
  const { identity } = useDevIdentity();
  return useMutation({
    meta: { affectsAccess: true },
    mutationFn: (id: string) => repositories.customRoles.delete(id),
    onSuccess: () => invalidateCustomRoles(queryClient, identity.id),
  });
}

export function useDecideCustomRoleRequest() {
  const repositories = useRepositories();
  const queryClient = useQueryClient();
  const { identity } = useDevIdentity();
  return useMutation({
    meta: { affectsAccess: true },
    mutationFn: ({ id, decision }: { id: string; decision: "approve" | "reject" }) => repositories.customRoles.decideRequest(id, decision),
    onSuccess: () => invalidateCustomRoles(queryClient, identity.id),
  });
}

export function useBuiltInRoleAccess() {
  const repositories = useRepositories();
  const { identity } = useDevIdentity();
  return useQuery({
    queryKey: ["built-in-role-access", identity.id],
    queryFn: ({ signal }) => repositories.roleAccess.list({ signal }),
  });
}

export function useSaveBuiltInRoleAccess() {
  const repositories = useRepositories();
  const queryClient = useQueryClient();
  return useMutation({
    meta: { affectsAccess: true },
    mutationFn: ({ role, ...input }: { role: DevRole; grants: string[]; version: number; confirmNoHolder?: boolean }) =>
      repositories.roleAccess.save(role, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["built-in-role-access"] });
      void queryClient.invalidateQueries({ queryKey: ACCESS_QUERY_KEY });
    },
  });
}

export function useDecideRoleAccessRequest() {
  const repositories = useRepositories();
  const queryClient = useQueryClient();
  return useMutation({
    meta: { affectsAccess: true },
    mutationFn: ({ id, decision }: { id: string; decision: "approve" | "reject" }) => repositories.roleAccess.decide(id, decision),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["built-in-role-access"] });
      void queryClient.invalidateQueries({ queryKey: ACCESS_QUERY_KEY });
    },
  });
}

export function useCreateStaff() {
  const repositories = useRepositories();
  const queryClient = useQueryClient();
  const { identity } = useDevIdentity();
  return useMutation({
    // A new staff record changes the operator's own access only when it links the operator's own account.
    meta: { affectsAccess: (input: { accountId?: string | null }) => input.accountId === identity.id },
    mutationFn: (input: {
      displayName: string;
      position: string;
      departmentId?: string | null;
      email: string;
      avatarUrl?: string | null;
      accountId?: string | null;
      provisionPendingAccount?: boolean;
      initialPassword?: string;
      systemRoleIds?: string[];
      firstName?: string | null;
      prefix?: string | null;
      middleName?: string | null;
      lastName?: string | null;
      suffix?: string | null;
      mobileNumber?: string | null;
      street?: string | null;
      province?: string | null;
      city?: string | null;
      barangay?: string | null;
      postalCode?: string | null;
      telephone?: string | null;
      facebook?: string | null;
      tin?: string | null;
      gender?: string | null;
      civilStatus?: string | null;
      dateOfBirth?: string | null;
      governmentIdType?: string | null;
      governmentIdNumber?: string | null;
    }) => repositories.staff.create(input),
    onSuccess: () => invalidateOrganization(queryClient, identity.id),
  });
}

export function useUpdateStaff() {
  const repositories = useRepositories();
  const queryClient = useQueryClient();
  const { identity } = useDevIdentity();
  return useMutation({
    // Editing someone else's staff record leaves the operator's authority as it was; the operator's own record, or linking the operator's own account, does not.
    meta: { affectsAccess: (variables: { id: string; accountId?: string | null }) => variables.id === identity.staffId || variables.accountId === identity.id },
    mutationFn: ({ id, ...body }: {
      id: string;
      displayName?: string;
      position?: string;
      departmentId?: string | null;
      status?: StaffMember["status"];
      avatarUrl?: string | null;
      accountId?: string | null;
      email?: string;
      firstName?: string | null;
      prefix?: string | null;
      middleName?: string | null;
      lastName?: string | null;
      suffix?: string | null;
      mobileNumber?: string | null;
      street?: string | null;
      province?: string | null;
      city?: string | null;
      barangay?: string | null;
      postalCode?: string | null;
      telephone?: string | null;
      facebook?: string | null;
      tin?: string | null;
      gender?: string | null;
      civilStatus?: string | null;
      dateOfBirth?: string | null;
      governmentIdType?: string | null;
      governmentIdNumber?: string | null;
    }) => repositories.staff.update(id, body),
    onSuccess: () => invalidateOrganization(queryClient, identity.id),
  });
}

/** Uploads a staff avatar to private storage; the returned URL is saved with the staff record. */
export function useUploadStaffAvatar() {
  const repositories = useRepositories();
  const queryClient = useQueryClient();
  const { identity } = useDevIdentity();
  return useMutation({
    // A photo changes nobody's access; the operator's own record is re-read like an access change.
    meta: { affectsAccess: (variables: { id: string; file: File }) => variables.id === identity.staffId },
    mutationFn: ({ id, file }: { id: string; file: File }) => repositories.staff.uploadAvatar(id, file),
    onSuccess: () => invalidateOrganization(queryClient, identity.id),
  });
}

export function useDeleteAccount() {
  const repositories = useRepositories();
  const queryClient = useQueryClient();
  const { identity } = useDevIdentity();
  return useMutation({
    meta: { affectsAccess: true },
    mutationFn: (id: string) => repositories.accounts.delete(id),
    onSuccess: () => invalidateOrganization(queryClient, identity.id),
  });
}

export function useUpdateAccount() {
  const repositories = useRepositories();
  const queryClient = useQueryClient();
  const { identity } = useDevIdentity();
  return useMutation({
    meta: { affectsAccess: true },
    mutationFn: ({ id, ...body }: { id: string; displayName?: string; email?: string; departmentId?: string | null }) =>
      repositories.accounts.update(id, body),
    onSuccess: () => invalidateOrganization(queryClient, identity.id),
  });
}

export function useAssignAccountRole() {
  const repositories = useRepositories();
  const queryClient = useQueryClient();
  const { identity } = useDevIdentity();
  return useMutation({
    meta: { affectsAccess: true },
    mutationFn: (input: { id: string; role: string }) => repositories.accounts.assignRole(input.id, input.role),
    onSuccess: () => invalidateOrganization(queryClient, identity.id),
  });
}

export function useRevokeAccountRole() {
  const repositories = useRepositories();
  const queryClient = useQueryClient();
  const { identity } = useDevIdentity();
  return useMutation({
    meta: { affectsAccess: true },
    mutationFn: (input: { id: string; role: string }) => repositories.accounts.revokeRole(input.id, input.role),
    onSuccess: () => invalidateOrganization(queryClient, identity.id),
  });
}

export function useUpdateAccountStatus() {
  const repositories = useRepositories();
  const queryClient = useQueryClient();
  const { identity } = useDevIdentity();
  return useMutation({
    // Another person's status never changes what the signed-in person may do, so their page stays as it is.
    meta: { affectsAccess: (input: { id: string }) => input.id === identity.id },
    mutationFn: (input: { id: string; status: "pending" | "active" | "suspended" | "deactivated" }) =>
      repositories.accounts.updateStatus(input.id, input.status),
    onSuccess: () => invalidateOrganization(queryClient, identity.id),
  });
}

/** Requests a Firebase password-reset email, including for the signed-in user; no password is cached or shown. */
export function useRequestPasswordReset() {
  const repositories = useRepositories();
  const queryClient = useQueryClient();
  return useMutation({
    // No affectsAccess: a reset request changes no one's authority.
    mutationFn: (id: string) => repositories.accounts.requestPasswordReset(id),
    onSuccess: () => invalidateAudit(queryClient),
  });
}

export function useCreateCustomerDraft() {
  const repositories = useRepositories();
  const queryClient = useQueryClient();
  const { identity } = useDevIdentity();
  return useMutation({
    mutationFn: (input: CustomerDraftInput) => repositories.customers.createDraft(input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["customers", identity.id] });
    },
  });
}

/**
 * Reads an ID photo for the application form. Changes no data, so nothing is invalidated.
 * `probe` asks for the camera's quick read of a live frame; a saved or uploaded photo gets the full read.
 */
export function useScanIdPhoto() {
  const repositories = useRepositories();
  return useMutation({
    mutationFn: ({ image, probe = false }: { image: Blob; probe?: boolean }) => repositories.customers.scanIdPhoto(image, probe ? { probe: true } : undefined),
  });
}

export function useDeleteDepartment() {
  const repositories = useRepositories();
  const queryClient = useQueryClient();
  const { identity } = useDevIdentity();
  return useMutation({
    meta: { affectsAccess: true },
    mutationFn: (id: string) => repositories.departments.delete(id),
    onSuccess: () => invalidateOrganization(queryClient, identity.id),
  });
}

export function useDeleteStaff() {
  const repositories = useRepositories();
  const queryClient = useQueryClient();
  const { identity } = useDevIdentity();
  return useMutation({
    meta: { affectsAccess: true },
    mutationFn: (id: string) => repositories.staff.delete(id),
    onSuccess: () => invalidateOrganization(queryClient, identity.id),
  });
}

export function useSalesNetworkMember(id: string) {
  const repositories = useRepositories();
  const { identity } = useDevIdentity();
  return useQuery({
    queryKey: ["sales-network-member", id, identity.id],
    queryFn: ({ signal }) => repositories.members.getById(id, { signal }),
    enabled: Boolean(id),
  });
}

function memberByKeyQuery(repos: ReturnType<typeof useRepositories>, identityId: string, key: string) {
  return {
    queryKey: ["sales-network-member", key, identityId] as const,
    queryFn: async ({ signal }: { signal: AbortSignal }) =>
      (await repos.members.getByAaNumber(key, { signal })) ??
      repos.members.getById(key, { signal }),
  };
}

function memberAccreditationsQuery(repos: ReturnType<typeof useRepositories>, identityId: string, memberId: string) {
  return {
    queryKey: ["member-accreditations", memberId, identityId] as const,
    queryFn: ({ signal }: { signal: AbortSignal }) => repos.accreditations.listByMember(memberId, { signal }),
  };
}

/** Resolve a member by official AA number, falling back to the internal ID. */
export function useSalesNetworkMemberByKey(key: string) {
  const repositories = useRepositories();
  const { identity } = useDevIdentity();
  return useQuery({ ...memberByKeyQuery(repositories, identity.id, key), enabled: Boolean(key) });
}

export function useCreateSalesNetworkMember() {
  const repositories = useRepositories();
  const queryClient = useQueryClient();
  const { identity } = useDevIdentity();
  return useMutation({
    meta: { affectsAccess: true },
    mutationFn: (input: CreateSalesNetworkMemberInput) => repositories.members.create(input),
    onSuccess: () => {
      invalidateAudit(queryClient);
      queryClient.invalidateQueries({ queryKey: ["members", identity.id] });
      queryClient.invalidateQueries({ queryKey: ["sales-network-members", identity.id] });
      queryClient.invalidateQueries({ queryKey: ["sales-network-member"] });
      queryClient.invalidateQueries({ queryKey: ["uplines", identity.id] });
    },
  });
}

export function useTransferSalesNetworkMember() {
  const repositories = useRepositories();
  const queryClient = useQueryClient();
  const { identity } = useDevIdentity();
  return useMutation({
    meta: { affectsAccess: true },
    mutationFn: (input: { id: string; newParentId: string | null; designation?: Designation; teamName?: string | null }) =>
      repositories.members.transfer(input.id, input.newParentId, input),
    onSuccess: () => {
      invalidateAudit(queryClient);
      queryClient.invalidateQueries({ queryKey: ["members", identity.id] });
      queryClient.invalidateQueries({ queryKey: ["sales-network-members", identity.id] });
      queryClient.invalidateQueries({ queryKey: ["sales-network-member"] });
      queryClient.invalidateQueries({ queryKey: ["uplines", identity.id] });
    },
  });
}

export function useDeleteSalesNetworkMember() {
  const repositories = useRepositories();
  const queryClient = useQueryClient();
  const { identity } = useDevIdentity();
  return useMutation({
    meta: { affectsAccess: true },
    mutationFn: (id: string) => repositories.members.delete(id),
    onSuccess: () => {
      invalidateAudit(queryClient);
      invalidateOrganization(queryClient, identity.id);
      queryClient.invalidateQueries({ queryKey: ["members", identity.id] });
      queryClient.invalidateQueries({ queryKey: ["sales-network-members", identity.id] });
      queryClient.invalidateQueries({ queryKey: ["sales-network-member"] });
      queryClient.invalidateQueries({ queryKey: ["accreditations"] });
    },
  });
}

export function useChangeSalesNetworkMemberStatus() {
  const repositories = useRepositories();
  const queryClient = useQueryClient();
  const { identity } = useDevIdentity();
  return useMutation({
    meta: { affectsAccess: true },
    mutationFn: (input: { id: string; status: "active" | "inactive" | "suspended" }) =>
      repositories.members.changeStatus(input.id, input.status),
    onSuccess: () => {
      invalidateAudit(queryClient);
      queryClient.invalidateQueries({ queryKey: ["members", identity.id] });
      queryClient.invalidateQueries({ queryKey: ["sales-network-members", identity.id] });
      queryClient.invalidateQueries({ queryKey: ["sales-network-member"] });
    },
  });
}

export function useEligibleSalesNetworkParents(childDesignation: "SVD" | "SSM" | "SM" | "OST") {
  const repositories = useRepositories();
  const { identity } = useDevIdentity();
  return useQuery({
    queryKey: ["sales-network-eligible-parents", childDesignation, identity.id],
    queryFn: ({ signal }) => repositories.members.listEligibleParents(childDesignation, { signal }),
  });
}

export function useUpdateSalesNetworkMember() {
  const repositories = useRepositories();
  const queryClient = useQueryClient();
  const { identity } = useDevIdentity();
  return useMutation({
    meta: { affectsAccess: true },
    mutationFn: ({ id, ...body }: { id: string } & UpdateSalesNetworkMemberInput) =>
      repositories.members.update(id, body),
    onSuccess: () => {
      invalidateAudit(queryClient);
      queryClient.invalidateQueries({ queryKey: ["members", identity.id] });
      queryClient.invalidateQueries({ queryKey: ["sales-network-members", identity.id] });
      queryClient.invalidateQueries({ queryKey: ["sales-network-member"] });
    },
  });
}

/** Uploads a private seller profile photo; the member record is refreshed after it saves. */
export function useUploadSalesNetworkMemberAvatar() {
  const repositories = useRepositories();
  const queryClient = useQueryClient();
  const { identity } = useDevIdentity();
  return useMutation({
    // A photo changes nobody's access; only the operator's own member record is re-read like an access change.
    meta: { affectsAccess: (variables: { id: string; file: File }) => variables.id === identity.memberId },
    mutationFn: ({ id, file }: { id: string; file: File }) => repositories.members.uploadAvatar(id, file),
    onSuccess: () => {
      invalidateAudit(queryClient);
      queryClient.invalidateQueries({ queryKey: ["members", identity.id] });
      queryClient.invalidateQueries({ queryKey: ["sales-network-members", identity.id] });
      queryClient.invalidateQueries({ queryKey: ["sales-network-member"] });
    },
  });
}

/** Removes the seller profile photo reference and its private object. */
export function useDeleteSalesNetworkMemberAvatar() {
  const repositories = useRepositories();
  const queryClient = useQueryClient();
  const { identity } = useDevIdentity();
  return useMutation({
    meta: { affectsAccess: true },
    mutationFn: (id: string) => repositories.members.deleteAvatar(id),
    onSuccess: () => {
      invalidateAudit(queryClient);
      queryClient.invalidateQueries({ queryKey: ["members", identity.id] });
      queryClient.invalidateQueries({ queryKey: ["sales-network-members", identity.id] });
      queryClient.invalidateQueries({ queryKey: ["sales-network-member"] });
    },
  });
}

export function useCreateAccreditedSeller() {
  const repositories = useRepositories();
  const queryClient = useQueryClient();
  const { identity } = useDevIdentity();
  return useMutation({
    // Only a run that can change the operator's own access wipes the protected cache and reloads the session (see sellerEntryMayChangeOwnAccess).
    meta: { affectsAccess: (input: CreateAccreditedSellerInput) => sellerEntryMayChangeOwnAccess(identity, input) },
    mutationFn: (input: CreateAccreditedSellerInput) => repositories.members.createAccreditedSeller(input),
    onSuccess: (result) => {
      invalidateAudit(queryClient);
      // The lists are marked out of date but not re-read while the screen is left; the next screen that shows them reads them.
      const stale = { refetchType: "none" as const };
      queryClient.invalidateQueries({ queryKey: ["members", identity.id], ...stale });
      queryClient.invalidateQueries({ queryKey: ["sales-network-members", identity.id], ...stale });
      queryClient.invalidateQueries({ queryKey: ["sales-network-member"], ...stale });
      queryClient.invalidateQueries({ queryKey: ["accreditations", identity.id], ...stale });
      queryClient.invalidateQueries({ queryKey: ["accounts", identity.id], ...stale });
      queryClient.invalidateQueries({ queryKey: ["uplines", identity.id], ...stale });
      // The detail page opens on this seller next: start its two reads now, with the same signed-in, permission-checked requests.
      void queryClient.prefetchQuery(memberByKeyQuery(repositories, identity.id, result.aaNumber ?? result.memberId));
      void queryClient.prefetchQuery(memberAccreditationsQuery(repositories, identity.id, result.memberId));
    },
  });
}

export function useUpdateAccreditationStatus() {
  const repositories = useRepositories();
  const queryClient = useQueryClient();
  const { identity } = useDevIdentity();
  return useMutation({
    meta: { affectsAccess: true },
    mutationFn: (input: { recordId: string; requested: AccreditationStatusRequest; expectedPrevious?: AccreditationAdminStatus; reason?: string }) =>
      repositories.accreditations.updateStatus(input.recordId, input.requested, undefined, input.expectedPrevious, input.reason),
    onSuccess: () => {
      invalidateAudit(queryClient);
      queryClient.invalidateQueries({ queryKey: ["accreditations", identity.id] });
      queryClient.invalidateQueries({ queryKey: ["member-accreditations"] });
      queryClient.invalidateQueries({ queryKey: ["accreditation-record"] });
      queryClient.invalidateQueries({ queryKey: ["sales-network-eligible-parents"] });
    },
  });
}

function useAccreditationLifecycleMutation<TInput>(
  mutationFn: (recordId: string, input: TInput) => Promise<unknown>,
) {
  const queryClient = useQueryClient();
  const { identity } = useDevIdentity();
  return useMutation({
    meta: { affectsAccess: true },
    mutationFn: (input: { recordId: string; data: TInput }) => mutationFn(input.recordId, input.data),
    onSuccess: () => {
      invalidateAudit(queryClient);
      queryClient.invalidateQueries({ queryKey: ["accreditations", identity.id] });
      queryClient.invalidateQueries({ queryKey: ["member-accreditations"] });
      queryClient.invalidateQueries({ queryKey: ["accreditation-record"] });
      queryClient.invalidateQueries({ queryKey: ["sales-network-eligible-parents"] });
      queryClient.invalidateQueries({ queryKey: ["seat-vacancies"] });
    },
  });
}

export function useSuspendAccreditation() {
  const repositories = useRepositories();
  return useAccreditationLifecycleMutation<SuspendAccreditationInput>((recordId, input) => repositories.accreditations.suspend(recordId, input));
}

export function useLiftSuspension() {
  const repositories = useRepositories();
  return useAccreditationLifecycleMutation<LiftSuspensionInput>((recordId, input) => repositories.accreditations.liftSuspension(recordId, input));
}

export function useEndAccreditation() {
  const repositories = useRepositories();
  return useAccreditationLifecycleMutation<EndAccreditationInput>((recordId, input) => repositories.accreditations.end(recordId, input));
}

export function useIssuePendingAccreditation() {
  const repositories = useRepositories();
  const queryClient = useQueryClient();
  const { identity } = useDevIdentity();
  return useMutation({
    meta: { affectsAccess: true },
    mutationFn: (memberId: string) => repositories.accreditations.issuePendingAccreditation(memberId),
    onSuccess: () => {
      invalidateAudit(queryClient);
      queryClient.invalidateQueries({ queryKey: ["members", identity.id] });
      queryClient.invalidateQueries({ queryKey: ["accreditations", identity.id] });
      queryClient.invalidateQueries({ queryKey: ["member-accreditations"] });
      queryClient.invalidateQueries({ queryKey: ["accreditation-record"] });
      queryClient.invalidateQueries({ queryKey: ["sales-network-eligible-parents"] });
    },
  });
}

/** Correct the original accreditation date with a reason (doc 03); may reissue the current AA number. */
export function useCorrectAccreditationDate() {
  const repositories = useRepositories();
  const queryClient = useQueryClient();
  const { identity } = useDevIdentity();
  return useMutation({
    meta: { affectsAccess: true },
    mutationFn: (input: { recordId: string; correctedDate: string; expectedOriginalDate?: string; reason: string }) =>
      repositories.accreditations.correctDate(input.recordId, {
        correctedDate: input.correctedDate,
        expectedOriginalDate: input.expectedOriginalDate,
        reason: input.reason,
      }),
    onSuccess: () => {
      invalidateAudit(queryClient);
      queryClient.invalidateQueries({ queryKey: ["members", identity.id] });
      queryClient.invalidateQueries({ queryKey: ["sales-network-members", identity.id] });
      queryClient.invalidateQueries({ queryKey: ["sales-network-member"] });
      queryClient.invalidateQueries({ queryKey: ["accreditations", identity.id] });
      queryClient.invalidateQueries({ queryKey: ["member-accreditations"] });
      queryClient.invalidateQueries({ queryKey: ["accreditation-record"] });
    },
  });
}

/** Renew an approved seller: issues a new AA number and keeps the old one in the AA Number History (doc 03 section 5). */
export function useRenewAccreditation() {
  const repositories = useRepositories();
  const queryClient = useQueryClient();
  const { identity } = useDevIdentity();
  return useMutation({
    meta: { affectsAccess: true },
    mutationFn: (input: { recordId: string; expectedAaNumber?: string; renewalDate?: string }) =>
      repositories.accreditations.renew(input.recordId, { expectedAaNumber: input.expectedAaNumber, renewalDate: input.renewalDate }),
    onSuccess: () => {
      invalidateAudit(queryClient);
      queryClient.invalidateQueries({ queryKey: ["members", identity.id] });
      queryClient.invalidateQueries({ queryKey: ["sales-network-members", identity.id] });
      queryClient.invalidateQueries({ queryKey: ["sales-network-member"] });
      queryClient.invalidateQueries({ queryKey: ["accreditations", identity.id] });
      queryClient.invalidateQueries({ queryKey: ["member-accreditations"] });
      queryClient.invalidateQueries({ queryKey: ["accreditation-record"] });
    },
  });
}

/** Effective-dated vacant leader seats in the caller's visible scope (doc 02 section 5.1.1). */
export function useSeatVacancies() {
  const repositories = useRepositories();
  const { identity } = useDevIdentity();
  return useQuery({
    queryKey: ["seat-vacancies", identity.id],
    queryFn: ({ signal }) => repositories.members.listSeatVacancies({ signal }),
  });
}

/** Ends a vacant seat's roll-up from the fill date; the new holder is promoted or transferred first (doc 02 section 5.1.1). */
export function useFillSeatVacancy() {
  const repositories = useRepositories();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ vacancyId, ...input }: FillSeatVacancyInput & { vacancyId: string }) => repositories.members.fillSeatVacancy(vacancyId, input),
    onSuccess: () => {
      invalidateAudit(queryClient);
      queryClient.invalidateQueries({ queryKey: ["seat-vacancies"] });
    },
  });
}

export function useVerifyReferralSponsor() {
  const repositories = useRepositories();
  return useMutation({
    mutationFn: (code: string) => repositories.members.resolveReferralSponsor(code),
  });
}

export function useMemberAccreditations(memberId: string) {
  const repositories = useRepositories();
  const { identity } = useDevIdentity();
  return useQuery({ ...memberAccreditationsQuery(repositories, identity.id, memberId), enabled: Boolean(memberId) });
}

export function useAccreditationRecord(id: string) {
  const repositories = useRepositories();
  const { identity } = useDevIdentity();
  return useQuery({
    queryKey: ["accreditation-record", id, identity.id],
    queryFn: ({ signal }) => repositories.accreditations.getById(id, { signal }),
    enabled: Boolean(id),
  });
}

export function useRegistrationApplications({ enabled = true } = {}) {
  const repositories = useRepositories();
  const { identity } = useDevIdentity();
  return useQuery({
    queryKey: ["registration-applications", identity.id],
    queryFn: ({ signal }) => repositories.registrations.list({ signal }),
    enabled,
  });
}

export function useRegistrationApplication(id: string) {
  const repositories = useRepositories();
  const { identity } = useDevIdentity();
  return useQuery({
    queryKey: ["registration-application", id, identity.id],
    queryFn: ({ signal }) => repositories.registrations.getById(id, { signal }),
    enabled: Boolean(id),
  });
}

/** Public OST application (no sign-in): submit a new application. */
export function useSubmitRegistration() {
  const repositories = useRepositories();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: SubmitRegistrationRequest) => repositories.registrations.submit(input),
    onSuccess: () => {
      invalidateAudit(queryClient);
      queryClient.invalidateQueries({ queryKey: ["registration-applications"] });
    },
  });
}

/** Private correction link: what the applicant may see and correct. */
export function useRegistrationCorrection(token: string) {
  const repositories = useRepositories();
  return useQuery({
    queryKey: ["registration-correction", token],
    queryFn: ({ signal }) => repositories.registrations.getForCorrection(token, { signal }),
    enabled: Boolean(token),
  });
}

export function useResubmitRegistration(token: string) {
  const repositories = useRepositories();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (applicant: RegistrationApplicant) => repositories.registrations.resubmit(token, applicant),
    onSuccess: () => {
      invalidateAudit(queryClient);
      queryClient.invalidateQueries({ queryKey: ["registration-applications"] });
    },
  });
}

/** Office actions on an OST application: check and complete, approve, return for correction, reject. */
export function useRegistrationReview() {
  const repositories = useRepositories();
  const queryClient = useQueryClient();
  const { identity } = useDevIdentity();
  const refresh = (approved: boolean) => {
    invalidateAudit(queryClient);
    queryClient.invalidateQueries({ queryKey: ["registration-applications"] });
    queryClient.invalidateQueries({ queryKey: ["registration-application"] });
    if (approved) {
      for (const key of ["members", "sales-network-members", "accreditations", "accounts", "uplines"]) {
        queryClient.invalidateQueries({ queryKey: [key, identity.id] });
      }
      queryClient.invalidateQueries({ queryKey: ["sales-network-member"] });
    }
  };
  const registrations = repositories.registrations;
  return {
    complete: useMutation({ mutationFn: (input: { id: string; completion: RegistrationCompletion }) => registrations.complete(input.id, input.completion), onSuccess: () => refresh(false) }),
    approve: useMutation({ mutationFn: (input: { id: string; approvedStart: string }) => registrations.approve(input.id, { approvedStart: input.approvedStart }), onSuccess: () => refresh(true) }),
    returnForCorrection: useMutation({ mutationFn: (input: { id: string; reason: string }) => registrations.returnForCorrection(input.id, input.reason), onSuccess: () => refresh(false) }),
    reject: useMutation({ mutationFn: (input: { id: string; reason: string }) => registrations.reject(input.id, input.reason), onSuccess: () => refresh(false) }),
  };
}

export function useAccreditations({ enabled = true } = {}) {
  const repositories = useRepositories();
  const { identity } = useDevIdentity();
  return useQuery({
    queryKey: ["accreditations", identity.id],
    queryFn: ({ signal }) => repositories.accreditations.list({ signal }),
    enabled,
  });
}
