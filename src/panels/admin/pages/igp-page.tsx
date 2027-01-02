"use client";

import { ReadOpenedRecord, useUnreadRows } from "../notifications/record-read";

import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, BadgeCheck, Ban, Check, Crown, FileSignature, FileText, Gift, HandCoins, History, Info, KeyRound, Landmark, Plus, Receipt, ReceiptText, RefreshCw, ScrollText, ShieldAlert, Wrench, type LucideIcon } from "lucide-react";
import { DetailActions } from "@/shared/components/modern/detail-actions";
import { FilterBar } from "@/shared/components/modern/filter-bar";
import { matchesSearch } from "@/shared/lib/search";
import { useOperation } from "@/data/business-queries";
import { useAccessSnapshot } from "@/data/access-snapshot";
import type { IgpSaleView } from "@/data/contracts/igp-repository";
import type { TableOrder } from "@/shared/lib/table-order";
import { useIgpAction, useIgpRegister } from "@/data/igp-queries";
import { useEffectiveModuleIds } from "@/data/queries";
import { IGP_DOCUMENT_LABELS, IGP_BUYER_NO_POINTS_COPY } from "@/modules/igp/rules";
import { IGP_STAGE_LABELS } from "@/modules/igp/commissions";
import { commissionStatusLabel, type CommissionRole, type CommissionStage } from "@/modules/commissions/types";
import type { IgpDocumentKey, IgpStatus } from "@/modules/igp/types";
import { hasIgpReceiptToVerify } from "@/modules/reports/dashboard-metrics";
import { AdminPage } from "@/shared/components/admin";
import { BizBadge } from "@/shared/components/business/biz-badge";
import { DataTable, type ColumnDef } from "@/shared/components/modern/data-table";
import { Money } from "@/shared/components/modern/money";
import { QueryState } from "@/shared/components/modern/query-state";
import { RecordDetailsSheet } from "@/shared/components/modern/record-sheet";
import { RowActionsMenu, type RowActionItem } from "@/shared/components/modern/row-menu";
import { useConfirmRun } from "@/shared/components/modern/use-confirm";
import { EMPTY, displayValue } from "@/shared/lib/empty-value";
import { formatDate } from "@/shared/lib/format-date";
import { formatPeso, sumCentavos } from "@/shared/lib/money";
import { Button } from "@/shared/ui/button";
import { ReasonDialog } from "@/shared/components/modern/form-dialog";
import { IgpReceiptDialog, IgpRecordDetailDialog, IgpSaleDialog, IgpSettingsDialog } from "../components/igp-dialogs";


const STATUS_LABELS: Record<IgpStatus, string> = {
  pending: "Pending approval", approved: "Approved", defaulted: "Stopped Paying",
  cancelled: "Cancelled", replaced: "Replaced", pending_review: "Pending review",
};

/** A different icon for each document action, so the checklist buttons are distinguishable at a glance. */
const DOCUMENT_ICONS: Record<IgpDocumentKey, LucideIcon> = {
  reservation: FileText,
  cts: ScrollText,
  goodwill_grant: Gift,
  deed: Landmark,
  formal_grant: Crown,
  lease: KeyRound,
  spa: FileSignature,
};

type IgpDialog = "reissue" | "correct" | "cancel" | "default" | "document" | "receipt";

/** Row menu items carry the same shape as the detail footer, plus the next-step hint. */
type SaleAction = RowActionItem & { next?: boolean };

/** "Closing seller: Ana Cruz (40% collected)" on one commission line of a sale. One person can have both stages and both roles. */
const commissionLine = (item: { role: CommissionRole; recipientName: string; stage: CommissionStage }) =>
  `${item.role === "DSC" ? "Closing seller" : "Referrer"}: ${item.recipientName} (${IGP_STAGE_LABELS[item.stage]})`;

/** What the person creating older commissions must check before confirming. */
function createCommissionsText(sale: IgpSaleView): string {
  const due = sale.commission?.due ?? [];
  const total = formatPeso(sumCentavos(due.map((item) => item.amountCentavos)));
  return [
    `This creates ${due.length === 1 ? "1 commission" : `${due.length} commissions`}, total ${total}, in the current open month. First check that ${due.length === 1 ? "it was" : "they were"} not already paid outside the system.`,
    ...(due.some((item) => item.checkFirst) ? ["An earlier number of this sale already reached this stage. The amount shown is not reduced by money paid outside the system."] : []),
  ].join(" ");
}

function isClosedSale(sale: IgpSaleView) {
  return sale.status === "cancelled" || sale.status === "replaced" || sale.status === "pending_review";
}

/** Dialogs opened from the page heading buttons; the Sales area page owns their open state. */
export type IgpHeaderDialog = "record" | "accredit" | "threshold" | "grant-tiers";

function statusLabel(sale: IgpSaleView): string {
  return sale.defaultReviewDue ? "Due for stopped-paying review" : sale.status === "approved" && sale.closedDealDate ? "Confirmed Sale" : STATUS_LABELS[sale.status];
}

function SaleStatusBadge({ sale }: { sale: IgpSaleView }) {
  const status = sale.defaultReviewDue ? "on_hold" : sale.status === "approved" && sale.closedDealDate ? "confirmed" : sale.status;
  return <BizBadge status={status} label={statusLabel(sale)} />;
}

const REGISTER_COLUMNS: ColumnDef<IgpSaleView, unknown>[] = [
  { id: "seriesNumber", header: "Series Number", cell: ({ row }) => <span className="tw:font-semibold">{row.original.seriesNumber}</span> },
  { accessorKey: "buyerName", header: "Buyer" },
  { id: "project", header: "Project", meta: { className: "tw:hidden tw:md:table-cell" }, cell: ({ row }) => displayValue(row.original.project) },
  { id: "price", header: "Contract Price", meta: { className: "tw:hidden tw:sm:table-cell" }, cell: ({ row }) => <Money value={row.original.priceCentavos} /> },
  { id: "status", header: "Status", cell: ({ row }) => <span className="tw:flex tw:flex-wrap tw:gap-1"><SaleStatusBadge sale={row.original} />{hasIgpReceiptToVerify(row.original) ? <BizBadge status="pending" label="Receipt Waiting" /> : null}</span> },
];

/** Heading buttons of the IGP tab (Sales area). Same permissions as before; the area page opens the dialogs. */
/** Newest IGP sale first; sales under review rise ahead on the same date. */
const IGP_SALE_ORDER: TableOrder<IgpSaleView> = {
  date: (row) => row.date,
  attention: (row) => (row.status === "pending_review" ? 2 : 0),
};

export function IgpActions({ onOpen, onOpenHistory }: { onOpen: (dialog: IgpHeaderDialog) => void; onOpenHistory: () => void }) {
  const modules = useEffectiveModuleIds();
  const access = useAccessSnapshot();
  const canEnter = access.can("sales", "create");
  const canManage = useOperation("igp.manage");
  const register = useIgpRegister(modules.has("sales") || modules.has("finance")).data;
  if (!register) return null;
  return <DetailActions header actions={[
    canEnter && { key: "record", label: "Record Sale", next: true, icon: Receipt, onClick: () => onOpen("record") },
    canManage && { key: "accredit", label: "Record Accreditation", variant: "teal", icon: BadgeCheck, onClick: () => onOpen("accredit") },
    canManage && register.accreditations.length > 0 && { key: "history", label: "Approval History", variant: "indigo", icon: History, onClick: onOpenHistory },
    canManage && { key: "threshold", label: "Sale Rules", variant: "info", icon: Info, onClick: () => onOpen("threshold") },
    canManage && { key: "grant", label: "Card Levels", variant: "violet", icon: Crown, onClick: () => onOpen("grant-tiers") },
  ]} />;
}

export function IgpTab({ headerDialog, onHeaderDialogClose, historyOpen, onHistoryClose }: {
  headerDialog: IgpHeaderDialog | null; onHeaderDialogClose: () => void; historyOpen: boolean; onHistoryClose: () => void;
}) {
  const modules = useEffectiveModuleIds();
  const canEnter = useOperation("igp.enter");
  const canManage = useOperation("igp.manage");
  const canSubmit = useOperation("payments.submit");
  const canVerify = useOperation("finance.verify");
  const isRowUnread = useUnreadRows("sale");
  const registerQuery = useIgpRegister(modules.has("sales") || modules.has("finance"));
  const [selected, setSelected] = useState<string | null>(null);
  const { confirmRun, dialog: confirmation } = useConfirmRun();
  const action = useIgpAction();
  const [dialog, setDialog] = useState<IgpDialog | null>(null);
  // The sale of an open form. Kept apart from `selected`, so a form opened from the row menu does not open the detail panel over itself.
  const [formId, setFormId] = useState<string | null>(null);
  const [document, setDocument] = useState<IgpDocumentKey>();
  const [rejectingReceipt, setRejectingReceipt] = useState<string | null>(null);
  const [creatingId, setCreatingId] = useState<string | null>(null);
  const register = registerQuery.data;
  const [search, setSearch] = useState("");
  const requestedStatus = useSearchParams()?.get("status") ?? "all";
  const [statusFilter, setStatusFilter] = useState(() => (requestedStatus === "receipts-to-verify" || requestedStatus === "no-payment" || requestedStatus in STATUS_LABELS ? requestedStatus : "all"));
  const visibleSales = useMemo(
    () => (register?.sales ?? []).filter((item) => (statusFilter === "all" || (statusFilter === "receipts-to-verify" ? hasIgpReceiptToVerify(item) : statusFilter === "no-payment" ? item.defaultReviewDue : item.status === statusFilter)) && matchesSearch(search, item.seriesNumber, item.buyerName, item.project, item.unit)),
    [register, search, statusFilter],
  );
  const statusOptions = [{ value: "all", label: "All statuses" }, { value: "receipts-to-verify", label: "Receipts to verify" }, { value: "no-payment", label: "No payment for 90 days" }, ...(Object.keys(STATUS_LABELS) as IgpStatus[]).map((value) => ({ value, label: STATUS_LABELS[value] }))];
  const sale = register?.sales.find(({ id }) => id === selected);
  const formSale = register?.sales.find(({ id }) => id === formId);
  const creatingSale = register?.sales.find(({ id }) => id === creatingId);
  const closed = sale ? isClosedSale(sale) : false;
  const openForm = (id: string, form: IgpDialog) => { setFormId(id); setDialog(form); };
  const close = () => { setDialog(null); setFormId(null); };
  const receipts = sale?.receipts ?? [];
  const sellerAccreditations = canManage && sale ? (register?.accreditations ?? []).filter(({ memberId }) => memberId === sale.sellerMemberId) : [];
  const sellerName = (memberId: string) => register?.sellers.find(({ value }) => value === memberId)?.label ?? "Former seller";
  const membership = sale ? register?.buyerMemberships.find(({ saleId }) => saleId === sale.id) : undefined;

  const saleActions = (item: IgpSaleView): SaleAction[] => {
    const closed = isClosedSale(item);
    const items: Array<SaleAction | null> = [
      !closed && canManage && item.status === "pending" ? { key: "approve", label: "Approve Sale", next: true, variant: "success", icon: Check, onClick: () => confirmRun({
        title: "Approve Property Sale (IGP)?", description: "Finance can approve receipts after the sale is approved.", confirmText: "Approve Sale", tone: "success",
        action: () => action.mutateAsync({ type: "approve", id: item.id }), successTitle: "Property sale (IGP) approved.", errorTitle: "Could not approve the property sale (IGP).",
      }) } : null,
      !closed && canSubmit ? { key: "receipt", label: "Add Receipt", next: true, icon: ReceiptText, onClick: () => openForm(item.id, "receipt") } : null,
      item.commission?.due.length ? { key: "commissions", label: "Create Commissions", variant: "success", icon: HandCoins, onClick: () => setCreatingId(item.id) } : null,
      !closed && canEnter && !item.stage1Date && (canManage || item.collectedCentavos === 0) ? { key: "correct", label: "Correct Sale", variant: "warning", icon: Wrench, onClick: () => openForm(item.id, "correct") } : null,
      !closed && canManage ? { key: "reissue", label: "Reissue Number", variant: "rose", icon: RefreshCw, onClick: () => openForm(item.id, "reissue") } : null,
      item.replacesId ? { key: "previous", label: "Previous Number", variant: "indigo", icon: ArrowLeft, onClick: () => setSelected(item.replacesId) } : null,
      item.replacedById ? { key: "replacement", label: "New Number", next: closed, variant: "violet", icon: Plus, onClick: () => setSelected(item.replacedById) } : null,
      !closed && canManage && item.defaultReviewDue ? { key: "default", label: "Stopped Paying", variant: "burgundy", icon: ShieldAlert, onClick: () => openForm(item.id, "default") } : null,
      !closed && canManage ? { key: "cancel", label: "Cancel Sale", variant: "destructive", icon: Ban, onClick: () => openForm(item.id, "cancel") } : null,
    ];
    return items.filter((entry): entry is SaleAction => entry !== null);
  };
  const footer = sale ? <DetailActions actions={saleActions(sale)} /> : undefined;

  return (
    <AdminPage anyOf={["sales", "finance"]} title="Property Sales" crumbs={[{ label: "Sales" }, { label: "Property Sales" }]} embedded>
      <QueryState isLoading={registerQuery.isLoading} error={registerQuery.error}>
        {register && <>
          <FilterBar search={search} onSearch={setSearch} searchLabel="Search property sales (IGP)" searchPlaceholder="Series number, buyer, project or unit" filters={[{ label: "Status filter", value: statusFilter, onChange: setStatusFilter, options: statusOptions }]} />
          <DataTable isRowUnread={isRowUnread} data={visibleSales} columns={REGISTER_COLUMNS} getRowId={({ id }) => id} caption="Property Sales" orderBy={IGP_SALE_ORDER}
            emptyText={register.sales.length === 0 ? "No property sales (IGP) are available." : "No property sales (IGP) match the filters."}
            onRowOpen={(row) => setSelected(row.id)}
            getRowLabel={(row) => `Open property sale (IGP) ${row.seriesNumber}`}
            rowActions={(row) => <RowActionsMenu itemName={row.seriesNumber} extraItems={saleActions(row)} />} />
          {canManage && <RecordDetailsSheet open={historyOpen} onClose={onHistoryClose} title="JA&D Accreditation History"
            sections={register.accreditations.map((item) => ({
              title: item.number,
              rows: [
                { label: "Seller", value: sellerName(item.memberId) },
                { label: "Approved", value: formatDate(item.approvedDate) },
                { label: "Valid until", value: formatDate(item.validUntil) },
                { label: "Replaces", value: item.replaces },
              ],
            }))} />}
          <ReadOpenedRecord type="sale" id={registerQuery.isSuccess ? sale?.id : null} />
          <RecordDetailsSheet open={sale !== undefined} onClose={() => setSelected(null)} size="lg"
            title={sale?.seriesNumber ?? "Property sale (IGP)"}
            subtitle={sale?.buyerName}
            badge={sale ? <SaleStatusBadge sale={sale} /> : undefined}
            sections={sale ? [
              {
                title: "Sale",
                rows: [
                  { label: "Project", value: sale.project },
                  { label: "Unit or lot", value: sale.unit },
                  { label: "Property owner", value: sale.propertyOwner },
                  { label: "Contract price", value: <Money value={sale.priceCentavos} /> },
                  { label: "Approved collections", value: <Money value={sale.collectedCentavos} /> },
                  { label: "Closing seller reference", value: `${sale.seriesNumber} - ${sale.sellerJadNumber}` },
                  { label: "Referrer", value: sale.referrerName ?? (sale.referrerMemberId ? "Recorded" : EMPTY) },
                  { label: "Confirmed Sale", value: sale.closedDealDate ? formatDate(sale.closedDealDate) : `At ${sale.thresholdBp / 100}% approved` },
                  ...(sale.grantTier !== undefined ? [{ label: "VIP Grant card level", value: sale.grantTier ?? "None (below the lowest price)" }] : []),
                  { label: "Stage 1", value: sale.stage1Date ? formatDate(sale.stage1Date) : "At 40% approved" },
                  { label: "Full payment", value: sale.fullPaymentDate ? formatDate(sale.fullPaymentDate) : "At 100% approved" },
                  ...(sale.refund ? [{ label: "Refund", value: <><Money value={sale.refund.amountCentavos} />{sale.refund.date ? ` on ${formatDate(sale.refund.date)}` : ""}</> }] : []),
                ],
              },
              ...(sale.expiryReminders.length > 0 || sale.commissionReviewReason ? [{
                title: "Needs Attention",
                rows: [
                  ...sale.expiryReminders.map(({ party, validUntil }) => ({ label: `${party} JA&D accreditation`, value: `Expired ${formatDate(validUntil)}. Remind the seller to renew with JA&D.` })),
                  ...(sale.commissionReviewReason ? [{ label: "Commission needs review", value: sale.commissionReviewReason }] : []),
                ],
              }] : []),
              ...(membership ? [{
                title: "IGP Buyer Membership",
                rows: [
                  { label: "Series Number", value: membership.seriesNumber },
                  { label: "Card level", value: membership.tier ?? "None (below the lowest price)" },
                  { label: "Grant signed", value: formatDate(membership.grantSignedDate) },
                  { label: "Status", value: "Recorded" },
                  { label: "Stay Points", value: `None. ${IGP_BUYER_NO_POINTS_COPY}` },
                ],
              }] : []),
              ...(sellerAccreditations.length > 0 ? [{
                title: "JA&D Accreditation History",
                rows: sellerAccreditations.map((item) => ({
                  label: item.number,
                  value: `Approved ${formatDate(item.approvedDate)} · Valid until ${formatDate(item.validUntil)}${item.replaces ? ` · Replaces ${item.replaces}` : ""}`,
                })),
              }] : []),
              {
                title: "Receipts",
                layout: "list",
                rows: receipts.length === 0 ? [{ label: "Receipts", value: "No receipts are linked to this Series Number." }]
                  : receipts.map((receipt) => ({
                    label: receipt.documentNo ?? receipt.referenceNo ?? "Receipt",
                    value: <span className="tw:flex tw:flex-wrap tw:items-center tw:gap-2">
                      {formatDate(receipt.paidDate)} · {receipt.method}
                      <Money value={receipt.amountCentavos} />
                      <BizBadge status={receipt.status} label={receipt.status === "verified" ? "Approved" : undefined} />
                      {receipt.countedDate && <span>Counted {formatDate(receipt.countedDate)}</span>}
                      {receipt.decisionReason && <span>{receipt.decisionReason}</span>}
                      {(!closed || sale.status === "cancelled") && canVerify && receipt.status === "submitted" && <>
                        {!closed && sale.status !== "pending" && <Button size="sm" variant="success" disabled={action.isPending} onClick={() => confirmRun({
                          title: "Verify IGP receipt?", description: "This receipt will count toward approved collections.", confirmText: "Verify", tone: "success",
                          action: () => action.mutateAsync({ type: "verifyReceipt", saleId: sale.id, receiptId: receipt.id }),
                          successTitle: "Receipt verified.", errorTitle: "Could not verify the receipt.",
                        })}>Verify</Button>}
                        <Button size="sm" variant="destructive" disabled={action.isPending} onClick={() => setRejectingReceipt(receipt.id)}>Reject</Button>
                      </>}
                    </span>,
                  })),
              },
              ...(sale.commission ? [{
                title: "Commissions",
                layout: "list" as const,
                rows: [
                  ...sale.commission.rows.map((item) => ({
                    label: commissionLine(item),
                    value: <span className="tw:flex tw:flex-wrap tw:items-center tw:gap-2">
                      <Money value={item.amountCentavos} />
                      <BizBadge status={item.status} label={commissionStatusLabel(item.status)} />
                    </span>,
                  })),
                  ...sale.commission.due.map((item) => ({
                    label: commissionLine(item),
                    value: <span className="tw:flex tw:flex-wrap tw:items-center tw:gap-2"><Money value={item.amountCentavos} />Not created yet</span>,
                  })),
                  ...(sale.commission.problem ? [{ label: "Cannot be created", value: sale.commission.problem }] : []),
                  ...(sale.commission.rows.length + sale.commission.due.length === 0 && !sale.commission.problem
                    ? [{ label: "Commissions", value: "No commission yet. 40% of it is created when approved payments reach 40%, and the rest at full payment." }] : []),
                ],
              }] : []),
              {
                title: "Document Checklist",
                layout: "list",
                rows: sale.documents.map(({ key, signedDate, signers }) => {
                  const { name, signedBy } = IGP_DOCUMENT_LABELS[key];
                  const DocumentIcon = DOCUMENT_ICONS[key];
                  return {
                    label: name,
                    value: signedDate ? `Signed ${formatDate(signedDate)} by ${signers}` : `Waiting for ${signedBy}`,
                      action: canEnter && !closed ? <Button variant={signedDate ? "warning" : "default"} size="sm" className="tw:min-h-11 tw:sm:min-h-8" aria-label={`${signedDate ? "Edit" : "Record"} Signature for ${name}`} onClick={() => { setDocument(key); openForm(sale.id, "document"); }}><DocumentIcon aria-hidden="true" />{signedDate ? "Edit Signature" : "Record Signature"}</Button> : null,
                  };
                }),
              },
            ] : []}
            footer={footer} />
          {headerDialog === "record" && <IgpSaleDialog mode="record" register={register} canManage={canManage} onClose={onHeaderDialogClose} />}
          {(dialog === "correct" || dialog === "reissue") && formSale && <IgpSaleDialog mode={dialog} register={register} sale={formSale} canManage={canManage} onClose={close} />}
          {(headerDialog === "accredit" || headerDialog === "threshold" || headerDialog === "grant-tiers") && <IgpSettingsDialog mode={headerDialog} register={register} onClose={onHeaderDialogClose} />}
          {formSale && (dialog === "cancel" || dialog === "default" || dialog === "document") &&
            <IgpRecordDetailDialog sale={formSale} mode={dialog} documentKey={document} onClose={close} />}
          {formSale && dialog === "receipt" && <IgpReceiptDialog sale={formSale} onClose={close} />}
          {creatingSale && <ReasonDialog open title="Create Commissions?" description={createCommissionsText(creatingSale)} placeholder="Why are these created now?"
            confirmText="Create Commissions" successText="Commissions created." tone="success" onClose={() => setCreatingId(null)}
            onSubmit={(reason) => action.mutateAsync({ type: "createCommissions", id: creatingSale.id, reason })} />}
          {sale && rejectingReceipt && <ReasonDialog placeholder="Why is this receipt not valid?" open title="Reject IGP receipt" description="A rejected receipt stays in history and never counts toward collections."
            confirmText="Reject" successText="Receipt rejected." danger onClose={() => setRejectingReceipt(null)}
            onSubmit={(reason) => action.mutateAsync({ type: "rejectReceipt", saleId: sale.id, receiptId: rejectingReceipt, reason })} />}
        </>}
      </QueryState>
      {confirmation}
    </AdminPage>
  );
}
