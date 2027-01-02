"use client";

import { EMPTY } from "@/shared/lib/empty-value";
import { useState } from "react";
import { useBulkCommissionPayout, useCommissionPayoutListAction, useCommissionPayoutLists, useOperation } from "@/data/business-queries";
import type { CommissionView } from "@/data/contracts/commission-repository";
import { Money } from "@/shared/components/modern/money";
import { Check, ListChecks } from "lucide-react";
import { DetailActions } from "@/shared/components/modern/detail-actions";
import { RowActionsMenu, type RowActionItem } from "@/shared/components/modern/row-menu";
import { useConfirmRun } from "@/shared/components/modern/use-confirm";
import { awaitingConfirmation, bulkSummary, NetPayout, PayoutDialog, readyToPay } from "../components/commission-shared";
import { useAccessSnapshot } from "@/data/access-snapshot";
import { leftToPay, payoutFileRows, type PayoutFileRow } from "@/modules/commissions/payout-file";
import { approvedIds, listPayouts } from "@/modules/commissions/payout-net";
import { manilaDateOf } from "@/shared/lib/dates";
import { formatDate } from "@/shared/lib/format-date";
import { ReportExport, type ReportColumn } from "../components/report-shell";
import { Button } from "@/shared/ui/button";
import { formatPeso } from "@/shared/lib/money";
import { RecordDetailsSheet } from "@/shared/components/modern/record-sheet";
import { ReadOpenedRecord, useUnreadRows } from "../notifications/record-read";
import { cn } from "@/shared/lib/utils";
import type { CommissionPayoutList } from "@/modules/commissions/types";

/** "2026-10" as "October 2026". */
function monthLabel(month: string): string {
  const [year, monthNumber] = month.split("-").map(Number);
  return new Date(Date.UTC(year, monthNumber - 1, 1)).toLocaleDateString("en-PH", { month: "long", year: "numeric", timeZone: "UTC" });
}

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;
const listTotal = (list: CommissionPayoutList) => list.entries.reduce((sum, item) => sum + item.amountCentavos, 0);

const FILE_COLUMNS: ReportColumn<PayoutFileRow>[] = [
  { header: "Seller", value: (row) => row.name },
  { header: "Accreditation Number", value: (row) => row.aaNumber ?? "" },
  { header: "Commission", value: (row) => formatPeso(row.grossCentavos) },
  { header: "Payback Taken Out", value: (row) => formatPeso(row.paybackCentavos) },
  { header: "Net", value: (row) => formatPeso(row.netCentavos) },
  { header: "Still to Pay", value: (row) => formatPeso(row.leftCentavos) },
  { header: "Check", value: (row) => (row.check ? "Check the payback by hand" : "") },
];

/** The list as a file, for whoever sends the money. It holds no bank details: the system keeps none for sellers here. */
function PayoutFile({ list, commissions }: { list: CommissionPayoutList; commissions: CommissionView[] }) {
  const rows = payoutFileRows(list, commissions);
  const sum = (key: "grossCentavos" | "paybackCentavos" | "netCentavos" | "leftCentavos") => formatPeso(rows.reduce((total, row) => total + row[key], 0));
  return (
    <ReportExport report="Payout List" fileName={`payout-list-${list.month}`} label="Download List" columns={FILE_COLUMNS} rows={rows} range={null}
      metadata={[`Month: ${monthLabel(list.month)}`, list.approvedAt ? `Approved on ${formatDate(manilaDateOf(list.approvedAt))}` : NOT_APPROVED]}
      totals={[
        { label: "List status", value: list.approvedAt ? "Approved" : "Not approved yet", detail: list.approvedAt ? undefined : NOT_APPROVED },
        { label: "Commission", value: sum("grossCentavos") }, { label: "Payback Taken Out", value: sum("paybackCentavos") },
        { label: "Net", value: sum("netCentavos") }, { label: "Still to Pay", value: sum("leftCentavos") },
      ]} />
  );
}
const NOT_APPROVED = "Not approved yet. Do not pay from this file.";

/**
 * Month-end payout bar at the top of the Commissions tab (doc 08 §11). Month close prepares
 * the list; staff approve it, record one payout for every ready commission, then confirm
 * disbursement. Each commission is still recorded and audited on its own, and only confirmed
 * disbursement makes it Paid. Held commissions are never confirmed in bulk (§11.6).
 */
export function CommissionPayoutBar({ commissions }: { commissions: CommissionView[] }) {
  const canPayout = useOperation("commission.payout");
  const canPrepare = useOperation("commission.payout.prepare");
  const canApprove = useOperation("commission.approve");
  const canReport = useAccessSnapshot().can("reports", "view");
  const lists = useCommissionPayoutLists(canPrepare);
  const isRowUnread = useUnreadRows<CommissionPayoutList>("commission");
  const listAction = useCommissionPayoutListAction();
  const bulk = useBulkCommissionPayout();
  const { confirmRun, dialog } = useConfirmRun();
  const [recording, setRecording] = useState(false);
  const [listId, setListId] = useState<string | null>(null);

  const pending = canPrepare && !lists.error ? (lists.data ?? []).filter((list) => !list.approvedAt) : [];
  const ready = canPayout ? commissions.filter(readyToPay) : [];
  const toConfirm = canPayout ? commissions.filter((item) => item.status === "approved" && awaitingConfirmation(item)) : [];
  const unpaid = new Set(commissions.filter((item) => item.status === "approved" && !item.payout).map(({ id }) => id));
  const approved = canPrepare && !lists.error ? (lists.data ?? []).filter((list) => list.approvedAt && approvedIds(list).some((id) => unpaid.has(id))) : [];
  const selectedList = [...pending, ...approved].find(({ id }) => id === listId);
  const totalsOf = (list: CommissionPayoutList) => {
    const sellers = listPayouts(list, commissions);
    const sum = (key: "grossCentavos" | "paybackCentavos" | "netCentavos") => sellers.reduce((total, row) => total + row[key], 0);
    return { sellers, gross: sum("grossCentavos"), payback: sum("paybackCentavos"), net: sum("netCentavos") };
  };
  const canDownload = canPayout && canReport;
  const leftTotal = (list: CommissionPayoutList) => leftToPay(list, commissions).reduce((total, row) => total + row.netCentavos, 0);
  const selectedTotals = selectedList ? totalsOf(selectedList) : null;

  function approve(list: CommissionPayoutList) {
    setListId(null);
    const { payback, net } = totalsOf(list);
    confirmRun({
      title: "Approve Payout List?", description: `Approve ${plural(list.entries.length, "commission")} from ${monthLabel(list.month)} (${formatPeso(listTotal(list))}) for payment. Paybacks owed by sellers with a signed addendum are taken out of their payouts automatically${payback ? `: ${formatPeso(payback)} payback, ${formatPeso(net)} to pay` : ""}.`,
      confirmText: "Approve List", tone: "success", action: () => listAction.mutateAsync({ kind: "approve", id: list.id }),
      successTitle: "Payout list approved.", errorTitle: "Could not approve",
    });
  }

  const actionsFor = (list: CommissionPayoutList): RowActionItem[] => canApprove
    ? [{ key: "approve", label: "Approve List", variant: "success", icon: Check, onClick: () => approve(list) }]
    : [];

  function confirmAll() {
    const ids = toConfirm.map(({ id }) => id);
    confirmRun({
      title: "Confirm Payouts?", description: `Mark ${plural(ids.length, "commission")} as Paid. Do this only after the money has reached each seller.`,
      confirmText: "Confirm All", tone: "success",
      action: async () => {
        const result = await bulk.mutateAsync({ kind: "confirm", ids });
        if (result.failed.length) throw new Error(bulkSummary(result, "confirmed"));
      },
      successTitle: `${ids.length} confirmed. They are now Paid.`, errorTitle: "Not all payments were confirmed",
    });
  }

  return (
    <>
      {dialog}
      {pending.length || approved.length || ready.length || toConfirm.length ? (
        <section aria-label="Month-end payout" className="tw:mb-5 tw:grid tw:gap-3 tw:rounded-lg tw:border tw:bg-card tw:p-4">
          {pending.map((list) => {
            const unread = isRowUnread(list);
            return (
              <div key={list.id} className={cn("tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-3", unread && "tw:rounded-md tw:bg-(--color-brand-soft)/70")}>
                <p className="tw:font-semibold">
                  {unread ? <span aria-hidden="true" className="tw:mr-2 tw:inline-block tw:size-2 tw:rounded-full tw:bg-destructive tw:align-middle" /> : null}
                  List for {monthLabel(list.month)}: {plural(list.entries.length, "commission")}, <Money value={listTotal(list)} />
                </p>
                <div className="tw:flex tw:flex-wrap tw:gap-2">
                  <Button type="button" variant="outline" aria-description={unread ? "Unread" : undefined} onClick={() => setListId(list.id)}>Review List</Button>
                  <RowActionsMenu itemName={`Payout list for ${monthLabel(list.month)}`} extraItems={actionsFor(list)} />
                </div>
              </div>
            );
          })}
          {approved.map((list) => (
            <div key={list.id} className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-3">
              <p className="tw:font-semibold">Approved list for {monthLabel(list.month)}: <Money value={leftTotal(list)} /> still to pay</p>
              <Button type="button" variant="outline" onClick={() => setListId(list.id)}>View Approved List</Button>
            </div>
          ))}
          {ready.length || toConfirm.length ? (
            <div className="tw:flex tw:flex-wrap tw:gap-2">
              {ready.length ? <Button type="button" onClick={() => setRecording(true)}>Record Payouts ({ready.length})</Button> : null}
              {toConfirm.length ? <Button type="button" variant="success" onClick={confirmAll}>Confirm Payouts ({toConfirm.length})</Button> : null}
            </div>
          ) : null}
        </section>
      ) : null}
      {selectedList ? <ReadOpenedRecord type="commission" id={selectedList.id} /> : null}
      <RecordDetailsSheet open={Boolean(selectedList)} title={selectedList ? `List for ${monthLabel(selectedList.month)}` : "Payout List"} onClose={() => setListId(null)}
        subtitle={selectedList?.approvedAt ? "Approved" : "Waiting for approval"} icon={<ListChecks />}
        sections={selectedList && selectedTotals ? [{
          title: "Payout List",
          rows: [
            { label: "Month", value: monthLabel(selectedList.month) },
            { label: "Commissions", value: selectedList.entries.length },
            { label: "Total amount", value: <Money value={listTotal(selectedList)} /> },
            ...(listTotal(selectedList) > selectedTotals.gross ? [{ label: "On hold, cancelled or not approved", value: <Money value={listTotal(selectedList) - selectedTotals.gross} /> }] : []),
            { label: selectedList.approvedAt ? "Payback taken out" : "Payback to take out", value: <Money value={selectedTotals.payback} /> },
            { label: selectedList.approvedAt ? "Net of this list" : "Net to pay", value: <Money value={selectedTotals.net} /> },
            ...(selectedList.approvedAt ? [{ label: "Still to pay", value: <Money value={leftTotal(selectedList)} /> }] : []),
          ],
        }, {
          title: selectedList.approvedAt ? "Still to Pay per Seller" : "Net to Pay per Seller",
          rows: (selectedList.approvedAt ? leftToPay(selectedList, commissions) : selectedTotals.sellers).map((row) => ({ label: row.name, value: <NetPayout row={row} /> })),
        }, {
          title: "Commissions",
          rows: selectedList.entries.map((entry) => {
            const commission = commissions.find(({ id }) => id === entry.commissionId);
            const label = commission ? `${commission.recipientName} · ${commission.saleReference ?? commission.customerName}`
              : `${entry.recipientName ?? EMPTY} · ${entry.saleLabel ?? EMPTY}`;
            return { label, value: <Money value={entry.amountCentavos} /> };
          }),
        }] : []}
        footer={selectedList && (canDownload || (canApprove && !selectedList.approvedAt)) ? <>
          {canDownload ? <PayoutFile list={selectedList} commissions={commissions} /> : null}
          {canApprove && !selectedList.approvedAt ? <DetailActions actions={actionsFor(selectedList)} /> : null}
        </> : undefined} />
      {recording ? <PayoutDialog commissions={ready} onClose={() => setRecording(false)} /> : null}
    </>
  );
}
