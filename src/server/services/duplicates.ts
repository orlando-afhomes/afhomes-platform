import "server-only";
import { findDuplicates, type DuplicateInput, type DuplicateResult } from "@/modules/customers/duplicates";
import { hasOperationPermission } from "@/modules/identity/permissions";
import { ApiError } from "@/server/api/errors";
import type { Actor } from "@/server/auth/actor";
import { notFound } from "./common";
import { visibleCustomerList } from "./customers";

/** Only among customers this person may already open, so the answer never reveals another team's customer. */
export async function checkDuplicates(actor: Actor, input: DuplicateInput): Promise<DuplicateResult> {
  if (!hasOperationPermission(actor.identity, "customers.manage") && !hasOperationPermission(actor.identity, "customers.approve")) {
    throw new ApiError(403, "forbidden", "You do not have permission to check for duplicate customers.");
  }
  const customers = (await visibleCustomerList(actor)) ?? [];
  const saved = input.customerId ? customers.find((item) => item.id === input.customerId) : undefined;
  if (input.customerId && !saved) throw notFound("Customer");
  return findDuplicates(input.fields ?? saved ?? {}, customers, input.customerId);
}
