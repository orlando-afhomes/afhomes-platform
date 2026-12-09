import type { AccreditationAdminStatus } from "@/modules/accreditation/types";
import type { AccreditationStatusRequest } from "@/data/contracts/accreditation-repository";

export type AccreditationTransitionCheck = { ok: true } | { ok: false; message: string };

// Owner-approved transition matrix. Cancelled reactivation and Expired as a
// manual administrative state remain unauthorized. Suspended/Revoked records
// are never transitioned by this operation.
export function canTransitionAccreditationStatus(
  current: AccreditationAdminStatus,
  requested: AccreditationStatusRequest,
): AccreditationTransitionCheck {
  if (requested === "expired") {
    return { ok: false, message: "Expiry is derived from official dates; selecting Expired cannot change this record." };
  }
  if (requested === "pending") {
    if (current === "pending") return { ok: false, message: "Accreditation is already Pending." };
    if (current === "active") return { ok: true };
    return { ok: false, message: `Accreditation with status ${current} cannot return to Pending through this operation.` };
  }
  if (requested === "active") {
    if (current === "active") return { ok: false, message: "Accreditation is already Accredited." };
    if (current === "pending") return { ok: true };
    return { ok: false, message: `Accreditation with status ${current} cannot be approved through this operation.` };
  }
  if (current === "cancelled") return { ok: false, message: "Accreditation is already Cancelled." };
  if (current === "pending" || current === "active") return { ok: true };
  return { ok: false, message: `Accreditation with status ${current} cannot be cancelled through this operation.` };
}

// Downgrades and cancellations require a recorded reason; the initial
// Pending → Accredited approval does not.
export function transitionRequiresReason(current: AccreditationAdminStatus, requested: AccreditationStatusRequest): boolean {
  return !(current === "pending" && requested === "active");
}

/**
 * Rights lifecycle actions (owner decisions, 2026-12-08). These are separate
 * from the Pending/Accredited/Cancelled status request above: suspension and
 * ending are changes to an approved seller record, never a re-approval.
 */
export type AccreditationLifecycleAction = "suspend" | "lift_suspension" | "end";

export function canRunAccreditationLifecycle(
  current: AccreditationAdminStatus,
  action: AccreditationLifecycleAction,
): AccreditationTransitionCheck {
  if (action === "suspend") {
    return current === "active"
      ? { ok: true }
      : { ok: false, message: `Accreditation with status ${current} cannot be suspended.` };
  }
  if (action === "lift_suspension") {
    return current === "suspended"
      ? { ok: true }
      : { ok: false, message: `Accreditation with status ${current} has no open suspension to lift.` };
  }
  return current === "active" || current === "suspended"
    ? { ok: true }
    : { ok: false, message: `Accreditation with status ${current} cannot be ended.` };
}
