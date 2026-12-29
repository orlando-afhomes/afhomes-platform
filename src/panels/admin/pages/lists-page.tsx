"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Ban, Power, Trash2 } from "lucide-react";
import { PurgeDialog, usePurgeSelection } from "../components/purge-button";
import { useOperation } from "@/data/business-queries";
import {
  useCreateOutlet,
  useCreateReferenceEntry,
  useOutlets,
  useReferenceEntries,
  useUpdateOutlet,
  useUpdateReferenceEntry,
} from "@/data/settings-queries";
import { OUTLET_TYPES, REFERENCE_LISTS, type ListEntryStatus, type OutletType } from "@/modules/settings/lists";
import { AdminPage } from "@/shared/components/admin";
import { DataTable, type ColumnDef } from "@/shared/components/modern/data-table";
import { QueryState } from "@/shared/components/modern/query-state";
import { FilterBar } from "@/shared/components/modern/filter-bar";
import { FormDialog } from "@/shared/components/modern/form-dialog";
import { ReadOpenedRecord, useMarkRecordRead, useUnreadRows } from "../notifications/record-read";
import { RowActionsMenu } from "@/shared/components/modern/row-menu";
import { StatusBadge } from "@/shared/components/modern/status-badge";
import { useConfirmRun } from "@/shared/components/modern/use-confirm";
import { SelectField, TextField } from "@/shared/forms/modern";
import { humanize } from "@/shared/lib/humanize";

export type ListTabId = "program-category" | "gov-id-type" | "bank" | "outlet";
type TabId = ListTabId;

export const LIST_TABS: Array<{ value: TabId; label: string; singular: string }> = [
  ...REFERENCE_LISTS.map((list) => ({ value: list.id as TabId, label: list.label, singular: list.singular })),
  { value: "outlet", label: "Outlets", singular: "outlet" },
];

const STATUS_FILTER_ITEMS = [
  { value: "all", label: "All statuses" },
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
];

/** One row for every tab: a list entry or an outlet. */
type ListRow = { id: string; name: string; detail: string; status: ListEntryStatus; inUse: boolean; sample: boolean; type?: OutletType };

const listRecordType = (row: ListRow) => row.type === undefined ? "reference-entry" : "outlet";

const typeLabel = (type: OutletType) => OUTLET_TYPES.find((item) => item.value === type)?.label ?? humanize(type);

/**
 * The area page owns the "Add" button in the page header, so it also owns which
 * list is shown (the button label names it) and whether the add dialog is open.
 * Rendered without them, the page keeps that state itself.
 */
export function ListsPage({
  embedded = false,
  list,
  onListChange,
  adding = false,
  onAddingChange,
}: {
  embedded?: boolean;
  list?: TabId;
  onListChange?: (list: TabId) => void;
  adding?: boolean;
  onAddingChange?: (adding: boolean) => void;
} = {}) {
  const canManage = useOperation("settings.lists.manage");
  const isRowUnread = useUnreadRows(listRecordType);
  // One hook per record type, because the mark is keyed by the row's type.
  const markEntryRead = useMarkRecordRead("reference-entry");
  const markOutletRead = useMarkRecordRead("outlet");
  const markRead = (row: ListRow) => (row.type === undefined ? markEntryRead(row.id) : markOutletRead(row.id));
  const entriesQuery = useReferenceEntries();
  const outletsQuery = useOutlets();
  const createEntry = useCreateReferenceEntry();
  const updateEntry = useUpdateReferenceEntry();
  const canPurge = usePurgeSelection();
  const [purging, setPurging] = useState<{ kind: "outlet" | "entry"; id: string } | null>(null);
  const createOutlet = useCreateOutlet();
  const updateOutlet = useUpdateOutlet();
  const { confirmRun, dialog: confirmDialog } = useConfirmRun();

  const [localTab, setLocalTab] = useState<TabId>("program-category");
  const tab = list ?? localTab;
  const setTab = onListChange ?? setLocalTab;
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [editFormOpen, setEditFormOpen] = useState(false);
  const [editing, setEditing] = useState<ListRow | null>(null);
  const formOpen = editFormOpen || adding;

  const isOutlet = tab === "outlet";
  const current = LIST_TABS.find((item) => item.value === tab) ?? LIST_TABS[0];

  const rowsByTab = useMemo(() => {
    const entries = entriesQuery.data ?? [];
    const outlets = outletsQuery.data ?? [];
    const result: Record<TabId, ListRow[]> = { "program-category": [], "gov-id-type": [], bank: [], outlet: [] };
    for (const entry of [...entries].sort((a, b) => a.sortOrder - b.sortOrder)) {
      result[entry.list].push({ id: entry.id, name: entry.label, detail: entry.list === "bank" ? "" : entry.value, status: entry.status, inUse: entry.inUse, sample: false });
    }
    for (const outlet of outlets) {
      result.outlet.push({ id: outlet.id, name: outlet.name, detail: typeLabel(outlet.type), status: outlet.status, inUse: outlet.inUse, sample: outlet.sample, type: outlet.type });
    }
    return result;
  }, [entriesQuery.data, outletsQuery.data]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return rowsByTab[tab].filter((row) => {
      if (statusFilter !== "all" && row.status !== statusFilter) return false;
      return term === "" || row.name.toLowerCase().includes(term) || row.detail.toLowerCase().includes(term);
    });
  }, [rowsByTab, tab, search, statusFilter]);

  const { mutateAsync: changeEntry } = updateEntry;
  const { mutateAsync: changeOutlet } = updateOutlet;

  // One error branch for every tab: a failed lists load reads as a retryable
  // error, never as an empty list.
  const listError = entriesQuery.error ?? outletsQuery.error;
  const retryLists = () => {
    void entriesQuery.refetch();
    void outletsQuery.refetch();
  };

  const setStatus = (row: ListRow, status: ListEntryStatus) => {
    const verb = status === "inactive" ? "Deactivate" : "Activate";
    confirmRun({
      title: `${verb} ${row.name}?`,
      description: status === "inactive"
        ? "It will no longer be offered in new forms. Records that already use it keep showing it."
        : "It will be offered in forms again.",
      confirmText: verb,
      tone: status === "inactive" ? "destructive" : "success",
      action: () => (isOutlet ? changeOutlet({ id: row.id, status }) : changeEntry({ id: row.id, status })),
      successTitle: `${row.name} ${status === "inactive" ? "deactivated" : "activated"}.`,
      errorTitle: `${verb} failed.`,
    });
  };

  const columns = useMemo<ColumnDef<ListRow, unknown>[]>(
    () => [
      {
        id: "name",
        header: "Name",
        cell: ({ row }) => (
          <span className="tw:font-semibold">{row.original.name}</span>
        ),
      },
      ...(!isOutlet ? [] : [{ id: "detail", header: "Type", meta: { className: "tw:hidden tw:sm:table-cell" }, cell: ({ row }: { row: { original: ListRow } }) => row.original.detail } as ColumnDef<ListRow, unknown>]),
      { id: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
      { id: "used", header: "Used", meta: { className: "tw:hidden tw:sm:table-cell" }, cell: ({ row }) => (row.original.inUse ? "Yes" : "No") },
      {
        id: "actions",
        header: "Actions",
        cell: ({ row }) => {
          const item = row.original;
          if (!canManage) return null;
          return (
            <RowActionsMenu
              itemName={item.name}
              onOpen={() => markRead(item)}
              onEdit={() => {
                setEditing(item);
                setEditFormOpen(true);
              }}
              extraItems={[
                item.status === "active"
                  ? { key: "deactivate", label: "Deactivate", tone: "warning" as const, icon: Ban, onClick: () => setStatus(item, "inactive") }
                  : { key: "activate", label: "Activate", tone: "success" as const, icon: Power, onClick: () => setStatus(item, "active") },
                ...(!canPurge || item.inUse ? [] : [{ key: "purge", label: "Delete", tone: "danger" as const, icon: Trash2, onClick: () => setPurging({ kind: isOutlet ? "outlet" : "entry", id: item.id }) }]),
              ]}
              deleteDisabledReason={canPurge && item.inUse ? "Existing records use this entry. Deactivate it instead." : null}
            />
          );
        },
      },
    ],
    // setStatus only closes over stable mutation functions and the tab.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tab, isOutlet, canManage, canPurge, changeEntry, changeOutlet, confirmRun],
  );

  return (
    <AdminPage
      embedded={embedded}
      anyOf={["departments"]}
      allowed={canManage}
      title="Lists"
      crumbs={[{ label: "Organization" }, { label: "Lists" }]}
    >
      <FilterBar
        search={search}
        onSearch={setSearch}
        searchLabel={`Search ${current.label.toLowerCase()}`} searchPlaceholder="Name"
        filters={[
          {
            label: "List",
            value: tab,
            onChange: (next) => {
              setTab(next as TabId);
              setSearch("");
              setStatusFilter("all");
            },
            options: LIST_TABS.map((item) => ({ value: item.value, label: item.label })),
          },
          { label: "Status filter", value: statusFilter, onChange: setStatusFilter, options: STATUS_FILTER_ITEMS },
        ]}
      />
      <QueryState
        isLoading={entriesQuery.isLoading || outletsQuery.isLoading}
        error={listError}
        onRetry={retryLists}
      >
      <DataTable<ListRow>
        caption={current.label}
        data={filtered}
        columns={columns}
        getRowId={(row) => row.id}
        isRowUnread={isRowUnread}
        rowHasActions={() => canManage}
        emptyText={`No ${current.label.toLowerCase()} found.`}
      />
      </QueryState>
      {formOpen ? (
        <ListEntryDialog
          key={`${tab}-${adding ? "new" : (editing?.id ?? "new")}`}
          tab={tab}
          singular={current.singular}
          editing={adding ? null : editing}
          onClose={() => {
            setEditFormOpen(false);
            onAddingChange?.(false);
            setEditing(null);
          }}
          saveEntry={async (name, type) => {
            if (isOutlet) {
              if (editing) await changeOutlet({ id: editing.id, name, type });
              else await createOutlet.mutateAsync({ name, type: type ?? "other" });
            } else if (editing) await changeEntry({ id: editing.id, label: name });
            else await createEntry.mutateAsync({ list: tab as Exclude<TabId, "outlet">, label: name });
          }}
        />
      ) : null}
      {confirmDialog}
      {purging ? (
        <PurgeDialog
          type={purging.kind === "outlet" ? "outlet" : "referenceEntry"}
          recordId={purging.id}
          open
          onClose={() => setPurging(null)}
          onDone={() => setPurging(null)}
        />
      ) : null}
    </AdminPage>
  );
}

function ListEntryDialog({
  tab,
  singular,
  editing,
  onClose,
  saveEntry,
}: {
  tab: TabId;
  singular: string;
  editing: ListRow | null;
  onClose: () => void;
  saveEntry: (name: string, type?: OutletType) => Promise<void>;
}) {
  const [name, setName] = useState(editing?.name ?? "");
  const [type, setType] = useState<OutletType>(editing?.type ?? "restaurant");
  const [error, setError] = useState<string | undefined>();
  const [pending, setPending] = useState(false);

  const submit = async () => {
    if (!name.trim()) {
      setError("A name is required.");
      return;
    }
    setPending(true);
    try {
      await saveEntry(name, tab === "outlet" ? type : undefined);
      toast.success(editing ? "Saved." : "Added.", { description: name.trim() });
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save.");
    } finally {
      setPending(false);
    }
  };

  return (
    <FormDialog
      open
      title={editing ? `Edit ${singular}` : `Add ${singular}`}
      submitText={editing ? "Save" : "Add"}
      pending={pending}
      error={error}
      onClose={onClose}
      onSubmit={() => void submit()}
    >
      {editing ? <ReadOpenedRecord type={listRecordType(editing)} id={editing.id} /> : null}
      <TextField label="Name" required value={name} maxLength={80} onChange={(value) => { setName(value); setError(undefined); }} />
      {tab === "outlet" ? <SelectField label="Type" required value={type} options={OUTLET_TYPES.map((item) => ({ value: item.value, label: item.label }))} onChange={(value) => setType(value || "other")} /> : null}
    </FormDialog>
  );
}
