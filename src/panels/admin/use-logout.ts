"use client";

import { createElement, useState, type ReactElement } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useDevIdentity } from "@/shared/providers/identity-provider";
import { ConfirmDialog } from "@/shared/components/modern/confirm-dialog";

/**
 * Shared sign-out flow: confirm, drop permission-scoped query data, leave for
 * login. Render `dialog` once next to the control that calls `logout`.
 */
export function useLogout(): { logout: () => void; dialog: ReactElement } {
  const queryClient = useQueryClient();
  const { signOut } = useDevIdentity();
  const [open, setOpen] = useState(false);

  const dialog = createElement(ConfirmDialog, {
    open,
    title: "Log out?",
    description: "You will be signed out of the admin console.",
    tone: "destructive",
    confirmText: "Log out",
    onConfirm: () => {
      setOpen(false);
      queryClient.clear();
      // The admin auth gate sees the signed-out status and sends the person to the right login page.
      signOut();
    },
    onClose: () => setOpen(false),
  });

  return { logout: () => setOpen(true), dialog };
}
