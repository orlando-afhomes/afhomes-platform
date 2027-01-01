import { ArrowLeftRight, BadgeCheck, Ban, CircleCheck, CircleX, Clock, KeyRound, Pencil, Power, RefreshCw, Trash2, UserMinus } from "lucide-react";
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
  /** The seller has a sign-in and the person may request its password reset. */
  canResetPassword?: boolean;
  /** Current status of an editable (Pending or Accredited) record; omit or null when the status cannot be changed here. */
  accreditationEditable?: "pending" | "active" | null;
};

/** Callbacks wired by the page; the bundle only plugs them into the gated slots. */
export type MemberMenuCallbacks = {
  onEdit?: () => void;
  onTransfer?: () => void;
  onChangeStatus?: () => void;
  onResetPassword?: () => void;
  onSetAccreditation?: () => void;
  onRenew?: () => void;
  onAccreditationChange?: (requested: "pending" | "active" | "cancel") => void;
  onDelete?: () => void;
  onDeletePermanently?: () => void;
};

export function memberDeleteBlock(member: OrgMember, members: readonly OrgMember[], actorMemberId: string | null | undefined) {
  if (actorMemberId === member.id) return "You cannot remove your own seller record.";
  if (members.some((item) => item.parentId === member.id)) return "Move this seller's team first, then remove this seller.";
  return null;
}

export function memberDeleteConfirmation(member: OrgMember, action: ConfirmRunInput["action"]): ConfirmRunInput {
  return {
    title: `Remove ${member.displayName}?`,
    description: `Remove ${member.displayName} from the system. Past sales and pay records keep their name.`,
    confirmText: "Remove Member", danger: true, tone: "destructive", action,
    successTitle: "Seller removed.", successDescription: `${member.displayName} has been removed from the system.`,
    errorTitle: "Remove failed.",
  };
}

export function memberRenewalConfirmation(record: AccreditationRecord, memberName: string) {
  return `Renew the accreditation of ${memberName} today? A new accreditation number is issued for this month and is valid for one year from today. The current number ${record.aaNumber} is kept in the Accreditation Number History, and all sales, team and referrer links carry over.`;
}

/** Transfer target label mirrors the members table: an OST moves to IST, anything else moves to OST. */
export function transferLabelFor(designation: Designation): string {
  return designation === "OST" ? "Make IST" : "Make OST";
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
  // No two items of one menu share a color (owner decision, 2026-12-29). Only the delete that cannot be undone is red.
  const extraItems: RowActionItem[] = [];
  const push = (group: string, item: RowActionItem) => extraItems.push({ ...item, group });
  if (perms.canManage && cb.onEdit) push("Member", { key: "edit", label: "Edit", variant: "info", icon: Pencil, onClick: cb.onEdit });
  if (perms.canTransfer && member.designation !== "SVD" && cb.onTransfer) {
    push("Member", { key: "transfer", label: transferLabelFor(member.designation), variant: "teal", icon: ArrowLeftRight, onClick: cb.onTransfer });
  }
  if ((member.status === "active" ? perms.canChangeStatus : perms.canReactivate) && cb.onChangeStatus) {
    push("Member", member.status === "active"
      ? { key: "deactivate", label: "Deactivate", variant: "gray", icon: Ban, onClick: cb.onChangeStatus }
      : { key: "reactivate", label: "Reactivate", variant: "success", icon: Power, onClick: cb.onChangeStatus });
  }
  if (perms.canResetPassword && cb.onResetPassword) push("Member", { key: "reset-password", label: "Reset Password", variant: "indigo", icon: KeyRound, onClick: cb.onResetPassword });

  // Set, Renew and Mark Accredited never appear together, so they share one color.
  if (perms.canEditAccreditation && perms.accreditationNone && cb.onSetAccreditation) {
    push("Accreditation", { key: "set-accreditation", label: "Set Accreditation", variant: "rose", icon: BadgeCheck, onClick: cb.onSetAccreditation });
  }
  if (perms.canRenew && perms.renewalAllowed && cb.onRenew) {
    push("Accreditation", { key: "renew-accreditation", label: "Renew Accreditation", variant: "rose", icon: RefreshCw, onClick: cb.onRenew });
  }
  const current = perms.accreditationEditable;
  const change = perms.canEditAccreditation ? cb.onAccreditationChange : undefined;
  if (current === "pending" && change) push("Accreditation", { key: "accreditation-accredit", label: "Mark Accredited", variant: "rose", icon: CircleCheck, onClick: () => change("active") });
  if (current === "active" && change) push("Accreditation", { key: "accreditation-revert", label: "Set Pending", variant: "warning", icon: Clock, onClick: () => change("pending") });
  if (current && change) push("Accreditation", { key: "accreditation-cancel", label: "Cancel Accreditation", variant: "violet", icon: CircleX, onClick: () => change("cancel") });

  if (perms.canDelete && cb.onDelete) push("Remove", { key: "delete", label: "Remove Member", description: "Keeps past sales and pay", variant: "orange", icon: UserMinus, onClick: cb.onDelete });
  if (perms.canPurge && cb.onDeletePermanently) push("Remove", { key: "purge", label: "Delete Forever", description: "Erases linked records too", variant: "destructive", icon: Trash2, onClick: cb.onDeletePermanently });

  return { itemName: member.displayName, extraItems };
}
