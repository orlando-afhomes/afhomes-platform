import { Check, FilePlus2, FileText, Pencil, RotateCcw, Trash2, X } from "lucide-react";
import { customerRecordName } from "@/modules/customers/rules";
import { canPrepareVipContract } from "@/modules/contracts/rules";
import { canReviewRegistration } from "@/modules/customers/review";
import type { Customer } from "@/modules/customers/types";
import type { RowActionItem } from "@/shared/components/modern/row-menu";

export type CustomerMenuProps = {
  itemName: string;
  /** Set when editing is allowed; the labelled Edit action itself is in `extraItems`. */
  onEdit?: () => void;
  extraItems: RowActionItem[];
  onDelete?: () => void | Promise<unknown>;
  /** "Discard Draft" or "Delete Permanently", the same words on the row menu and the detail page. */
  deleteLabel: string;
  deleteTitle?: string;
  deleteDescription?: string;
  deleteDisabledReason?: string | null;
};

/**
 * Plain booleans the page already computes from `useOperation` and the record.
 * `ownRecord` is `!customer.restricted`. The customer may have several contracts.
 */
export type CustomerMenuPerms = {
  canManage: boolean;
  canDraft: boolean;
  /** The module's Delete box; discarding a draft is the Customers safe delete. */
  canDelete: boolean;
  canApprove: boolean;
  canPrepare: boolean;
  ownRecord: boolean;
  /** Any contract (also a cancelled one) points to this customer; a rejected application with one cannot be deleted. */
  hasContract?: boolean;
  /** `data.purge` (Super Administrator): permanent delete of the customer and every linked record. */
  canPurge?: boolean;
};

/** Callbacks wired by the page; the bundle only plugs them into the gated slots. */
export type CustomerMenuCallbacks = {
  onEdit?: () => void;
  onDiscard?: () => void | Promise<unknown>;
  /** Permanent delete of a rejected application (Administrator and Super Administrator). */
  onDeleteRejected?: () => void | Promise<unknown>;
  onApprove?: () => void;
  onSendBack?: () => void;
  onReject?: () => void;
  /** Wired when the current purchase is still a draft or returned. */
  onContinueContract?: () => void;
  /** Wired when the current purchase exists and is past editing. */
  onOpenContract?: () => void;
  /** First purchase. */
  onPrepare?: () => void;
  /** A further, separate purchase (the customer already has one). */
  onNewPurchase?: () => void;
  onPurge?: () => void;
};

const DELETE_DESCRIPTION = "Only drafts can be discarded. Submitted, approved and sent back customers are never deleted.";
const CONTRACT_ATTACHED_REASON = "This application has a contract attached, so it cannot be deleted. Sales, receipts and memberships are never removed with a customer.";
const DELETE_REJECTED_DESCRIPTION = "This permanently deletes the application, the personal details and the ID images. It cannot be undone. The audit history keeps a record that it was deleted.";

/**
 * Single source for the customer actions, in one order and with one set of labels, shown by both the directory row menu
 * and the detail-page header (owner rule, 2026-12-14: the two always match). The row opens the record, so there is no "view"
 * item. Pure: no hooks, no JSX. Edit needs ownership plus manage (or draft plus draft right) and never applies to rejected
 * records; review needs the approve right on a submitted registration; contract actions need the prepare right on the
 * customer's own record; discard needs ownership of a draft and the Delete box; permanent delete needs `data.purge`.
 * The delete slot (Discard Draft / Delete Permanently) stays on `onDelete` so its confirmation keeps working.
 */
export function buildCustomerMenuProps(
  customer: Pick<Customer, "displayName" | "status">,
  perms: CustomerMenuPerms,
  cb: CustomerMenuCallbacks,
): CustomerMenuProps {
  const itemName = customerRecordName(customer);
  const isDraft = customer.status === "draft";
  const canEdit = perms.ownRecord && (perms.canManage || (perms.canDraft && isDraft)) && customer.status !== "rejected";
  const canDiscard = perms.ownRecord && isDraft && perms.canDelete;
  const rejectedDeletable = perms.ownRecord && perms.canApprove && customer.status === "rejected";
  // A rejected application with a contract attached cannot be deleted; Delete stays visible and explains why.
  const canDeleteRejected = rejectedDeletable && !perms.hasContract;
  const onDelete = canDeleteRejected ? cb.onDeleteRejected : canDiscard ? cb.onDiscard : undefined;

  const review = perms.canApprove && canReviewRegistration(customer.status);
  const contracts = perms.canPrepare && perms.ownRecord;
  const fixFirst = isDraft || customer.status === "sent_back";
  const editItem: RowActionItem | null = canEdit && cb.onEdit
    ? { key: "edit", label: isDraft ? "Edit Draft" : customer.status === "sent_back" ? "Fix And Resubmit" : "Correct Data", variant: fixFirst ? "teal" : "orange", icon: Pencil, onClick: cb.onEdit }
    : null;
  const purchase = contracts && canPrepareVipContract(customer.status)
    ? perms.hasContract
      ? cb.onNewPurchase && { key: "new-purchase", label: "New Purchase", variant: "violet", icon: FilePlus2, onClick: cb.onNewPurchase }
      : cb.onPrepare && { key: "prepare-contract", label: "Prepare Contract", icon: FilePlus2, onClick: cb.onPrepare }
    : null;

  // Keep the next steps first and destructive actions at the end.
  const extraItems = [
    contracts && cb.onContinueContract && { key: "continue-contract", label: "Continue Contract", icon: FileText, onClick: cb.onContinueContract },
    contracts && cb.onOpenContract && { key: "open-contract", label: "Open Contract", tone: "info", icon: FileText, onClick: cb.onOpenContract },
    review && cb.onApprove && { key: "approve", label: "Approve", tone: "success", icon: Check, onClick: cb.onApprove },
    review && cb.onSendBack && { key: "send-back", label: "Send Back", tone: "warning", icon: RotateCcw, onClick: cb.onSendBack },
    fixFirst && editItem,
    purchase,
    !fixFirst && editItem,
    review && cb.onReject && { key: "reject", label: "Reject", variant: "gray", icon: X, onClick: cb.onReject },
    perms.canPurge && cb.onPurge && { key: "purge", label: "Permanent Delete", variant: "burgundy", icon: Trash2, onClick: cb.onPurge },
  ].filter((item): item is RowActionItem => Boolean(item));

  return {
    itemName,
    onEdit: editItem ? cb.onEdit : undefined,
    extraItems,
    onDelete,
    deleteLabel: rejectedDeletable ? "Delete Permanently" : "Discard Draft",
    deleteDisabledReason: rejectedDeletable && perms.hasContract && cb.onDeleteRejected ? CONTRACT_ATTACHED_REASON : null,
    deleteTitle: canDeleteRejected ? `Permanently delete ${itemName}?` : `Discard the draft for ${itemName}?`,
    deleteDescription: canDeleteRejected ? DELETE_REJECTED_DESCRIPTION : DELETE_DESCRIPTION,
  };
}
