const SALES_ROLES = new Set(["gsd", "svd", "ssm", "sm", "ost"]);

export type OfficeAccessInput = {
  roleIds: readonly string[];
  activeCustomRole?: boolean;
};

/** A login keeps office access through a non-sales System role or an active assigned Custom role. */
export function hasOfficeAccess(input: OfficeAccessInput): boolean {
  if (input.activeCustomRole) return true;
  return input.roleIds.some((role) => !role.startsWith("custom:") && !SALES_ROLES.has(role));
}
