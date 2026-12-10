import type { MockAsyncOptions } from "@/data/contracts/async-options";
import type { AdminOperation, SpecialPermissionGroup } from "@/modules/identity/permissions";
import type { DevRole } from "@/modules/identity/types";

export type BuiltInRoleAccess = {
  role: DevRole;
  label: string;
  locked: boolean;
  editable: boolean;
  saved: boolean;
  version: number;
  grants: string[];
  defaults: string[];
};

export type BuiltInRoleAccessList = {
  roles: BuiltInRoleAccess[];
  specials: ReadonlyArray<SpecialPermissionGroup>;
  ruleRequired: readonly AdminOperation[];
};

export interface RoleAccessRepository {
  list(options?: MockAsyncOptions): Promise<BuiltInRoleAccessList>;
  save(
    role: DevRole,
    input: { grants: string[]; version: number; confirmNoHolder?: boolean },
  ): Promise<BuiltInRoleAccess>;
}
