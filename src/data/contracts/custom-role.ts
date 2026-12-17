import type { MockAsyncOptions } from "@/data/contracts/async-options";

export type CustomRoleStatus = "active" | "deactivated";

/** A user-created role assigned directly to accounts through `RoleAssignment.role = custom:<id>`. */
export type CustomRole = {
  id: string;
  name: string;
  grants: string[];
  status: CustomRoleStatus;
  version: number;
  createdAt: string;
  /** True when a delegated editor's access change is waiting for Super Administrator approval. */
  pendingApproval?: boolean;
  pendingRequest?: { id: string; status: "pending" } | null;
  /** Active assignments across accounts. */
  assignedCount: number;
  /** Whether the acting account may open and edit this role's access grid. */
  editable: boolean;
};

/** A delegated change to a custom role definition, stored in RoleAccessRequest with targetType "custom". */
export type CustomRoleRequestView = {
  id: string;
  targetType: "custom";
  targetId: string;
  label: string;
  proposedGrants: string[];
  currentGrants: string[];
  baseVersion: number;
  status: "pending" | "approved" | "rejected";
  requestedById: string;
  requestedByName: string;
  requestedAt: string;
  decidedById: string | null;
  decidedAt: string | null;
};

export type CustomRoleCatalog = {
  roles: CustomRole[];
  requests: CustomRoleRequestView[];
};

export interface CustomRoleRepository {
  list(options?: MockAsyncOptions): Promise<CustomRoleCatalog>;
  create(input: { name: string; grants: string[]; status?: CustomRoleStatus }, options?: MockAsyncOptions): Promise<CustomRole>;
  update(
    id: string,
    input: { name?: string; grants?: string[]; status?: CustomRoleStatus; version: number; confirmNoHolder?: boolean },
    options?: MockAsyncOptions,
  ): Promise<CustomRole>;
  delete(id: string, options?: MockAsyncOptions): Promise<void>;
  decideRequest(id: string, decision: "approve" | "reject"): Promise<CustomRoleRequestView>;
}
