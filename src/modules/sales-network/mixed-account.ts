const SALES_ROLES = new Set(["gsd", "svd", "ssm", "sm", "ost"]);

export type OfficeAccessInput = {
  roleIds: readonly string[];
  staffStatus?: string | null;
  departmentRoleStatus?: string | null;
  departmentStatus?: string | null;
  departmentModuleIds?: readonly string[] | null;
};

/** A login keeps office access through a non-sales system role or an active department role. */
export function hasOfficeAccess(input: OfficeAccessInput): boolean {
  if (input.roleIds.some((role) => !SALES_ROLES.has(role))) return true;
  return input.staffStatus === "active"
    && input.departmentRoleStatus === "active"
    && input.departmentStatus === "active"
    && (input.departmentModuleIds?.length ?? 0) > 0;
}
