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

export type DevIdentity = {
  id: string;
  displayName: string;
  roles: DevRole[];
  designation?: Designation;
  memberId: string | null;
  branchId: string | null;
  status: AccountStatus;
  /** Optional link to a staff record for department-role module grants. */
  staffId?: string | null;
  /** Delegable module grants from the linked department role, only while staff, role and department are active. */
  departmentRoleModuleIds?: readonly string[] | null;
  /** Code of the active staff department when it matches the active role's department. */
  activeDepartmentRoleCode?: string | null;
  roleAssignments?: Array<{ role: DevRole; status: "active" | "inactive" | "archived" }>;
  /**
   * Saved built-in role grids (`crud:` boxes and `op:` permissions), read with the
   * account. A missing role key means the code day-one defaults apply.
   */
  roleAccess?: Partial<Record<DevRole, readonly string[]>> | null;
};

export type Scope = "own" | "team" | "all";
