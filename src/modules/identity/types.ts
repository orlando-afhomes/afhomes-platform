import type { Designation } from "@/modules/organization/types";

// Canonical sales roles (doc 02 §2.1): SVD/SSM/SM designations are
// automatically IST members; OST stands alone. No standalone "ist" role.
export type DevRole =
  | "super_admin"
  | "admin"
  | "finance"
  | "hr"
  | "clerk"
  /** Prototype-only GSD counter identity; grants QR scan and Promo Points use only. */
  | "gsd"
  | "svd"
  | "ssm"
  | "sm"
  | "ost";

export type AccountStatus = "active" | "inactive" | "suspended";

export type CustomRoleAccess = { id: string; name?: string; status: string; grants: readonly string[] };

export type DevIdentity = {
  id: string;
  displayName: string;
  roles: DevRole[];
  designation?: Designation;
  memberId: string | null;
  branchId: string | null;
  status: AccountStatus;
  /** Optional link to a staff record for profile and UI presentation. */
  staffId?: string | null;
  roleAssignments?: Array<{ role: DevRole; status: "active" | "inactive" | "archived" }>;
  /**
   * Saved built-in role grids (`crud:` boxes and `op:` permissions), read with the
   * account. A missing role key means the code day-one defaults apply.
   */
  roleAccess?: Partial<Record<DevRole, readonly string[]>> | null;
  /** True when the saved role grids could not be loaded; non-Super accounts then receive no access. */
  roleAccessUnavailable?: boolean;
  /** Directly assigned custom roles; only active roles contribute their saved grants. */
  customRoles?: readonly CustomRoleAccess[] | null;
};

export type Scope = "own" | "team" | "all";
