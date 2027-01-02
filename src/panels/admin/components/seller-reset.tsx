"use client";

import { useCallback, useState, type ReactElement } from "react";
import type { OrgMember } from "@/modules/organization/types";
import { useAccessSnapshot } from "@/data/access-snapshot";
import { useRequestPasswordReset } from "@/data/queries";
import { useDevIdentity } from "@/shared/providers/identity-provider";
import { NoticeDialog } from "@/shared/components/modern/confirm-dialog";
import type { ConfirmRunInput } from "@/shared/components/modern/use-confirm";

/** Password reset for a seller's sign-in, for an Administrator or Super Administrator (doc 01 section 6.2.1). Render `resetNotice` once. */
export function useSellerReset(confirmRun: (input: ConfirmRunInput) => void): {
  canReset: (member: Pick<OrgMember, "accountId">) => boolean;
  resetPassword: (member: Pick<OrgMember, "accountId" | "displayName">) => void;
  resetNotice: ReactElement;
} {
  const { identity } = useDevIdentity();
  const access = useAccessSnapshot();
  const { mutateAsync: requestReset } = useRequestPasswordReset();
  const [message, setMessage] = useState<string | null>(null);
  const allowed = identity.status === "active" && identity.roles.some((role) => role === "super_admin" || role === "admin") && access.can("accounts", "edit");
  const canReset = useCallback((member: Pick<OrgMember, "accountId">) => allowed && Boolean(member.accountId), [allowed]);
  const resetPassword = useCallback((member: Pick<OrgMember, "accountId" | "displayName">) => confirmRun({
    title: `Send a password reset email to ${member.displayName}?`,
    description: "The seller gets an email with a link to set a new password. The current password keeps working until the link is used.",
    confirmText: "Send Reset Email",
    action: async () => setMessage((await requestReset(member.accountId!)).message),
    successTitle: "Password reset requested.",
    errorTitle: "Password reset failed.",
  }), [confirmRun, requestReset]);
  return { canReset, resetPassword, resetNotice: <NoticeDialog open={message !== null} title="Password reset requested" description={message ?? ""} onClose={() => setMessage(null)} /> };
}
