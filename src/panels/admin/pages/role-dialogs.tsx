"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { toast } from "sonner";
import { notify } from "@/shared/components/modern/app-toaster";
import { Ban, CircleCheck, LayoutGrid, ShieldCheck, UsersRound } from "lucide-react";
import {
  ACCESS_MANAGEMENT_OPERATIONS,
  crudGrant,
  MODULE_ACTIONS,
  MODULE_CATALOG,
  MODULE_GROUPS,
  normalizeAccessGrants,
  RECORD_SCOPE_GROUPS,
  VIEW_ONLY_MODULES,
  RULE_REQUIRED_OPERATIONS,
  SPECIAL_PERMISSION_GROUPS,
  SUPER_ADMIN_ONLY_OPERATIONS,
  type AdminModuleId,
  type AdminOperation,
  type ModuleAction,
  type SpecialPermissionEntry,
} from "@/modules/identity/permissions";
import { ROLE_TEMPLATES } from "@/modules/identity/role-templates";
import type { BuiltInRoleAccess } from "@/data/contracts/role-access";
import type { CustomRole } from "@/data/contracts/custom-role";
import { ApiRequestError } from "@/data/http/client";
import { useAccessSnapshot } from "@/data/access-snapshot";
import { activeRoles } from "@/modules/identity/active-roles";
import { useDevIdentity } from "@/shared/providers/identity-provider";
import { useCreateCustomRole, useSaveBuiltInRoleAccess, useUpdateCustomRole } from "@/data/queries";
import { cleanTitleInput, isValidName } from "@/shared/utils/input-sanitizers";
import { ConfirmDialog } from "@/shared/components/modern/confirm-dialog";
import { ModuleAccessList } from "@/shared/components/modern/module-access";
import { DetailActions, type DetailAction } from "@/shared/components/modern/detail-actions";
import { RecordDetailsDialog } from "@/shared/components/modern/record-dialog";
import { StatusBadge, ToneBadge } from "@/shared/components/modern/status-badge";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { RadioCardField, SelectField, TextField } from "@/shared/forms/modern";
import { useFormDirty } from "@/shared/forms/modern/use-dirty";
const STATUS_OPTIONS = [
  { value: "active" as const, label: "Active", description: "The role grants access to assigned accounts.", icon: <CircleCheck className="tw:size-4" /> },
  { value: "deactivated" as const, label: "Deactivated", description: "The role stays on record but gives no access.", icon: <Ban className="tw:size-4" /> },
];

// Long module lists scroll inside the dialog instead of pushing it off screen.
const FORM_DIALOG_CLASS = "tw:max-h-[calc(100dvh-2rem)] tw:overflow-y-auto tw:sm:max-w-3xl";

/** Lazy-loaded custom-role dialog group: view, create, edit. */
export function RoleDialogs({
  open,
  editRole,
  viewRole,
  viewActions,
  onCloseForm,
  onCloseView,
}: {
  open: boolean;
  editRole: CustomRole | null;
  viewRole: CustomRole | null;
  viewActions: readonly DetailAction[];
  onCloseForm: () => void;
  onCloseView: () => void;
}) {
  const [dirty, setDirty] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  return (
    <>
      <RoleViewDialog viewRole={viewRole} viewActions={viewActions} onClose={onCloseView} />
      <Dialog open={open} onOpenChange={(next) => {
        if (next) return;
        if (dirty) setConfirmDiscard(true);
        else onCloseForm();
      }}>
        <DialogContent className={FORM_DIALOG_CLASS}>
          <DialogHeader>
            <DialogTitle>{editRole ? "Edit Role" : "Create Role"}</DialogTitle>
            <DialogDescription>
              {editRole ? "Update the role name, module actions, permissions, record scope, or status." : "Add a custom role and choose its module actions and permissions."}
            </DialogDescription>
          </DialogHeader>
          {open ? <RoleForm key={editRole ? editRole.id : "new"} editRole={editRole} onDone={onCloseForm} onDirtyChange={setDirty} /> : null}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={confirmDiscard}
        title="Discard changes?"
        description="This role has unsaved changes. Closing now loses them."
        confirmText="Discard"
        danger
        onConfirm={() => {
          setConfirmDiscard(false);
          setDirty(false);
          onCloseForm();
        }}
        onClose={() => setConfirmDiscard(false)}
      />
    </>
  );
}

function RoleViewDialog({ viewRole, viewActions, onClose }: { viewRole: CustomRole | null; viewActions: readonly DetailAction[]; onClose: () => void }) {
  const grants = viewRole?.grants ?? [];
  const operationIds = grants.filter((grantId) => grantId.startsWith("op:"));
  const scopeIds = operationIds.filter((grantId) => (RECORD_SCOPE_GROUPS.flatMap((group) => group.operations).some((entry) => `op:${entry.operation}` === grantId)));
  const specialIds = operationIds.filter((grantId) => !scopeIds.includes(grantId));

  return (
    <RecordDetailsDialog
      open={viewRole !== null}
      onClose={onClose}
      title={viewRole?.name ?? "Role Details"}
      subtitle={viewRole ? "Custom Role" : undefined}
      icon={<ShieldCheck />}
      badge={viewRole ? (
        <>
          <StatusBadge status={viewRole.status} />
          {viewRole.pendingRequest ? <ToneBadge tone="amber">Pending approval</ToneBadge> : null}
        </>
      ) : null}
      sections={[
        {
          title: "Overview",
          rows: [
            { label: "Role Name", value: viewRole?.name ?? "—" },
            { label: "Type", value: "Custom role" },
            { label: "Status", value: <StatusBadge status={viewRole?.status ?? ""} /> },
            { label: "Assigned accounts", value: viewRole?.assignedCount ?? 0 },
            { label: "Created", value: viewRole?.createdAt ?? "—" },
          ],
        },
        {
          title: "Authorized Modules",
          icon: <LayoutGrid />,
          content: <ModuleAccessList moduleIds={grants} showAll label="Authorized modules" />,
        },
        {
          title: "Special Permissions",
          icon: <ShieldCheck />,
          content: specialIds.length > 0 ? (
            <div className="tw:flex tw:flex-wrap tw:gap-1.5">
              {specialIds.map((grantId) => (
                <ToneBadge key={grantId} tone="brand" icon={CircleCheck}>{OP_LABELS.get(grantId.slice(3)) ?? grantId.slice(3)}</ToneBadge>
              ))}
            </div>
          ) : (
            <p className="tw:text-sm tw:text-muted-foreground">No special permissions.</p>
          ),
        },
        {
          title: "Record Scope",
          icon: <UsersRound />,
          content: scopeIds.length > 0 ? (
            <div className="tw:flex tw:flex-wrap tw:gap-1.5">
              {scopeIds.map((grantId) => (
                <ToneBadge key={grantId} tone="indigo" icon={CircleCheck}>{OP_LABELS.get(grantId.slice(3)) ?? grantId.slice(3)}</ToneBadge>
              ))}
            </div>
          ) : (
            <p className="tw:text-sm tw:text-muted-foreground">No record-scope grants.</p>
          ),
        },
      ]}
      footer={
        <>
          <DetailActions actions={viewActions} inline />
          <Button type="button" variant="outline" onClick={onClose} className="tw:min-h-11 tw:sm:min-h-8">
            Close
          </Button>
        </>
      }
    />
  );
}

type FieldErrors = { name?: string; grants?: string };

const ACTION_LABELS: Record<ModuleAction, string> = { view: "View", create: "Create", edit: "Edit", delete: "Delete" };
const OP_LABELS = new Map<string, string>(
  [...SPECIAL_PERMISSION_GROUPS, ...RECORD_SCOPE_GROUPS].flatMap((group) =>
    group.operations.map((entry) => [entry.operation, entry.label] as const),
  ),
);
const sameGrantSet = (left: readonly string[], right: readonly string[]) => {
  const a = [...left].sort();
  const b = [...right].sort();
  return a.length === b.length && a.every((value, index) => value === b[index]);
};

/**
 * Grants the editor may assign: View on every visible module, plus each action the module supports
 * (Audit Logs is read-only) and the editor can delegate. Select all only ever ticks these.
 */
function grantableActionIds(
  modules: readonly { id: AdminModuleId; label: string; group: (typeof MODULE_GROUPS)[number] }[],
  held: (moduleId: AdminModuleId, action: ModuleAction) => boolean,
  disabled: boolean,
): string[] {
  if (disabled) return [];
  const ids: string[] = [];
  for (const entry of modules) {
    if (!held(entry.id, "view")) continue;
    ids.push(crudGrant(entry.id, "view"));
    for (const action of MODULE_ACTIONS) {
      if (action === "view" || VIEW_ONLY_MODULES.has(entry.id) || !held(entry.id, action)) continue;
      ids.push(crudGrant(entry.id, action));
    }
  }
  return ids;
}

/** Tick state for a scope: all, some, or none of its grantable actions. */
function scopeState(grantable: readonly string[], granted: ReadonlySet<string>) {
  const count = grantable.filter((id) => granted.has(id)).length;
  return { all: grantable.length > 0 && count === grantable.length, some: count > 0, count };
}

/**
 * The four-box grid: modules down the side by group, View / Create / Edit / Delete
 * across. Any action implies View; a box the editor does not hold is disabled.
 */
function AccessGrid({
  grants,
  onChange,
  modules,
  held,
  disabled = false,
  errorId,
  invalid = false,
}: {
  grants: readonly string[];
  onChange: (next: string[]) => void;
  modules: readonly { id: AdminModuleId; label: string; group: (typeof MODULE_GROUPS)[number] }[];
  held: (moduleId: AdminModuleId, action: ModuleAction) => boolean;
  disabled?: boolean;
  errorId?: string;
  invalid?: boolean;
}) {
  const granted = new Set(grants);
  const grantable = grantableActionIds(modules, held, disabled);
  const overall = scopeState(grantable, granted);

  const setScope = (ids: readonly string[], checked: boolean) => {
    const next = new Set(grants);
    for (const id of ids) {
      if (checked) next.add(id);
      else next.delete(id);
    }
    onChange([...next]);
  };

  const toggle = (moduleId: AdminModuleId, action: ModuleAction, checked: boolean) => {
    const next = new Set(grants);
    const grant = crudGrant(moduleId, action);
    if (action === "view") {
      if (checked) next.add(grant);
      else for (const candidate of MODULE_ACTIONS) next.delete(crudGrant(moduleId, candidate));
    } else if (checked) {
      next.add(grant);
      next.add(crudGrant(moduleId, "view"));
    } else {
      next.delete(grant);
    }
    onChange([...next]);
  };

  return (
    <div className="role-access-grid tw:flex tw:flex-col tw:gap-3">
      <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2 tw:rounded-xl tw:border tw:border-border tw:bg-(--color-bg-subtle) tw:px-3 tw:py-2">
        <label className="tw:flex tw:min-h-8 tw:cursor-pointer tw:items-center tw:gap-2 tw:text-sm tw:font-medium">
          <Checkbox
            checked={overall.all}
            indeterminate={!overall.all && overall.some}
            disabled={disabled || grantable.length === 0}
            onCheckedChange={(checked) => setScope(grantable, checked === true)}
            aria-label="Select all access actions"
          />
          Select all actions
        </label>
        <span className="tw:text-xs tw:text-muted-foreground">{overall.count} of {grantable.length} actions selected</span>
      </div>
      {MODULE_GROUPS.map((group) => {
        const rows = modules.filter((entry) => entry.group === group);
        if (rows.length === 0) return null;
        const groupGrantable = grantableActionIds(rows, held, disabled);
        const groupState = scopeState(groupGrantable, granted);
        return (
          <section key={group} aria-label={group} className="role-access-grid__group tw:flex tw:flex-col tw:gap-1 tw:rounded-xl tw:border tw:border-border tw:bg-card tw:p-3">
            <div className="role-access-grid__head tw:grid tw:grid-cols-[minmax(0,1fr)_repeat(4,3.25rem)] tw:items-center tw:gap-1 tw:border-b tw:border-border tw:pb-2">
              <label className="tw:flex tw:min-h-8 tw:min-w-0 tw:cursor-pointer tw:items-center tw:gap-2">
                <Checkbox
                  checked={groupState.all}
                  indeterminate={!groupState.all && groupState.some}
                  disabled={disabled || groupGrantable.length === 0}
                  onCheckedChange={(checked) => setScope(groupGrantable, checked === true)}
                  aria-label={`Select all ${group} actions`}
                />
                <span className="tw:truncate tw:text-sm tw:font-semibold">{group}</span>
              </label>
              {MODULE_ACTIONS.map((action) => (
                <span key={action} className="tw:text-center tw:text-[11px] tw:font-medium tw:text-muted-foreground">{ACTION_LABELS[action]}</span>
              ))}
            </div>
            {rows.map((entry) => (
              <div key={entry.id} className="role-access-grid__row tw:grid tw:grid-cols-[minmax(0,1fr)_repeat(4,3.25rem)] tw:min-h-10 tw:items-center tw:gap-1">
                <span className="tw:truncate tw:text-sm" title={entry.label}>{entry.label}</span>
                {MODULE_ACTIONS.map((action) => {
                  const readOnly = VIEW_ONLY_MODULES.has(entry.id) && action !== "view";
                  const viewChecked = granted.has(crudGrant(entry.id, "view"));
                  const unavailable = readOnly || (action !== "view" && !viewChecked);
                  const title = readOnly
                    ? `${entry.label} has no ${ACTION_LABELS[action].toLowerCase()} action.`
                    : !held(entry.id, action)
                      ? "Your account cannot grant this action."
                      : unavailable
                        ? "Turn on View first."
                        : undefined;
                  return (
                    <label key={action} className="tw:flex tw:items-center tw:justify-center" title={title}>
                      <Checkbox
                        checked={granted.has(crudGrant(entry.id, action))}
                        disabled={disabled || unavailable || !held(entry.id, action)}
                        onCheckedChange={(checked) => toggle(entry.id, action, checked === true)}
                        aria-label={`${entry.label}: ${ACTION_LABELS[action]}`}
                        aria-invalid={invalid ? true : undefined}
                        aria-describedby={invalid ? errorId : undefined}
                      />
                    </label>
                  );
                })}
              </div>
            ))}
          </section>
        );
      })}
    </div>
  );
}

function SpecialPermissionsSection({
  grants,
  onChange,
  groups,
  held,
  disabled = false,
}: {
  grants: readonly string[];
  onChange: (next: string[]) => void;
  groups: ReadonlyArray<{ label: string; operations: ReadonlyArray<SpecialPermissionEntry> }>;
  held: (operation: AdminOperation) => boolean;
  disabled?: boolean;
}) {
  const { identity } = useDevIdentity();
  const superAdmin = identity.status === "active" && activeRoles(identity).includes("super_admin");
  const granted = new Set(grants);
  return (
    <div className="role-special-permissions tw:flex tw:flex-col tw:gap-3">
      {groups.map((group) => {
        const operations = group.operations.filter((entry) => {
          if (SUPER_ADMIN_ONLY_OPERATIONS.has(entry.operation)) return granted.has(`op:${entry.operation}`);
          return true;
        });
        if (operations.length === 0) return null;
        return (
          <section key={group.label} aria-label={group.label} className="tw:flex tw:flex-col tw:gap-1.5">
            <h3 className="tw:text-sm tw:font-semibold">{group.label}</h3>
            {operations.map((entry) => {
              const id = `op:${entry.operation}`;
              const superOnly = SUPER_ADMIN_ONLY_OPERATIONS.has(entry.operation);
              const management = ACCESS_MANAGEMENT_OPERATIONS.has(entry.operation);
              const managementLocked = management && !superAdmin;
              return (
                <label key={id} className={`tw:flex tw:min-h-11 tw:items-start tw:gap-2 tw:rounded-xl tw:border tw:border-border tw:bg-card tw:p-3 tw:sm:min-h-8 ${disabled || superOnly || managementLocked || !held(entry.operation) ? "tw:cursor-not-allowed tw:text-muted-foreground" : "tw:cursor-pointer"}`}>
                  <Checkbox
                    checked={granted.has(id)}
                    disabled={disabled || superOnly || managementLocked || !held(entry.operation)}
                    onCheckedChange={(checked) => {
                      const next = new Set(grants);
                      if (checked === true) next.add(id);
                      else next.delete(id);
                      onChange([...next]);
                    }}
                  />
                  <span className="tw:flex tw:flex-col">
                    <span className="tw:font-medium">
                      {entry.label}
                      {superOnly ? <span className="tw:ml-2 tw:text-xs tw:font-normal">Super Administrator only</span> : null}
                      {management ? <span className="tw:ml-2 tw:text-xs tw:font-normal">{superAdmin ? "Super Administrator assigns" : "Only Super Admin can assign"}</span> : null}
                      {!superOnly && !managementLocked && !held(entry.operation) ? <span className="tw:ml-2 tw:text-xs tw:font-normal">Not held</span> : null}
                    </span>
                    <span className="tw:text-xs tw:text-muted-foreground">{entry.description}</span>
                  </span>
                </label>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}

function RoleForm({ editRole, onDone, onDirtyChange }: { editRole: CustomRole | null; onDone: () => void; onDirtyChange?: (dirty: boolean) => void }) {
  const createRole = useCreateCustomRole();
  const updateRole = useUpdateCustomRole();
  const access = useAccessSnapshot();
  const { identity } = useDevIdentity();
  const superAdmin = identity.status === "active" && activeRoles(identity).includes("super_admin");
  const canAccess = superAdmin || access.operations.has("organization.roles.access.manage");
  const canScope = superAdmin || access.operations.has("organization.roles.scope.manage");
  const modulesLabelId = useId();
  const modulesErrorId = useId();

  const [name, setName] = useState(editRole?.name ?? "");
  const [template, setTemplate] = useState("none");
  const [grants, setGrants] = useState<string[]>(editRole ? normalizeAccessGrants(editRole.grants) : []);
  const [status, setStatus] = useState<"active" | "deactivated">(editRole?.status ?? "active");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [confirmSave, setConfirmSave] = useState(false);
  const [warning, setWarning] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const { dirty } = useFormDirty({ name, grants: [...grants].sort(), status });
  const submitLabel = editRole ? (superAdmin || sameGrantSet(grants, editRole.grants) ? "Save" : "Submit for approval") : "Create";

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  const requestClose = () => {
    if (dirty) setConfirmDiscard(true);
    else onDone();
  };

  const startFrom = (next: string) => {
    const chosen = ROLE_TEMPLATES.find((item) => item.name === next);
    setTemplate(next);
    setName(chosen?.name ?? "");
    setGrants(chosen ? normalizeAccessGrants(chosen.grants) : []);
    setErrors({});
  };

  const validate = (): FieldErrors => {
    const trimmed = name.trim();
    const next: FieldErrors = {};
    if (!trimmed) next.name = "Role name is required.";
    else if (!isValidName(trimmed)) next.name = "Role name must contain letters only.";
    if (!grants.some((id) => id.startsWith("crud:") && id.endsWith(":view"))) next.grants = "Select View on at least one module.";
    return next;
  };

  const save = async (confirmNoHolder = false) => {
    const trimmed = name.trim();
    setSubmitting(true);
    try {
      if (editRole) {
        const updated = await updateRole.mutateAsync({ id: editRole.id, name: trimmed, grants, status, version: editRole.version, ...(confirmNoHolder ? { confirmNoHolder: true } : {}) });
        setConfirmSave(false);
        onDone();
        if (updated.pendingApproval) {
          toast.success("Submitted for Super Administrator approval.", { description: "The role keeps its current access until the request is approved." });
        } else {
          toast.success("Role updated successfully.", { description: `${trimmed} has been saved.` });
        }
      } else {
        await createRole.mutateAsync({ name: trimmed, grants, status });
        onDone();
        toast.success("Role created successfully.", { description: `${trimmed} has been added.` });
      }
    } catch (err) {
      setConfirmSave(false);
      if (err instanceof ApiRequestError && err.code === "rule_required_holder") setWarning(err.message);
      else notify.actionError(err, editRole ? "Update failed." : "Create failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    if (editRole) setConfirmSave(true);
    else void save();
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="tw:flex tw:flex-col tw:gap-5">
      {!editRole && canAccess && canScope ? (
        <SelectField
          label="Start From A Template"
          value={template}
          options={[{ value: "none", label: "No template" }, ...ROLE_TEMPLATES.map((item) => ({ value: item.name, label: item.name }))]}
          hint={["Fills in the name and the boxes. Nothing is saved until you press Create.", ROLE_TEMPLATES.find((item) => item.name === template)?.hint].filter(Boolean).join(" ")}
          onChange={startFrom}
        />
      ) : null}
      <TextField
        label="Role Name"
        placeholder="Front Desk"
        required
        value={name}
        maxLength={80}
        hint={`${name.length} / 80`}
        disabled={Boolean(editRole) && !superAdmin}
        error={errors.name}
        onChange={(next) => {
          setName(cleanTitleInput(next));
          if (errors.name) setErrors((current) => ({ ...current, name: undefined }));
        }}
      />
      <fieldset
        aria-labelledby={modulesLabelId}
        aria-describedby={errors.grants ? modulesErrorId : undefined}
        className="tw:m-0 tw:flex tw:min-w-0 tw:flex-col tw:gap-1.5 tw:border-0 tw:p-0"
      >
        <legend id={modulesLabelId} className="tw:mb-2 tw:flex tw:w-full tw:items-center tw:justify-between tw:p-0 tw:font-medium">
          <span>
            Module Actions <span aria-hidden="true">*</span>
          </span>
          <span className="tw:text-xs tw:font-normal tw:text-muted-foreground">
            {new Set(grants.filter((id) => id.startsWith("crud:") && id.endsWith(":view"))).size} modules
          </span>
        </legend>
        <AccessGrid
          grants={grants}
          onChange={(next) => {
            setGrants(next);
            if (errors.grants) setErrors((current) => ({ ...current, grants: undefined }));
          }}
          modules={MODULE_CATALOG}
          held={(moduleId, action) => access.can(moduleId, action)}
          disabled={!canAccess}
          errorId={modulesErrorId}
          invalid={Boolean(errors.grants)}
        />
        {errors.grants ? (
          <p id={modulesErrorId} role="alert" className="tw:text-sm tw:text-destructive">
            {errors.grants}
          </p>
        ) : null}
      </fieldset>
      <fieldset className="tw:m-0 tw:flex tw:min-w-0 tw:flex-col tw:gap-2 tw:border-0 tw:p-0">
        <legend className="tw:mb-1 tw:p-0 tw:font-medium">Special Permissions</legend>
        <SpecialPermissionsSection
          grants={grants}
          onChange={setGrants}
          groups={SPECIAL_PERMISSION_GROUPS}
          held={(operation) => access.operations.has(operation)}
          disabled={!canAccess}
        />
      </fieldset>
      <fieldset className="tw:m-0 tw:flex tw:min-w-0 tw:flex-col tw:gap-2 tw:border-0 tw:p-0">
        <legend className="tw:mb-1 tw:p-0 tw:font-medium">Record Scope</legend>
        <SpecialPermissionsSection
          grants={grants}
          onChange={setGrants}
          groups={RECORD_SCOPE_GROUPS}
          held={(operation) => access.operations.has(operation)}
          disabled={!canScope}
        />
      </fieldset>
      <div className="tw:border-t tw:border-border tw:pt-4">
        {superAdmin ? (
          <RadioCardField<"active" | "deactivated">
            label="Status"
            required
            value={status}
            options={STATUS_OPTIONS}
            onChange={setStatus}
            variant="card"
            groupClassName="tw:md:grid-cols-1 tw:xl:grid-cols-1"
          />
        ) : (
          <p className="tw:text-sm tw:text-muted-foreground">Only a Super Administrator can activate or deactivate a role.</p>
        )}
      </div>
      {editRole && !superAdmin ? (
        <p role="status" className="tw:rounded-lg tw:border tw:border-border tw:bg-muted/40 tw:p-3 tw:text-sm tw:text-muted-foreground">
          Changes to another role are submitted for Super Administrator approval and take effect only after approval.
        </p>
      ) : null}
      <DialogFooter className="tw:sticky tw:bottom-0 tw:-mx-4 tw:-mb-4 tw:border-t tw:border-border tw:bg-popover tw:px-4 tw:py-3">
        <Button type="button" variant="outline" onClick={requestClose} className="tw:min-h-11 tw:sm:min-h-8">
          Cancel
        </Button>
        <Button type="submit" loading={submitting} disabled={!dirty} className="tw:min-h-11 tw:sm:min-h-8">
          {submitLabel}
        </Button>
      </DialogFooter>
      {editRole ? (
        <ConfirmDialog
          open={confirmSave}
          title={superAdmin ? `Save Changes to ${name.trim()}?` : `Submit changes to ${name.trim()}?`}
          description={superAdmin ? "The role record will be updated." : "A Super Administrator must approve the new access before it takes effect."}
          confirmText={submitLabel}
          pending={submitting}
          onConfirm={() => void save()}
          onClose={() => setConfirmSave(false)}
        />
      ) : null}
      <ConfirmDialog
        open={warning !== null}
        title={superAdmin ? "Save without an active holder?" : "Submit without an active holder?"}
        description={warning ?? ""}
        confirmText={superAdmin ? "Save anyway" : "Submit anyway"}
        tone="warning"
        pending={submitting}
        onConfirm={() => {
          setWarning(null);
          void save(true);
        }}
        onClose={() => setWarning(null)}
      />
      <ConfirmDialog
        open={confirmDiscard}
        title="Discard changes?"
        description="This role has unsaved changes. Closing now loses them."
        confirmText="Discard"
        danger
        onConfirm={() => {
          setConfirmDiscard(false);
          onDone();
        }}
        onClose={() => setConfirmDiscard(false)}
      />
    </form>
  );
}

/** Built-in role grid: the same four boxes for Administrator, HR, Finance, Clerk and the seller roles. */
export function BuiltInRoleAccessDialog({ role, onClose }: { role: BuiltInRoleAccess | null; onClose: () => void }) {
  const [dirty, setDirty] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const requestClose = () => {
    if (dirty) setConfirmClose(true);
    else onClose();
  };
  return (
    <>
      <Dialog open={role !== null} onOpenChange={(next) => { if (!next) requestClose(); }}>
        <DialogContent className={FORM_DIALOG_CLASS}>
          <DialogHeader>
            <DialogTitle>{role ? `${role.label} access` : "Role access"}</DialogTitle>
            <DialogDescription>
              View, Create, Edit and Delete per module. Approvals stay special permissions.
            </DialogDescription>
          </DialogHeader>
          {role ? (
            <BuiltInRoleAccessForm
              key={role.role}
              role={role}
              onDone={onClose}
              onRequestClose={requestClose}
              onDirtyChange={setDirty}
            />
          ) : null}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={confirmClose}
        title="Discard changes?"
        description="This role has unsaved access changes. Closing now loses them."
        confirmText="Discard"
        danger
        onConfirm={() => {
          setConfirmClose(false);
          setDirty(false);
          onClose();
        }}
        onClose={() => setConfirmClose(false)}
      />
    </>
  );
}

function BuiltInRoleAccessForm({
  role,
  onDone,
  onRequestClose,
  onDirtyChange,
}: {
  role: BuiltInRoleAccess;
  onDone: () => void;
  onRequestClose: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const access = useAccessSnapshot();
  const save = useSaveBuiltInRoleAccess();
  const { identity } = useDevIdentity();
  const superAdmin = identity.status === "active" && activeRoles(identity).includes("super_admin");
  const canAccess = superAdmin || access.operations.has("organization.roles.access.manage");
  const canScope = superAdmin || access.operations.has("organization.roles.scope.manage");
  const [grants, setGrants] = useState<string[]>([...role.grants]);
  const [submitting, setSubmitting] = useState(false);
  const [warning, setWarning] = useState<string | null>(null);
  const { dirty } = useFormDirty({ grants: [...grants].sort() });
  const locked = role.locked || !role.editable;

  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);

  const removedRuleRequired = useMemo(
    () => RULE_REQUIRED_OPERATIONS.filter((operation) => role.grants.includes(`op:${operation}`) && !grants.includes(`op:${operation}`)),
    [grants, role.grants],
  );

  const runSave = async (confirmNoHolder = false) => {
    setSubmitting(true);
    try {
      const saved = await save.mutateAsync({ role: role.role, grants, version: role.version, confirmNoHolder });
      onDone();
      if (saved.pendingApproval) {
        toast.success("Submitted for Super Administrator approval.", { description: `${role.label} keeps its current access until approved.` });
      } else {
        toast.success("Role access saved.", { description: `${role.label} takes effect on the next request.` });
      }
    } catch (error) {
      if (error instanceof ApiRequestError && error.code === "rule_required_holder") {
        setWarning(error.message);
      } else {
        notify.actionError(error, "Save failed.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      noValidate
      className="tw:flex tw:flex-col tw:gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (!locked) void runSave();
      }}
    >
      {locked ? (
        <p className="tw:rounded-lg tw:border tw:border-border tw:bg-muted/40 tw:p-3 tw:text-sm tw:text-muted-foreground">
          {role.locked
            ? "The Super Administrator role is locked and always has full access."
            : "Your account cannot edit this role."}
        </p>
      ) : null}
      <fieldset className="tw:m-0 tw:flex tw:min-w-0 tw:flex-col tw:gap-2 tw:border-0 tw:p-0">
        <legend className="tw:mb-1 tw:p-0 tw:font-medium">Module Actions</legend>
        <AccessGrid
          grants={grants}
          onChange={setGrants}
          modules={MODULE_CATALOG}
          held={(moduleId, action) => access.can(moduleId, action)}
          disabled={locked || !canAccess}
        />
      </fieldset>
      <fieldset className="tw:m-0 tw:flex tw:min-w-0 tw:flex-col tw:gap-2 tw:border-0 tw:p-0">
        <legend className="tw:mb-1 tw:p-0 tw:font-medium">Special Permissions</legend>
        <SpecialPermissionsSection
          grants={grants}
          onChange={setGrants}
          groups={SPECIAL_PERMISSION_GROUPS}
          held={(operation) => access.operations.has(operation)}
          disabled={locked || !canAccess}
        />
      </fieldset>
      <fieldset className="tw:m-0 tw:flex tw:min-w-0 tw:flex-col tw:gap-2 tw:border-0 tw:p-0">
        <legend className="tw:mb-1 tw:p-0 tw:font-medium">Record Scope</legend>
        <SpecialPermissionsSection
          grants={grants}
          onChange={setGrants}
          groups={RECORD_SCOPE_GROUPS}
          held={(operation) => access.operations.has(operation)}
          disabled={locked || !canScope}
        />
      </fieldset>
      {!superAdmin && !locked ? (
        <p role="status" className="tw:rounded-lg tw:border tw:border-border tw:bg-muted/40 tw:p-3 tw:text-sm tw:text-muted-foreground">
          Changes to another role are submitted for Super Administrator approval and take effect only after approval.
        </p>
      ) : null}
      {removedRuleRequired.length > 0 ? (
        <p role="status" className="tw:rounded-lg tw:border tw:border-amber-400/60 tw:bg-amber-50/60 tw:p-3 tw:text-sm">
          This save removes the rule-required approval holder for: {removedRuleRequired.join(", ")}. The server warns if no other active account holds it.
        </p>
      ) : null}
      <DialogFooter className="tw:sticky tw:bottom-0 tw:-mx-4 tw:-mb-4 tw:border-t tw:border-border tw:bg-popover tw:px-4 tw:py-3">
        {locked ? (
          <Button type="button" variant="outline" onClick={onDone} className="tw:min-h-11 tw:sm:min-h-8">Close</Button>
        ) : (
          <>
            <Button type="button" variant="outline" onClick={onRequestClose} className="tw:min-h-11 tw:sm:min-h-8">Cancel</Button>
            <Button type="submit" loading={submitting} disabled={!dirty} className="tw:min-h-11 tw:sm:min-h-8">{superAdmin ? "Save" : "Submit for approval"}</Button>
          </>
        )}
      </DialogFooter>
      <ConfirmDialog
        open={warning !== null}
        title="Save without an active holder?"
        description={warning ?? ""}
        confirmText={superAdmin ? "Save anyway" : "Submit anyway"}
        tone="warning"
        pending={submitting}
        onConfirm={() => {
          setWarning(null);
          void runSave(true);
        }}
        onClose={() => setWarning(null)}
      />
    </form>
  );
}
