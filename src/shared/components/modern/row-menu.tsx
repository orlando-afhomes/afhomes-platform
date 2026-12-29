"use client";

import { createElement, useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { MoreHorizontal, Pencil, Trash2, type LucideIcon } from "lucide-react";
import { Button, type ActionVariant } from "@/shared/ui/button";
import { Spinner } from "@/shared/ui/spinner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";
import { ConfirmDialog, NoticeDialog } from "./confirm-dialog";
import { notify } from "./app-toaster";
import { MENU_GROUP_WIDTH, MenuGroups, MenuItemText, groupedItemClass, type MenuGroupProps } from "./menu-groups";
import { arrangeMenu } from "./menu-arrange";

export type RowActionTone = "default" | "danger" | "warning" | "success" | "info";

const UNAVAILABLE = "delete-unavailable";

export type RowActionItem = MenuGroupProps & {
  key: string;
  label: string;
  /** Colors the item: danger red, warning amber, success green, info blue. */
  tone?: RowActionTone;
  variant?: ActionVariant;
  /** Required: every menu item shows its own icon. */
  icon: LucideIcon;
  /** Same as `tone: "danger"`; kept for existing callers. */
  danger?: boolean;
  /** Blocks the action, for example while the same mutation is still running. */
  disabled?: boolean;
  /** Shows a spinner in place of the icon while this action is running. */
  loading?: boolean;
  onClick: () => void;
};

/**
 * Row action menu for migrated directory tables (Base UI Menu). Same contract
 * as the legacy menu: Edit, policy-filtered extra items,
 * and Delete.
 * Delete always asks for confirmation (AlertDialog), then reports through a
 * toast. When Delete is not allowed, `deleteDisabledReason` keeps it visible:
 * it is keyboard-focusable, announced as "Delete (unavailable)", never runs a
 * mutation, explains itself in visible text and in a notice, and focus returns
 * to the row trigger afterwards. The 44px trigger meets the mobile touch goal.
 */
export function RowActionsMenu({
  itemName,
  onEdit,
  extraItems = [],
  onDelete,
  deleteDisabledReason,
  deleteTitle,
  deleteDescription,
  deleteLabel = "Delete",
  deleteSuccess,
  onOpen,
}: {
  itemName: string;
  /** Runs when the three-dot menu opens; a record's unread badge clears here (owner decision, 2026-12-13). */
  onOpen?: () => void;
  onEdit?: () => void;
  extraItems?: RowActionItem[];
  onDelete?: () => void | Promise<unknown>;
  deleteDisabledReason?: string | null;
  deleteTitle?: string;
  deleteDescription?: string;
  /** Menu and confirm button text, for actions that archive instead of erasing (e.g. "Archive"). */
  deleteLabel?: string;
  /** Toast text after a successful delete; defaults to "<name> deleted successfully." */
  deleteSuccess?: string;
}) {
  const triggerId = useId();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const dialogWasOpen = useRef(false);
  const dialogOpen = confirmOpen || noticeOpen;

  // Base UI returns focus to the element that opened a dialog, but that was a
  // menu item, which unmounts on close. Once the dialog is gone, focus goes to
  // the row trigger.
  useEffect(() => {
    if (dialogOpen) {
      dialogWasOpen.current = true;
      return;
    }
    if (!dialogWasOpen.current) return;
    dialogWasOpen.current = false;
    // Base UI keeps the dialog mounted (and moves focus) through its close
    // transition, then restores focus to the detached menu item. Wait until the
    // dialog is really gone before focusing, retrying a few frames if needed.
    let frame = 0;
    let waited = 0;
    let attempts = 0;
    const tryFocus = () => {
      if (document.querySelector("[role='alertdialog']") && waited < 90) {
        waited += 1;
        frame = requestAnimationFrame(tryFocus);
        return;
      }
      const trigger = document.getElementById(triggerId);
      trigger?.focus();
      attempts += 1;
      if (trigger && document.activeElement !== trigger && attempts < 10) frame = requestAnimationFrame(tryFocus);
    };
    frame = requestAnimationFrame(tryFocus);
    return () => cancelAnimationFrame(frame);
  }, [dialogOpen, triggerId]);

  const items = arrangeMenu<RowActionItem>([
    ...(onEdit ? [{ key: "edit", label: "Edit", icon: Pencil, onClick: onEdit }] : []),
    ...extraItems,
    ...(onDelete ? [{ key: "delete", label: deleteLabel, tone: "danger" as const, icon: Trash2, onClick: () => setConfirmOpen(true) }]
      // The reason is not printed in the menu; choosing Delete explains it in a pop-up.
      : deleteDisabledReason ? [{ key: UNAVAILABLE, label: deleteLabel, tone: "danger" as const, icon: Trash2, onClick: () => setNoticeOpen(true) }] : []),
  ]);
  if (items.length === 0) return null;

  const runDelete = async () => {
    if (!onDelete) return;
    setPending(true);
    try {
      await onDelete();
      setConfirmOpen(false);
      toast.success(deleteSuccess ?? `${itemName} deleted successfully.`);
    } catch (error) {
      setConfirmOpen(false);
      notify.actionError(error, "Delete failed.");
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="tw:flex tw:justify-end">
      <DropdownMenu onOpenChange={(open) => { if (open) onOpen?.(); }}>
        <DropdownMenuTrigger
          render={
            <Button
              id={triggerId}
              variant="outline"
              size="icon-sm"
              aria-label={`Actions for ${itemName}`}
              className="tw:size-11 tw:rounded-lg tw:border-transparent tw:bg-transparent tw:shadow-none tw:hover:border-primary/20 tw:hover:bg-(--color-brand-soft) tw:aria-expanded:border-primary/20 tw:aria-expanded:bg-(--color-brand-soft) tw:sm:size-8"
            />
          }
        >
          <MoreHorizontal aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className={MENU_GROUP_WIDTH}>
          <MenuGroups items={items}>
            {(item) => (
              <DropdownMenuItem key={item.key} disabled={item.disabled} aria-busy={item.loading || undefined} onClick={item.onClick} className={groupedItemClass(item.variant)}>
                {item.loading ? <Spinner aria-hidden="true" /> : createElement(item.icon, { "aria-hidden": true })}
                <MenuItemText label={item.label} description={item.description} variant={item.variant} />
                {item.key === UNAVAILABLE ? <>{" "}<span className="tw:sr-only">(unavailable)</span></> : null}
              </DropdownMenuItem>
            )}
          </MenuGroups>
        </DropdownMenuContent>
      </DropdownMenu>
      {onDelete ? (
        <ConfirmDialog
          open={confirmOpen}
          title={deleteTitle ?? `Delete ${itemName}?`}
          description={deleteDescription ?? "This action cannot be undone."}
          confirmText={deleteLabel}
          danger
          tone="destructive"
          pending={pending}
          onConfirm={() => void runDelete()}
          onClose={() => setConfirmOpen(false)}
        />
      ) : null}
      {deleteDisabledReason ? (
        <NoticeDialog
          open={noticeOpen}
          title="Deletion unavailable"
          description={deleteDisabledReason}
          onClose={() => setNoticeOpen(false)}
        />
      ) : null}
    </div>
  );
}

