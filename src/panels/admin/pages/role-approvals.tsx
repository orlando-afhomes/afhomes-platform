"use client";

import { useState } from "react";
import { toast } from "sonner";
import type { RoleApprovalView } from "@/modules/accounts/role-approval";
import { useDecideRoleApproval } from "@/data/queries";
import { ConfirmDialog } from "@/shared/components/modern/confirm-dialog";
import { notify } from "@/shared/components/modern/app-toaster";
import { Button } from "@/shared/ui/button";

/** Pending manual account role assign/remove requests, with Super Administrator approval controls. */
export function RoleApprovalQueue({
  approvals,
  canDecide,
  showAccountName = false,
  heading = "Pending role-change approvals",
}: {
  approvals: readonly RoleApprovalView[];
  canDecide: boolean;
  showAccountName?: boolean;
  heading?: string;
}) {
  const decide = useDecideRoleApproval();
  const [confirming, setConfirming] = useState<{ approval: RoleApprovalView; decision: "approve" | "reject" } | null>(null);
  const pending = approvals.filter((approval) => approval.status === "pending");
  if (pending.length === 0) return null;

  const run = async () => {
    if (!confirming) return;
    const { approval, decision } = confirming;
    try {
      await decide.mutateAsync({ id: approval.id, decision });
      toast.success(decision === "approve" ? "Role change approved." : "Role change request rejected.", {
        description: decision === "approve"
          ? `${approval.roleName} ${approval.action === "assign" ? "is now assigned to" : "is now removed from"} ${approval.userName}.`
          : `${approval.userName} keeps the current roles. The requester must submit a fresh request.`,
      });
    } catch (error) {
      notify.actionError(error, decision === "approve" ? "Approval failed." : "Rejection failed.");
    } finally {
      setConfirming(null);
    }
  };

  return (
    <section aria-label={heading} className="tw:flex tw:flex-col tw:gap-2">
      <h2 className="tw:text-sm tw:font-semibold">{heading}</h2>
      <div className="tw:flex tw:flex-col tw:gap-2">
        {pending.map((approval) => (
          <article key={approval.id} className="tw:flex tw:flex-col tw:gap-3 tw:rounded-xl tw:border tw:border-border tw:bg-card tw:p-3">
            <div className="tw:flex tw:flex-wrap tw:items-start tw:justify-between tw:gap-2">
              <div className="tw:flex tw:min-w-0 tw:flex-col tw:gap-1">
                <h3 className="tw:text-sm tw:font-semibold">
                  {showAccountName ? `${approval.userName} — ${approval.roleName}` : approval.roleName}
                </h3>
                <p className="tw:text-xs tw:text-muted-foreground">
                  {approval.action === "assign" ? "Assign role" : "Remove role"} · Requested by {approval.requestedByName}.
                  {" "}The account keeps its current roles until an active Super Administrator approves it.
                </p>
              </div>
              {canDecide ? (
                <div className="tw:flex tw:gap-2">
                  <Button type="button" size="sm" onClick={() => setConfirming({ approval, decision: "approve" })}>
                    Approve
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => setConfirming({ approval, decision: "reject" })}>
                    Reject
                  </Button>
                </div>
              ) : (
                <span className="tw:text-xs tw:font-medium tw:text-muted-foreground">Waiting for Super Administrator approval</span>
              )}
            </div>
          </article>
        ))}
      </div>
      <ConfirmDialog
        open={confirming !== null}
        title={confirming?.decision === "approve" ? "Approve this role change?" : "Reject this role change?"}
        description={confirming?.decision === "approve"
          ? `${confirming.approval.roleName} will be ${confirming.approval.action === "assign" ? "assigned to" : "removed from"} ${confirming.approval.userName}. Existing protected-account and last-Super-Administrator safeguards still apply.`
          : `${confirming?.approval.userName ?? "The account"} keeps the current roles. The requester must submit a fresh request.`}
        confirmText={confirming?.decision === "approve" ? "Approve" : "Reject"}
        tone={confirming?.decision === "approve" ? "default" : "warning"}
        pending={decide.isPending}
        onConfirm={() => void run()}
        onClose={() => { if (!decide.isPending) setConfirming(null); }}
      />
    </section>
  );
}
