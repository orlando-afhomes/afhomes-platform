"use client";

import { EMPTY } from "@/shared/lib/empty-value";
import { useMemo, useState } from "react";
import { useCommissionAction, useCommissionClawbackAction, useCommissionClawbacks, useCommissions, useOperation } from "@/data/business-queries";
import { useAccessSnapshot } from "@/data/access-snapshot";
import type { CommissionView } from "@/data/contracts/commission-repository";
import type { TableOrder } from "@/shared/lib/table-order";
import { DataTable, type ColumnDef } from "@/shared/components/modern/data-table";
import { useConfirmRun } from "@/shared/components/modern/use-confirm";
import { FormDialog, ReasonDialog } from "@/shared/components/modern/form-dialog";
import { Money } from "@/shared/components/modern/money";
import { RowActionsMenu } from "@/shared/components/modern/row-menu";
import { QueryState } from "@/shared/components/modern/query-state";
import { AdminStatGrid, AdminStatCard } from "@/shared/components/admin";
import { Ban, BadgeCheck, Check, CircleCheck, CircleSlash, Clock, HandCoins, ReceiptText, RotateCcw, SlidersHorizontal, X } from "lucide-react";
import { AdjustDialog, awaitingConfirmation, canAdjustCommission, canCancelCommission, COMMISSION_COLUMNS, CommissionDetailsSheet, HoldDialog, menuItemButtons, PayEarlyDialog, PayoutDialog, readyToPay, type CommissionMenuItem } from "../components/commission-shared";
import { CommissionPayoutBar } from "./commission-payouts";
import { clawbackBalance } from "@/modules/commissions/rules";
import type { CommissionClawback } from "@/modules/commissions/types";
import { MoneyField, TextField } from "@/shared/forms/modern";
import { formatPeso, parsePesoToCentavos } from "@/shared/lib/money";
import { formatDate } from "@/shared/lib/format-date";
import { RecordDetailsSheet } from "@/shared/components/modern/record-sheet";
import { ReadOpenedRecord, useMarkRecordRead, useUnreadRows } from "../notifications/record-read";
import { humanize } from "@/shared/lib/humanize";
import { matchesSearch, optionsFrom } from "@/shared/lib/search";
import { FilterBar } from "@/shared/components/modern/filter-bar";
import { Button } from "@/shared/ui/button";
import { ClawbackAddendumDialog } from "../components/clawback-dialog";

/** Newest approved commission first; held and approved-unpaid rows rise ahead on the same date. */
const COMMISSION_ORDER: TableOrder<CommissionView> = {
  date: (row) => row.approvedAt,
  attention: (row) => (row.status === "on_hold" ? 2 : row.status === "approved" ? 1 : 0),
};

type DialogState = { kind: "adjust" | "cancel" | "hold" | "payout" | "payEarly" | "void"; commission: CommissionView } | null;

/** Payout filter options added to the status filter for payout staff. */
const PAYOUT_FILTERS: Record<string, { label: string; matches: (item: CommissionView) => boolean }> = {
  ready: { label: "Ready to pay", matches: readyToPay },
  awaiting: { label: "Waiting for confirmation", matches: awaitingConfirmation },
};

/**
 * Commissions tab of the Commissions area: everyone with the commissions grant sees the records their scope allows;
 * workflow actions need commission.approve, and payout staff also get the month-end payout bar and per-row payout fixes.
 */
export function CommissionsPanel() {
  const canApprove = useOperation("commission.approve");
  const canPayout = useOperation("commission.payout");
  const canPayEarly = useOperation("commission.payout.early");
  const commissions = useCommissions();
  const isRowUnread = useUnreadRows<CommissionView>("commission");
  const markRead = useMarkRecordRead("commission");
  const action = useCommissionAction();
  const { confirmRun, dialog } = useConfirmRun();
  const [state, setState] = useState<DialogState>(null);
  const [detailId, setDetailId] = useState<string | null>(null);

  const all = useMemo(() => commissions.data ?? [], [commissions.data]);
  const totals = useMemo(() => {
    const sum = (status: CommissionView["status"]) => all.filter((item) => item.status === status).reduce((total, item) => total + item.amountCentavos, 0);
    return { approved: sum("approved"), held: sum("on_hold"), paid: sum("paid") };
  }, [all]);

  /** Workflow actions for a commission, in the row menu and the details sheet footer. */
  const itemsFor = (item: CommissionView): CommissionMenuItem[] => {
    const items: CommissionMenuItem[] = [];
    if (canPayEarly && item.status === "released" && !item.payout) items.push({ key: "payEarly", label: "Payout Early", tone: "success", icon: HandCoins, onClick: () => setState({ kind: "payEarly", commission: item }) });
    if (canPayout && readyToPay(item)) items.push({ key: "payout", label: "Record Payout", icon: HandCoins, onClick: () => setState({ kind: "payout", commission: item }) });
    if (canPayout && awaitingConfirmation(item)) {
      items.push({ key: "confirm", label: "Mark Paid", tone: "success", icon: Check, onClick: () => confirmRun({ title: "Mark Paid?", description: `Mark ${item.recipientName}'s commission as paid.`, confirmText: "Confirm", tone: "success", action: () => action.mutateAsync({ id: item.id, action: "confirm" }), successTitle: "Commission marked as Paid.", errorTitle: "Could not confirm" }) });
      if (item.status === "on_hold") items.push({ key: "void", label: "Void Payout", tone: "danger", icon: Ban, onClick: () => setState({ kind: "void", commission: item }) });
    }
    if (!canApprove) return items;
    if (canAdjustCommission(item)) items.push({ key: "adjust", label: "Adjust", tone: "warning", icon: SlidersHorizontal, onClick: () => setState({ kind: "adjust", commission: item }) });
    if (item.status === "on_hold") items.push({ key: "hold", label: "Resolve Hold", tone: "warning", icon: Clock, onClick: () => setState({ kind: "hold", commission: item }) });
    if (canCancelCommission(item)) items.push({ key: "cancel", label: "Cancel Commission", tone: "danger", icon: X, onClick: () => setState({ kind: "cancel", commission: item }) });
    return items;
  };
  const detail = detailId && !commissions.isLoading && !commissions.error ? all.find((item) => item.id === detailId) ?? null : null;
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [productFilter, setProductFilter] = useState("all");
  const statusOptions = useMemo(() => [
    ...optionsFrom("All statuses", all.map((item) => item.status), humanize),
    ...(canPayout ? Object.entries(PAYOUT_FILTERS).map(([value, { label }]) => ({ value, label })) : []),
  ], [all, canPayout]);
  const productOptions = useMemo(() => optionsFrom("All products", all.map((item) => item.product), humanize), [all]);
  const visible = useMemo(
    () =>
      all.filter(
        (item) =>
          (statusFilter === "all" || (PAYOUT_FILTERS[statusFilter]?.matches(item) ?? item.status === statusFilter)) &&
          (productFilter === "all" || item.product === productFilter) &&
          matchesSearch(search, item.recipientName, item.customerName, item.saleReference),
      ),
    [all, search, statusFilter, productFilter],
  );
  return (
    <>
      {dialog}
      <CommissionPayoutBar commissions={all} />
      <AdminStatGrid>
        <AdminStatCard label="Approved, Unpaid" value={<Money value={totals.approved} />} icon={BadgeCheck} tone="brand" />
        <AdminStatCard label="On Hold" value={<Money value={totals.held} />} icon={Clock} tone="warning" />
        <AdminStatCard label="Paid" value={<Money value={totals.paid} />} icon={CircleCheck} tone="success" />
        <AdminStatCard label="Records" value={all.length} icon={ReceiptText} tone="neutral" />
      </AdminStatGrid>
      <FilterBar
        search={search}
        onSearch={setSearch}
        searchLabel="Search commissions"
        filters={[
          { label: "Status filter", value: statusFilter, onChange: setStatusFilter, options: statusOptions },
          { label: "Product filter", value: productFilter, onChange: setProductFilter, options: productOptions },
        ]}
      />
      <QueryState isLoading={commissions.isLoading} error={commissions.error}>
        <DataTable
          data={visible}
          columns={COMMISSION_COLUMNS}
          getRowId={(row) => row.id}
          isRowUnread={isRowUnread}
          emptyText={all.length === 0 ? "No commissions yet." : "No commissions match the filters."}
          caption="Commissions"
          orderBy={COMMISSION_ORDER}
          onRowOpen={(row) => { markRead(row.id); setDetailId(row.id); }}
          getRowLabel={(row) => `Open commission for ${row.recipientName}`}
          rowActions={(row) => <RowActionsMenu itemName={`commission for ${row.recipientName}`} onOpen={() => markRead(row.id)} extraItems={itemsFor(row)} />}
          rowHasActions={(row) => itemsFor(row).length > 0}
        />
      </QueryState>
      {detail ? <ReadOpenedRecord type="commission" id={detail.id} /> : null}
      <CommissionDetailsSheet detail={detail} onClose={() => setDetailId(null)} items={detail ? itemsFor(detail) : []} />
      {state?.kind === "adjust" ? <AdjustDialog commission={state.commission} onClose={() => setState(null)} /> : null}
      <ReasonDialog open={state?.kind === "cancel"} title="Cancel Commission" description="A cancelled commission can no longer be paid. This is recorded in the audit history." confirmText="Cancel Commission" danger successText="Commission cancelled." onClose={() => setState(null)} onSubmit={(reason) => (state?.kind === "cancel" ? action.mutateAsync({ id: state.commission.id, action: "cancel", reason }) : Promise.resolve())} />
      {state?.kind === "hold" ? <HoldDialog commission={state.commission} onClose={() => setState(null)} /> : null}
      {state?.kind === "payout" ? <PayoutDialog commissions={[state.commission]} onClose={() => setState(null)} /> : null}
      {state?.kind === "payEarly" ? <PayEarlyDialog commission={state.commission} onClose={() => setState(null)} /> : null}
      <ReasonDialog open={state?.kind === "void"} title="Void Initiated Payout" description="The voided payout stays in the record." confirmText="Void Payout" danger successText="Payout voided."
        onClose={() => setState(null)} onSubmit={(reason) => (state?.kind === "void" ? action.mutateAsync({ id: state.commission.id, action: "void", reason }) : Promise.resolve())} />
    </>
  );
}

function recoveredOf(row: CommissionClawback): number {
  return row.recoveries.reduce((sum, item) => sum + item.amountCentavos, 0);
}

function recoveryText(item: CommissionClawback["recoveries"][number]): string {
  if (item.reference.startsWith("PAYOUT-OFFSET:")) return `Taken out of the payout: ${formatPeso(item.amountCentavos)}`;
  if (item.reference.startsWith("ALLOWANCE-OFFSET:")) return `Taken out of the allowance: ${formatPeso(item.amountCentavos)}`;
  return `Received ${formatPeso(item.amountCentavos)}, reference ${item.reference}`;
}

function recoveryStatus(row: CommissionClawback): string {
  return row.refundDueCentavos ? "Refund due" : row.writeOff ? "Not collected" : clawbackBalance(row) === 0 ? "Paid back" : "Owed";
}

/** Recovery is shown to people who approve commissions or who have commission records of their own. */
export function useCommissionRecoveryVisible(): boolean {
  const canApprove = useOperation("commission.approve");
  const commissions = useCommissions();
  return canApprove || (commissions.data ?? []).length > 0;
}

/**
 * Commission recovery (clawback) ledger, the Recovery tab. Visibility follows
 * `useCommissionRecoveryVisible`; collection and write-off follow their own operations.
 */
export function CommissionRecoveryPanel() {
  const canCollect = useOperation("commission.clawback.collect");
  const canWriteOff = useOperation("commission.clawback.writeOff");
  const canManageRates = useAccessSnapshot().can("commissions", "edit");
  const [addendumOpen, setAddendumOpen] = useState(false);
  const commissionsQuery = useCommissions();
  const commissions = useMemo(() => commissionsQuery.data ?? [], [commissionsQuery.data]);
  const enabled = useCommissionRecoveryVisible();
  const query = useCommissionClawbacks(enabled);
  const action = useCommissionClawbackAction();
  const [collecting, setCollecting] = useState<CommissionClawback | null>(null);
  const [writeOff, setWriteOff] = useState<CommissionClawback | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [reference, setReference] = useState("");
  const [error, setError] = useState<string>();
  // Memoized: TanStack renders cell functions as components, so a new columns
  // array on every render would remount every cell (and close an open row menu).
  const recoveryColumns = useMemo<ColumnDef<CommissionClawback, unknown>[]>(() => [
    { header: "Seller", cell: ({ row }) => <span className="tw:font-semibold">{commissions.find((item) => item.id === row.original.commissionId)?.recipientName ?? EMPTY}</span> },
    { header: "Reason", cell: ({ row }) => humanize(row.original.trigger) },
    { header: "Original Amount", cell: ({ row }) => <Money value={row.original.amountCentavos} /> },
    { header: "Balance", cell: ({ row }) => <Money value={clawbackBalance(row.original)} /> },
    { header: "Status", cell: ({ row }) => recoveryStatus(row.original) },
  ], [commissions]);
  if (!enabled) return null;
  const sellerOf = (row: CommissionClawback) => commissions.find((item) => item.id === row.commissionId)?.recipientName ?? EMPTY;
  const itemsFor = (row: CommissionClawback): CommissionMenuItem[] => {
    if (clawbackBalance(row) <= 0) return [];
    const items: CommissionMenuItem[] = [];
    if (canCollect) items.push({ key: "collect", label: "Payback Received", tone: "success", icon: HandCoins, onClick: () => { setDetailId(null); setError(undefined); setAmount(""); setReference(""); setCollecting(row); } });
    if (canWriteOff) items.push({ key: "writeOff", label: "Not Collected", tone: "danger", icon: CircleSlash, onClick: () => { setDetailId(null); setWriteOff(row); } });
    return items;
  };
  const detail = detailId ? (query.data ?? []).find((row) => row.id === detailId) ?? null : null;
  return (
    <section className="tw:grid tw:gap-3" aria-label="Commission paybacks">
      {canManageRates ? <div className="tw:flex tw:justify-end"><Button type="button" variant="outline" onClick={() => setAddendumOpen(true)}>Addendum Dates</Button></div> : null}
      <QueryState isLoading={query.isLoading} error={query.error}>
        <DataTable data={query.data ?? []} caption="Commission Paybacks" emptyText="No payback records." getRowId={(row) => row.id}
          onRowOpen={(row) => setDetailId(row.id)} getRowLabel={(row) => `Open payback for ${sellerOf(row)}`}
          rowActions={(row) => <RowActionsMenu itemName={`payback for ${sellerOf(row)}`} extraItems={itemsFor(row)} />}
          columns={recoveryColumns} />
      </QueryState>
      <RecordDetailsSheet
        open={detail !== null}
        onClose={() => setDetailId(null)}
        title={detail ? sellerOf(detail) : "Commission Paybacks"}
        subtitle={detail ? humanize(detail.trigger) : undefined}
        icon={<RotateCcw />}
        sections={detail ? [
          {
            title: "Payback",
            rows: [
              { label: "Reason", value: humanize(detail.trigger) },
              { label: "Status", value: recoveryStatus(detail) },
              { label: "Raised on", value: formatDate(detail.raisedDate) },
              { label: "Refund due", value: detail.refundDueCentavos ? <Money value={detail.refundDueCentavos} /> : null },
            ],
          },
          {
            title: "Amounts",
            rows: [
              { label: "Original amount", value: <Money value={detail.amountCentavos} /> },
              { label: "Paid back", value: <Money value={recoveredOf(detail)} /> },
              { label: "Balance", value: <Money value={clawbackBalance(detail)} /> },
              { label: "Reason for not collecting", value: detail.writeOff?.reason, wide: true },
            ],
          },
        ] : []}
        history={detail?.recoveries.map((item, index) => ({ key: `${item.date}-${index}`, when: formatDate(item.date), text: recoveryText(item) }))}
        footer={detail && itemsFor(detail).length > 0 ? menuItemButtons(itemsFor(detail)) : undefined}
      />
      {addendumOpen ? <ClawbackAddendumDialog onClose={() => setAddendumOpen(false)} /> : null}
      {collecting ? <FormDialog open title="Payback Received" submitText="Record Payback" pending={action.isPending} error={error}
        onClose={() => setCollecting(null)} onSubmit={() => {
          const amountCentavos = parsePesoToCentavos(amount);
          if (!amountCentavos) { setError("Enter the amount received."); return; }
          void action.mutateAsync({ kind: "collect", id: collecting.id, amountCentavos, reference })
            .then(() => setCollecting(null)).catch((failure: Error) => setError(failure.message));
        }}>
        <MoneyField label="Amount received" required value={amount} onChange={setAmount} />
        <TextField label="Payback reference" required value={reference} onChange={setReference} />
      </FormDialog> : null}
      <ReasonDialog open={writeOff !== null} title="Mark Balance as Not Collected" description="The original amount and collections stay in history." confirmText="Not Collected" danger
        successText="Marked as not collected." onClose={() => setWriteOff(null)}
        onSubmit={(reason) => writeOff ? action.mutateAsync({ kind: "writeOff", id: writeOff.id, reason }) : Promise.resolve()} />
    </section>
  );
}

