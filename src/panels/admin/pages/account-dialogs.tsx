"use client";

import { useState } from "react";
import { toast } from "sonner";
import { notify } from "@/shared/components/modern/app-toaster";
import { Ban, CircleCheck, Clock, LockKeyhole, UserRound, X } from "lucide-react";
import type { Account, AccountActionPolicy, AccountStatus } from "@/modules/accounts/types";
import type { AccountRoleChangeResult } from "@/modules/accounts/role-approval";
import { LINKED_ACCOUNT_RESTRICTION } from "@/modules/accounts/types";
import { getRoleLabel } from "@/panels/admin/role-label";
import { useRoleApprovals } from "@/data/queries";
import { RoleApprovalQueue } from "./role-approvals";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { DetailActions, type DetailAction } from "@/shared/components/modern/detail-actions";
import { RecordDetailsDialog } from "@/shared/components/modern/record-dialog";
import { StatusBadge } from "@/shared/components/modern/status-badge";
import { RadioCardField, TextField } from "@/shared/forms/modern";
import { useFormDirty } from "@/shared/forms/modern/use-dirty";
import { isValidEmail } from "@/shared/utils/input-sanitizers";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { SearchSelect } from "@/shared/components/modern/search-select";

export type AccountDialogMode = "view" | "edit" | "role" | "status" | null;

const STATUS_HELP: Record<AccountStatus, { text: string; icon: React.ReactNode }> = {
  pending: { text: "Waiting to be activated.", icon: <Clock className="tw:size-4" /> },
  active: { text: "Can sign in and use the modules it is allowed.", icon: <CircleCheck className="tw:size-4" /> },
  suspended: { text: "Cannot sign in until it is reactivated.", icon: <LockKeyhole className="tw:size-4" /> },
  deactivated: { text: "Closed. Cannot sign in.", icon: <Ban className="tw:size-4" /> },
};

const STATUS_LABELS: Record<AccountStatus, string> = {
  pending: "Pending",
  active: "Active",
  suspended: "Suspended",
  deactivated: "Deactivated",
};

const DIALOG_CLASS = "tw:max-h-[calc(100dvh-2rem)] tw:overflow-y-auto tw:sm:max-w-md";
const BUTTON_CLASS = "tw:min-h-11 tw:sm:min-h-8";

type AccountFormData = { displayName: string; email: string; departmentId: string | null };

// Lazy-loaded dialog group for account access in Staff & Access. Role and
// status options come from the actor's account policy; the repository
// re-checks every action. New accounts are created with a staff record.
export function AccountDialogs({
  mode,
  selected,
  viewActions,
  policy,
  close,
  onUpdate,
  onAssign,
  onRevoke,
  onUpdateStatus,
}: {
  mode: AccountDialogMode;
  /** Current record from the accounts query, so the dialog reflects every mutation. */
  selected: Account | null;
  viewActions: readonly DetailAction[];
  policy: AccountActionPolicy | null;
  close: () => void;
  onUpdate: (id: string, data: AccountFormData) => Promise<unknown>;
  onAssign: (id: string, role: string) => Promise<AccountRoleChangeResult>;
  onRevoke: (id: string, role: string) => Promise<AccountRoleChangeResult>;
  onUpdateStatus: (id: string, status: AccountStatus) => Promise<unknown>;
}) {
  const approvalsQuery = useRoleApprovals({ enabled: mode !== null });
  const customRoleNames = new Map((approvalsQuery.data?.customRoles ?? []).map((item) => [item.id, item.name]));
  const onOpenChange = (next: boolean) => (!next ? close() : undefined);
  return (
    <>
      <RecordDetailsDialog
        open={mode === "view" && !!selected}
        onClose={close}
        title={selected?.displayName ?? "Account Details"}
        subtitle={selected ? `Account Details · ${selected.email}` : undefined}
        icon={<UserRound />}
        badge={selected ? <StatusBadge status={selected.status} /> : null}
        notice={
          <>
            {policy?.restriction ? <InfoNote>{policy.restriction}</InfoNote> : null}
            {policy?.linkedToStaff ? <InfoNote>{LINKED_ACCOUNT_RESTRICTION}</InfoNote> : null}
          </>
        }
        sections={[
          {
            title: "Identity",
            rows: [
              { label: "Name", value: selected?.displayName ?? "—" },
              { label: "Email", value: selected?.email ?? "—" },
            ],
          },
          {
            title: "Access",
            rows: [
              { label: "Status", value: <StatusBadge status={selected?.status ?? ""} /> },
              { label: "Created", value: selected?.createdAt ?? "—" },
            ],
            content: (
              <div className="tw:flex tw:flex-wrap tw:gap-1.5">
                {selected?.roleIds.length ? (
                  selected.roleIds.map((role) => (
                    <Badge key={role} variant="outline">
                      {getRoleLabel(role, customRoleNames)}
                    </Badge>
                  ))
                ) : (
                  <span className="tw:text-sm tw:text-muted-foreground">No roles assigned.</span>
                )}
              </div>
            ),
          },
        ]}
        footer={
          <>
            <DetailActions actions={viewActions} inline />
            <Button type="button" variant="outline" onClick={close} className="tw:min-h-11 tw:sm:min-h-8">
              Close
            </Button>
          </>
        }
      />

      <Dialog open={mode === "edit" && !!selected} onOpenChange={onOpenChange}>
        <DialogContent className={DIALOG_CLASS}>
          <DialogHeader>
            <DialogTitle>Edit Account</DialogTitle>
            <DialogDescription>Update the account display name and email.</DialogDescription>
          </DialogHeader>
          {selected ? (
            <AccountForm
              key={selected.id}
              initial={selected}
              identityReadOnly={policy?.linkedToStaff ?? false}
              onSubmit={async (data) => {
                await onUpdate(selected.id, data);
                close();
              }}
              onClose={close}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={mode === "role" && !!selected} onOpenChange={onOpenChange}>
        <DialogContent className={DIALOG_CLASS}>
          <DialogHeader>
            <DialogTitle>Role Assignments</DialogTitle>
            <DialogDescription>Assign or remove system and custom roles for this account.</DialogDescription>
          </DialogHeader>
          {selected ? (
            <RoleEditor
              key={selected.id}
              account={selected}
              policy={policy}
              onAssign={(role) => onAssign(selected.id, role)}
              onRevoke={(role) => onRevoke(selected.id, role)}
              onClose={close}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={mode === "status" && !!selected} onOpenChange={onOpenChange}>
        <DialogContent className={DIALOG_CLASS}>
          <DialogHeader>
            <DialogTitle>Account Status</DialogTitle>
            <DialogDescription>Change whether this account can sign in.</DialogDescription>
          </DialogHeader>
          {selected ? (
            <StatusEditor
              key={selected.id}
              account={selected}
              policy={policy}
              onSave={async (status) => {
                await onUpdateStatus(selected.id, status);
                close();
              }}
              onClose={close}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Edit form for an existing account (identity fields only). */
function AccountForm({
  initial,
  identityReadOnly,
  onSubmit,
  onClose,
}: {
  initial: Account;
  /** Staff-linked accounts show Staff-authoritative values read-only. */
  identityReadOnly?: boolean;
  onSubmit: (data: AccountFormData) => Promise<unknown>;
  onClose: () => void;
}) {
  const [displayName, setDisplayName] = useState(initial.displayName);
  const [email, setEmail] = useState(initial.email);
  const [errors, setErrors] = useState<{ displayName?: string; email?: string }>({});
  const [submitting, setSubmitting] = useState(false);
  const { dirty } = useFormDirty({ displayName, email });

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const found: typeof errors = {};
    if (!displayName.trim()) found.displayName = "Display name is required.";
    if (!email.trim()) found.email = "Email is required.";
    else if (!isValidEmail(email.trim())) found.email = "Invalid email format.";
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setSubmitting(true);
    try {
      await onSubmit({ displayName: displayName.trim(), email: email.trim(), departmentId: initial.departmentId });
    } catch (err) {
      // The dialog stays open with the entered values so the user can correct them.
      notify.actionError(err, "Save failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={(event) => void handleSubmit(event)} noValidate className="tw:flex tw:flex-col tw:gap-4">
      {identityReadOnly ? <InfoNote>{LINKED_ACCOUNT_RESTRICTION}</InfoNote> : null}
      <TextField
        id="account-display-name"
        label="Display name"
        required
        value={displayName}
        onChange={(value) => {
          setDisplayName(value);
          setErrors((current) => ({ ...current, displayName: undefined }));
        }}
        disabled={identityReadOnly}
        error={errors.displayName}
      />
      <TextField
        id="account-email"
        label="Email"
        required
        value={email}
        onChange={(value) => {
          setEmail(value);
          setErrors((current) => ({ ...current, email: undefined }));
        }}
        disabled={identityReadOnly}
        error={errors.email}
      />
      <DialogFooter>
        {identityReadOnly ? (
          <Button type="button" variant="outline" className={BUTTON_CLASS} onClick={onClose}>
            Close
          </Button>
        ) : (
          <Button type="submit" loading={submitting} disabled={!dirty} className={BUTTON_CLASS}>
            Save
          </Button>
        )}
      </DialogFooter>
    </form>
  );
}

function RoleEditor({
  account,
  policy,
  onAssign,
  onRevoke,
  onClose,
}: {
  account: Account;
  policy: AccountActionPolicy | null;
  onAssign: (role: string) => Promise<AccountRoleChangeResult>;
  onRevoke: (role: string) => Promise<AccountRoleChangeResult>;
  onClose: () => void;
}) {
  const approvalsQuery = useRoleApprovals();
  const board = approvalsQuery.data;
  const customRoles = board?.customRoles ?? [];
  const customRoleNames = new Map(customRoles.map((item) => [item.id, item.name]));
  const canDecide = board?.isSuperAdmin ?? false;
  const canRequest = board?.canRequest ?? false;
  const canChangeRoles = Boolean(policy?.canManageRoles && (canDecide || canRequest));
  const [role, setRole] = useState("");
  const assignable = policy?.assignableRoles ?? [];
  const customAssignable = customRoles.filter(
    (item) => item.status === "active" && item.manageable && !account.roleIds.includes(item.role),
  );
  const revocable = new Set<string>(policy?.revocableRoles ?? []);
  const customRevocable = new Set(
    customRoles.filter((item) => item.manageable && account.roleIds.includes(item.role)).map((item) => item.role),
  );
  const isRevocable = (value: string) => canChangeRoles && (revocable.has(value) || customRevocable.has(value));
  const roleItems = [
    ...assignable.map((value) => ({ value, label: getRoleLabel(value, customRoleNames) })),
    ...customAssignable.map((item) => ({ value: item.role, label: `${item.name} (Custom role)` })),
  ];
  const accountApprovals = (board?.approvals ?? []).filter((approval) => approval.userId === account.id);

  const handleAssign = async () => {
    if (!role) return;
    try {
      const result = await onAssign(role);
      const roleName = getRoleLabel(role, customRoleNames);
      setRole("");
      if (result?.pendingApproval) {
        toast.success("Submitted for Super Administrator approval.", {
          description: `${roleName} is not assigned until an active Super Administrator approves the request.`,
        });
      } else {
        toast.success("Role assigned.", { description: `${roleName} now applies to this account.` });
      }
    } catch (err) {
      notify.actionError(err, "Assign failed.");
    }
  };

  const handleRevoke = async (value: string) => {
    try {
      const result = await onRevoke(value);
      const roleName = getRoleLabel(value, customRoleNames);
      if (result?.pendingApproval) {
        toast.success("Submitted for Super Administrator approval.", {
          description: `${roleName} stays assigned until an active Super Administrator approves the removal.`,
        });
      } else {
        toast.success("Role removed.", { description: `${roleName} was removed from this account.` });
      }
    } catch (err) {
      notify.actionError(err, "Revoke failed.");
    }
  };

  return (
    <div className="tw:flex tw:flex-col tw:gap-3">
      {policy?.restriction ? <InfoNote>{policy.restriction}</InfoNote> : null}
      {policy?.canManageRoles && board && !canDecide && canRequest ? (
        <InfoNote>Role changes are submitted for Super Administrator approval. The account keeps its current roles until approved.</InfoNote>
      ) : null}
      {policy?.canManageRoles && board && !canDecide && !canRequest ? (
        <InfoNote>Your account does not have permission to request role changes.</InfoNote>
      ) : null}
      <div className="tw:flex tw:flex-wrap tw:gap-1.5">
        {account.roleIds.length === 0 ? <span className="tw:text-muted-foreground">No roles assigned.</span> : null}
        {account.roleIds.map((value: string) => (
          <Badge key={value} variant="outline" className="tw:h-auto tw:gap-1 tw:py-1">
            {getRoleLabel(value, customRoleNames)}
            {/* Raw button exception: inline icon-only remove control inside a Badge. */}
            {isRevocable(value) ? (
              <button
                type="button"
                aria-label={`${canDecide ? "Revoke" : "Request removal of"} ${getRoleLabel(value, customRoleNames)}`}
                className="tw:inline-flex tw:size-5 tw:items-center tw:justify-center tw:rounded-full tw:hover:bg-muted"
                onClick={() => void handleRevoke(value)}
              >
                <X aria-hidden="true" className="tw:size-3" />
              </button>
            ) : null}
          </Badge>
        ))}
      </div>
      {canChangeRoles && roleItems.length > 0 ? (
        <div className="tw:flex tw:gap-2">
          <div className="tw:flex-1">
            <SearchSelect items={roleItems} value={role || null} onChange={(next) => setRole(next ?? "")} placeholder="Select role" aria-label="Role to assign" />
          </div>
          <Button type="button" variant="outline" className={BUTTON_CLASS} onClick={() => void handleAssign()} disabled={!role}>
            {canDecide ? "Assign" : "Request assign"}
          </Button>
        </div>
      ) : null}
      <RoleApprovalQueue
        approvals={accountApprovals}
        canDecide={canDecide}
        heading="Pending role approvals for this account"
      />
      <DialogFooter>
        <Button type="button" variant="outline" className={BUTTON_CLASS} onClick={onClose}>
          Close
        </Button>
      </DialogFooter>
    </div>
  );
}

function StatusEditor({
  account,
  policy,
  onSave,
  onClose,
}: {
  account: Account;
  policy: AccountActionPolicy | null;
  onSave: (status: AccountStatus) => Promise<unknown>;
  onClose: () => void;
}) {
  const [status, setStatus] = useState<AccountStatus | null>(null);
  const [saving, setSaving] = useState(false);
  const allowed = policy?.allowedStatuses ?? [];
  const statusOptions = allowed.map((value) => ({ value, label: STATUS_LABELS[value], description: STATUS_HELP[value].text, icon: STATUS_HELP[value].icon }));

  const handleSave = async () => {
    if (!status) return;
    setSaving(true);
    try {
      await onSave(status);
      toast.success("Account status updated.");
    } catch (err) {
      notify.actionError(err, "Status update failed.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="tw:flex tw:flex-col tw:gap-3">
      <p className="tw:flex tw:items-center tw:gap-2 tw:text-muted-foreground">
        Current status: <StatusBadge status={account.status} />
      </p>
      {allowed.length > 0 ? (
        <RadioCardField<AccountStatus> label="New status" required variant="card" groupClassName="tw:md:grid-cols-1 tw:xl:grid-cols-1" value={status ?? undefined} options={statusOptions} onChange={setStatus} />
      ) : (
        <InfoNote>{policy?.restriction ?? "No status change is available for this account."}</InfoNote>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" className={BUTTON_CLASS} onClick={onClose}>
          Cancel
        </Button>
        <Button type="button" className={BUTTON_CLASS} onClick={() => void handleSave()} loading={saving} disabled={!status}>
          Save
        </Button>
      </DialogFooter>
    </div>
  );
}
