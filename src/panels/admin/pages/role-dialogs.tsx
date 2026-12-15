"use client";

import { EMPTY } from "@/shared/lib/empty-value";
import { useEffect, useId, useMemo, useState } from "react";
import { toast } from "sonner";
import { notify } from "@/shared/components/modern/app-toaster";
import { Ban, CircleCheck, LayoutGrid, LockKeyhole, ShieldCheck, UserRound, UsersRound } from "lucide-react";
import {
  crudGrant,
  DELEGABLE_MODULES,
  DELEGABLE_OPERATIONS,
  MODULE_ACTIONS,
  MODULE_CATALOG,
  MODULE_GROUPS,
  normalizeAccessGrants,
  VIEW_ONLY_MODULES,
  RULE_REQUIRED_OPERATIONS,
  SPECIAL_PERMISSION_GROUPS,
  SUPER_ADMIN_ONLY_OPERATIONS,
  VIP_DOCUMENT_PRINT_OPERATION,
  type AdminModuleId,
  type AdminOperation,
  type ModuleAction,
  type SpecialPermissionEntry,
} from "@/modules/identity/permissions";
import type { BuiltInRoleAccess } from "@/data/contracts/role-access";
import { ApiRequestError } from "@/data/http/client";
import { useOperation } from "@/data/business-queries";
import { useAccessSnapshot } from "@/data/access-snapshot";
import { useSaveBuiltInRoleAccess } from "@/data/queries";
import type { DepartmentRole } from "@/modules/organization/types";
import { cleanTitleInput, isValidName } from "@/shared/utils/input-sanitizers";
import {
  useCreateDepartmentRole,
  useDepartments,
  useStaff,
  useUpdateDepartmentRole,
} from "@/data/queries";
import { ConfirmDialog } from "@/shared/components/modern/confirm-dialog";
import { ModuleAccessList } from "@/shared/components/modern/module-access";
import { DetailActions, type DetailAction } from "@/shared/components/modern/detail-actions";
import { RecordDetailsDialog } from "@/shared/components/modern/record-dialog";
import { StatusBadge, ToneBadge } from "@/shared/components/modern/status-badge";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { FieldShell, RadioCardField, TextField, useFieldIds } from "@/shared/forms/modern";
import { useFormDirty } from "@/shared/forms/modern/use-dirty";
import { SearchSelect } from "@/shared/components/modern/search-select";
const STATUS_OPTIONS = [
  { value: "active" as const, label: "Active", description: "The role gives its modules to staff.", icon: <CircleCheck className="tw:size-4" /> },
  { value: "deactivated" as const, label: "Deactivated", description: "The role stays on record but gives no access.", icon: <Ban className="tw:size-4" /> },
];

// Long module lists scroll inside the dialog instead of pushing it off screen.
const FORM_DIALOG_CLASS = "tw:max-h-[calc(100dvh-2rem)] tw:overflow-y-auto tw:sm:max-w-3xl";

/** Lazy-loaded department-role dialog group: view, create, edit. */
export function RoleDialogs({
  open,
  editRole,
  viewRole,
  viewActions,
  onCloseForm,
  onCloseView,
}: {
  open: boolean;
  editRole: DepartmentRole | null;
  viewRole: DepartmentRole | null;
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
              {editRole ? "Update the role name, department, module actions, or status." : "Add a department role and choose its module actions."}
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

function RoleViewDialog({ viewRole, viewActions, onClose }: { viewRole: DepartmentRole | null; viewActions: readonly DetailAction[]; onClose: () => void }) {
  const departmentsQuery = useDepartments();
  const departments = useMemo(() => departmentsQuery.data ?? [], [departmentsQuery.data]);
  const staffQuery = useStaff();
  const staff = useMemo(() => staffQuery.data ?? [], [staffQuery.data]);

  const assigned = viewRole ? staff.filter((member) => member.departmentRoleId === viewRole.id) : [];
  const departmentName = viewRole ? (departments.find((item) => item.id === viewRole.departmentId)?.name ?? EMPTY) : EMPTY;

  return (
    <RecordDetailsDialog
      open={viewRole !== null}
      onClose={onClose}
      title={viewRole?.name ?? "Role Details"}
      subtitle={viewRole ? `Role Details · ${departmentName}` : undefined}
      icon={<ShieldCheck />}
      badge={viewRole ? (
        <>
          <StatusBadge status={viewRole.status} />
          {viewRole.isProtected ? (
            <ToneBadge tone="brand" icon={LockKeyhole}>
              Protected
            </ToneBadge>
          ) : null}
        </>
      ) : null}
      sections={[
        {
          title: "Overview",
          rows: [
            { label: "Role Name", value: viewRole?.name ?? "—" },
            { label: "Department", value: departmentName },
            { label: "Status", value: <StatusBadge status={viewRole?.status ?? ""} /> },
            { label: "Created", value: viewRole?.createdAt ?? "—" },
          ],
        },
        {
          title: "Authorized Modules",
          icon: <LayoutGrid />,
          content: <ModuleAccessList moduleIds={viewRole?.moduleIds ?? []} showAll label="Authorized modules" />,
        },
        {
          title: "Special Permissions",
          icon: <ShieldCheck />,
          content: DELEGABLE_OPERATIONS.some((entry) => viewRole?.moduleIds.includes(entry.id)) ? (
            <div className="tw:flex tw:flex-wrap tw:gap-1.5">
              {DELEGABLE_OPERATIONS.filter((entry) => viewRole?.moduleIds.includes(entry.id)).map((entry) => (
                <ToneBadge key={entry.id} tone="brand" icon={CircleCheck}>{entry.label}</ToneBadge>
              ))}
            </div>
          ) : (
            <p className="tw:text-sm tw:text-muted-foreground">No special permissions.</p>
          ),
        },
        {
          title: `Assigned Staff (${assigned.length})`,
          icon: <UsersRound />,
          content:
            assigned.length === 0 ? (
              <p className="tw:text-sm tw:text-muted-foreground">No staff assigned to this role.</p>
            ) : (
              <div className="tw:flex tw:flex-wrap tw:gap-1.5">
                {assigned.map((member) => (
                  <ToneBadge key={member.id} tone="brand" icon={UserRound}>
                    {member.displayName}
                  </ToneBadge>
                ))}
              </div>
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

const DELEGABLE = new Set<AdminModuleId>(DELEGABLE_MODULES);

type FieldErrors = { name?: string; department?: string; modules?: string };

/** One operation a Super Administrator can hand to a role; locked for anyone who does not hold it. */
function SpecialPermissionOption({ entry, checked, onChange }: { entry: (typeof DELEGABLE_OPERATIONS)[number]; checked: boolean; onChange: (checked: boolean) => void }) {
  const holdsOperation = useOperation(entry.operation);
  const managesRoles = useOperation("organization.roles.manage");
  // Role managers designate VIP document printing without holding it (the server applies the same rule).
  const held = entry.operation === VIP_DOCUMENT_PRINT_OPERATION ? managesRoles : holdsOperation;
  return (
    <label className={`tw:flex tw:min-h-11 tw:items-start tw:gap-2 tw:rounded-xl tw:border tw:border-border tw:bg-card tw:p-3 tw:sm:min-h-8 ${held ? "tw:cursor-pointer" : "tw:cursor-not-allowed tw:text-muted-foreground"}`}>
      <Checkbox checked={checked} disabled={!held} onCheckedChange={(next) => onChange(next === true)} />
      <span className="tw:flex tw:flex-col">
        <span className="tw:font-medium">{entry.label}{held ? null : <span className="tw:ml-2 tw:text-xs tw:font-normal">Not held</span>}</span>
        <span className="tw:text-xs tw:text-muted-foreground">{entry.description}</span>
      </span>
    </label>
  );
}

const ACTION_LABELS: Record<ModuleAction, string> = { view: "View", create: "Create", edit: "Edit", delete: "Delete" };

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
              return (
                <label key={id} className={`tw:flex tw:min-h-11 tw:items-start tw:gap-2 tw:rounded-xl tw:border tw:border-border tw:bg-card tw:p-3 tw:sm:min-h-8 ${disabled || superOnly || !held(entry.operation) ? "tw:cursor-not-allowed tw:text-muted-foreground" : "tw:cursor-pointer"}`}>
                  <Checkbox
                    checked={granted.has(id)}
                    disabled={disabled || superOnly || !held(entry.operation)}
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
                      {!superOnly && !held(entry.operation) ? <span className="tw:ml-2 tw:text-xs tw:font-normal">Not held</span> : null}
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

function RoleForm({ editRole, onDone, onDirtyChange }: { editRole: DepartmentRole | null; onDone: () => void; onDirtyChange?: (dirty: boolean) => void }) {
  const createRole = useCreateDepartmentRole();
  const updateRole = useUpdateDepartmentRole();
  const departmentsQuery = useDepartments();
  const access = useAccessSnapshot();
  const departmentIds = useFieldIds();
  const modulesLabelId = useId();
  const modulesErrorId = useId();

  const [name, setName] = useState(editRole?.name ?? "");
  const [departmentId, setDepartmentId] = useState(editRole?.departmentId ?? "");
  const [moduleIds, setModuleIds] = useState<string[]>(editRole ? normalizeAccessGrants(editRole.moduleIds) : []);
  const [status, setStatus] = useState<"active" | "deactivated">(editRole?.status ?? "active");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [confirmSave, setConfirmSave] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const { dirty } = useFormDirty({ name, departmentId, moduleIds: [...moduleIds].sort(), status });

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  const requestClose = () => {
    if (dirty) setConfirmDiscard(true);
    else onDone();
  };

  const toggleGrant = (grantId: string, checked: boolean) => {
    setModuleIds((current) => (checked ? [...new Set([...current, grantId])] : current.filter((id) => id !== grantId)));
    if (errors.modules) setErrors((current) => ({ ...current, modules: undefined }));
  };

  // A creator may only delegate boxes they hold themselves; the rest show locked.
  const delegableModules = useMemo(
    () => MODULE_CATALOG.filter((entry) => DELEGABLE.has(entry.id)),
    [],
  );

  const departmentItems = useMemo(() => {
    const all = departmentsQuery.data ?? [];
    return (editRole ? all : all.filter((dept) => dept.status === "active")).map((dept) => ({
      value: dept.id,
      label: dept.name,
    }));
  }, [departmentsQuery.data, editRole]);

  const validate = (): FieldErrors => {
    const trimmed = name.trim();
    const next: FieldErrors = {};
    if (!trimmed) next.name = "Role name is required.";
    else if (!isValidName(trimmed)) next.name = "Role name must contain letters only.";
    if (!departmentId) next.department = "Department is required.";
    if (!moduleIds.some((id) => id.startsWith("crud:") && id.endsWith(":view"))) next.modules = "Select View on at least one module.";
    return next;
  };

  const save = async () => {
    const trimmed = name.trim();
    setSubmitting(true);
    try {
      const payload = { name: trimmed, departmentId, moduleIds, status };
      if (editRole) {
        await updateRole.mutateAsync({ id: editRole.id, ...payload });
        setConfirmSave(false);
        onDone();
        toast.success("Role updated successfully.", { description: `${trimmed} has been saved.` });
      } else {
        await createRole.mutateAsync(payload);
        onDone();
        toast.success("Role created successfully.", { description: `${trimmed} has been added.` });
      }
    } catch (err) {
      setConfirmSave(false);
      notify.actionError(err, editRole ? "Update failed." : "Create failed.");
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
      <div className="tw:grid tw:grid-cols-1 tw:gap-4 tw:sm:grid-cols-2">
      <TextField
        label="Role Name"
        placeholder="HR Staff"
        required
        value={name}
        maxLength={80}
        hint={`${name.length} / 80`}
        error={errors.name}
        onChange={(next) => {
          setName(cleanTitleInput(next));
          if (errors.name) setErrors((current) => ({ ...current, name: undefined }));
        }}
      />
      <FieldShell ids={departmentIds} label="Department" required error={errors.department} labelFor={false}>
        <SearchSelect
          items={departmentItems}
          value={departmentId || null}
          onChange={(next) => {
            setDepartmentId(next ?? "");
            if (errors.department) setErrors((current) => ({ ...current, department: undefined }));
          }}
          placeholder="Select department"
          aria-labelledby={`${departmentIds.id}-label`}
          aria-required="true"
          aria-invalid={errors.department ? true : undefined}
          aria-describedby={errors.department ? departmentIds.errorId : undefined}
        />
      </FieldShell>
      </div>
      <fieldset
        aria-labelledby={modulesLabelId}
        aria-describedby={errors.modules ? modulesErrorId : undefined}
        className="tw:m-0 tw:flex tw:min-w-0 tw:flex-col tw:gap-1.5 tw:border-0 tw:p-0"
      >
        <legend id={modulesLabelId} className="tw:mb-2 tw:flex tw:w-full tw:items-center tw:justify-between tw:p-0 tw:font-medium">
          <span>
            Module Actions <span aria-hidden="true">*</span>
          </span>
          <span className="tw:text-xs tw:font-normal tw:text-muted-foreground">
            {new Set(moduleIds.filter((id) => id.startsWith("crud:") && id.endsWith(":view"))).size} modules
          </span>
        </legend>
        <AccessGrid
          grants={moduleIds}
          onChange={(next) => {
            setModuleIds(next);
            if (errors.modules) setErrors((current) => ({ ...current, modules: undefined }));
          }}
          modules={delegableModules}
          held={(moduleId, action) => access.can(moduleId, action)}
          errorId={modulesErrorId}
          invalid={Boolean(errors.modules)}
        />
        {errors.modules ? (
          <p id={modulesErrorId} role="alert" className="tw:text-sm tw:text-destructive">
            {errors.modules}
          </p>
        ) : null}
      </fieldset>
      <fieldset className="tw:m-0 tw:flex tw:min-w-0 tw:flex-col tw:gap-1.5 tw:border-0 tw:p-0">
        <legend className="tw:mb-2 tw:p-0 tw:font-medium">Special Permissions</legend>
        {DELEGABLE_OPERATIONS.map((entry) => (
          <SpecialPermissionOption key={entry.id} entry={entry} checked={moduleIds.includes(entry.id)} onChange={(checked) => toggleGrant(entry.id, checked)} />
        ))}
      </fieldset>
      <div className="tw:border-t tw:border-border tw:pt-4">
        <RadioCardField<"active" | "deactivated">
          label="Status"
          required
          value={status}
          options={STATUS_OPTIONS}
          onChange={setStatus}
          variant="card"
          groupClassName="tw:md:grid-cols-1 tw:xl:grid-cols-1"
        />
      </div>
      <DialogFooter className="tw:sticky tw:bottom-0 tw:-mx-4 tw:-mb-4 tw:border-t tw:border-border tw:bg-popover tw:px-4 tw:py-3">
        <Button type="button" variant="outline" onClick={requestClose} className="tw:min-h-11 tw:sm:min-h-8">
          Cancel
        </Button>
        <Button type="submit" loading={submitting} disabled={!dirty} className="tw:min-h-11 tw:sm:min-h-8">
          {editRole ? "Save" : "Create"}
        </Button>
      </DialogFooter>
      {editRole ? (
        <ConfirmDialog
          open={confirmSave}
          title={`Save Changes to ${name.trim()}?`}
          description="The role record will be updated."
          confirmText="Save"
          pending={submitting}
          onConfirm={() => void save()}
          onClose={() => setConfirmSave(false)}
        />
      ) : null}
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
      await save.mutateAsync({ role: role.role, grants, version: role.version, confirmNoHolder });
      onDone();
      toast.success("Role access saved.", { description: `${role.label} takes effect on the next request.` });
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
          disabled={locked}
        />
      </fieldset>
      <fieldset className="tw:m-0 tw:flex tw:min-w-0 tw:flex-col tw:gap-2 tw:border-0 tw:p-0">
        <legend className="tw:mb-1 tw:p-0 tw:font-medium">Special Permissions</legend>
        <SpecialPermissionsSection
          grants={grants}
          onChange={setGrants}
          groups={SPECIAL_PERMISSION_GROUPS}
          held={(operation) => access.operations.has(operation)}
          disabled={locked}
        />
      </fieldset>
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
            <Button type="submit" loading={submitting} disabled={!dirty} className="tw:min-h-11 tw:sm:min-h-8">Save</Button>
          </>
        )}
      </DialogFooter>
      <ConfirmDialog
        open={warning !== null}
        title="Save without an active holder?"
        description={warning ?? ""}
        confirmText="Save anyway"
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
