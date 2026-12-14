import { ArrowLeftRight, BadgeCheck, Ban, CircleCheck, CircleX, Pencil, Power, RefreshCw, Trash2, Undo2 } from "lucide-react";
import { getCurrentAccreditationRecord } from "@/modules/accreditation/eligibility";
import { isRenewalAllowed, manilaToday } from "@/modules/accreditation/dates";
import type { AccreditationRecord } from "@/modules/accreditation/types";
import type { Designation, OrgMember } from "@/modules/organization/types";
import type { RowActionItem } from "@/shared/components/modern/row-menu";
import type { ConfirmRunInput } from "@/shared/components/modern/use-confirm";

export type MemberMenuProps = {
  itemName: string;
  extraItems: RowActionItem[];
};

/**
 * Plain booleans the page already computes from the identity and the record.
 * `accreditationNone` is `resolveAccreditationDisplay(records).kind === "none"`;
 * `renewalAllowed` is the `open` flag from `resolveRenewTarget(records)`.
 */
export type MemberMenuPerms = {
  canManage: boolean;
  canTransfer: boolean;
  canChangeStatus: boolean;
  canReactivate: boolean;
  canEditAccreditation: boolean;
  canRenew: boolean;
  accreditationNone: boolean;
  renewalAllowed: boolean;
  canDelete: boolean;
  canPurge: boolean;
  /** Current status of an editable (Pending or Accredited) record; omit or null when the status cannot be changed here. */
  accreditationEditable?: "pending" | "active" | null;
};

/** Callbacks wired by the page; the bundle only plugs them into the gated slots. */
export type MemberMenuCallbacks = {
  onEdit?: () => void;
  onTransfer?: () => void;
  onChangeStatus?: () => void;
  onSetAccreditation?: () => void;
  onRenew?: () => void;
  onAccreditationChange?: (requested: "pending" | "active" | "cancel") => void;
  onDelete?: () => void;
  onDeletePermanently?: () => void;
};

export function memberDeleteBlock(member: OrgMember, members: readonly OrgMember[], actorMemberId: string | null | undefined) {
  if (actorMemberId === member.id) return "You cannot delete your own seller record.";
  if (members.some((item) => item.parentId === member.id)) return "Move this seller's team first (Transfer), then delete.";
  return null;
}

export function memberDeleteConfirmation(member: OrgMember, action: ConfirmRunInput["action"]): ConfirmRunInput {
  return {
    title: `Delete ${member.displayName}?`,
    description: `Remove ${member.displayName} from the system. Past sales and pay records keep their name.`,
    confirmText: "Delete", danger: true, tone: "destructive", action,
    successTitle: "Seller deleted.", successDescription: `${member.displayName} has been removed from the system.`,
    errorTitle: "Delete failed.",
  };
}

export function memberRenewalConfirmation(record: AccreditationRecord, memberName: string) {
  return `Renew the accreditation of ${memberName} today? A new accreditation number is issued for this month and is valid for one year from today. The current number ${record.aaNumber} is kept in the Accreditation Number History, and all sales, team and referrer links carry over.`;
}

/** Transfer target label mirrors the members table: an OST moves to IST, anything else moves to OST. */
export function transferLabelFor(designation: Designation): string {
  return designation === "OST" ? "Transfer to Internal Seller (IST)" : "Transfer to Outsourced Seller (OST)";
}

/**
 * Renewal availability mirroring AccreditationRenewAction's record gate
 * (doc 03 section 5.2.2: leavers and unapproved records are never renewed)
 * plus the canonical `isRenewalAllowed` timing rule. Pages pass the `open`
 * flag into `buildMemberMenuProps` as `renewalAllowed` so the rule logic is
 * not duplicated in each caller.
 */
export function resolveRenewTarget(
  records: readonly AccreditationRecord[] | undefined,
  today: string = manilaToday(),
): { record: AccreditationRecord | null; open: boolean } {
  const record = getCurrentAccreditationRecord(records ?? []);
  if (!record || record.adminStatus !== "active" || record.endDate || !record.aaNumber || !record.expiryDate) {
    return { record: null, open: false };
  }
  return { record, open: isRenewalAllowed(record.expiryDate, today) };
}

/**
 * Single source for the member action set shared by the members table menu
 * and the member detail-page header. Pure: no hooks, no JSX.
 */
export function buildMemberMenuProps(
  member: Pick<OrgMember, "displayName" | "designation" | "status">,
  perms: MemberMenuPerms,
  cb: MemberMenuCallbacks,
): MemberMenuProps {
  const extraItems: RowActionItem[] = [];
  if (perms.canManage && cb.onEdit) {
    extraItems.push({ key: "edit", label: "Edit", icon: Pencil, tone: "warning", variant: "warning", onClick: cb.onEdit });
  }
  if ((member.status === "active" ? perms.canChangeStatus : perms.canReactivate) && cb.onChangeStatus) {
    const reactivate = member.status !== "active";
    extraItems.push({
      key: reactivate ? "reactivate" : "deactivate",
      label: reactivate ? "Reactivate" : "Deactivate",
      // Each risky action keeps its own color: Deactivate gray, Revert Pending yellow, Cancel Accreditation orange, Delete red.
      ...(reactivate ? { tone: "success" as const } : { variant: "gray" as const }),
      icon: reactivate ? Power : Ban,
      onClick: cb.onChangeStatus,
    });
  }
  if (perms.canEditAccreditation && perms.accreditationNone && cb.onSetAccreditation) {
    extraItems.push({ key: "set-accreditation", label: "Set Accreditation", icon: BadgeCheck, onClick: cb.onSetAccreditation });
  }
  if (perms.canRenew && perms.renewalAllowed && cb.onRenew) {
    extraItems.push({ key: "renew-accreditation", label: "Renew Accreditation", icon: RefreshCw, onClick: cb.onRenew });
  }

  const current = perms.accreditationEditable;
  const change = perms.canEditAccreditation ? cb.onAccreditationChange : undefined;
  if (current === "pending" && change) extraItems.push({ key: "accreditation-accredit", label: "Mark Accredited", variant: "success", icon: CircleCheck, onClick: () => change("active") });
  if (perms.canTransfer && member.designation !== "SVD" && cb.onTransfer) {
    extraItems.push({ key: "transfer", label: transferLabelFor(member.designation), variant: "warning", icon: ArrowLeftRight, onClick: cb.onTransfer });
  }
  if (current === "active" && change) extraItems.push({ key: "accreditation-revert", label: "Revert Pending", variant: "warning", icon: Undo2, onClick: () => change("pending") });
  if (current && change) extraItems.push({ key: "accreditation-cancel", label: "Cancel Accreditation", variant: "orange", icon: CircleX, onClick: () => change("cancel") });
  if (perms.canDelete && cb.onDelete) extraItems.push({ key: "delete", label: "Delete", tone: "danger", variant: "destructive", icon: Trash2, onClick: cb.onDelete });
  if (perms.canPurge && cb.onDeletePermanently) extraItems.push({ key: "purge", label: "Delete Permanently", tone: "danger", variant: "destructive", icon: Trash2, onClick: cb.onDeletePermanently });

  return { itemName: member.displayName, extraItems };
}
