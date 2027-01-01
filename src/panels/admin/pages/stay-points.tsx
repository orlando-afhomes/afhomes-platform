"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { Ban, Check, Clock, Coins, Gift, ReceiptText, Search, TriangleAlert, Undo2, Wallet } from "lucide-react";
import { useOperation, useStayPoints, useStayPointsAction, useStayPointsVenues, useVipProducts } from "@/data/business-queries";
import { useAccessSnapshot } from "@/data/access-snapshot";
import { LatePaymentsPanel } from "../components/late-panel";
import { useTierDisplayName } from "../components/use-name";
import type { MembershipPoints } from "@/data/contracts/stay-points";
import type { PointsUseLine } from "@/modules/customer-portal/points-use";
import { manilaToday } from "@/modules/accreditation/dates";
import { BillDialog, StayPointsDialog, type LoyaltyHolder, type StayPointsDialogKind } from "../components/points-dialog";
import type { GiftLedgerEntry, PointsTranche, ResortSpend, WaiverRequest } from "@/modules/stay-points/types";
import { AdminStatCard, AdminStatGrid, AreaPage } from "@/shared/components/admin";
import { BizBadge } from "@/shared/components/business/biz-badge";
import { DataTable, type ColumnDef } from "@/shared/components/modern/data-table";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { ReasonDialog } from "@/shared/components/modern/form-dialog";
import { InfoGrid, InfoItem } from "@/shared/components/modern/info-grid";
import { Money } from "@/shared/components/modern/money";
import { QueryState } from "@/shared/components/modern/query-state";
import { DetailActions, type DetailAction } from "@/shared/components/modern/detail-actions";
import { RecordDetailsSheet, type DetailSection } from "@/shared/components/modern/record-sheet";
import { ReadOpenedRecord, useUnreadRows } from "../notifications/record-read";
import { RowActionsMenu, type RowActionItem } from "@/shared/components/modern/row-menu";
import { PointsDialog } from "../components/vip-changes";
import { PosUploadButton } from "../components/pos-upload";
import { useVipTabs, VipWorkPanel } from "../components/vip-work";
import { ToneBadge, StatusBadge } from "@/shared/components/modern/status-badge";
import { useConfirmRun } from "@/shared/components/modern/use-confirm";
import { SelectField } from "@/shared/forms/modern";
import { initialsOf } from "@/shared/forms/formatting/text";
import { addYearsToDate } from "@/shared/lib/dates";
import { EMPTY } from "@/shared/lib/empty-value";
import { formatDate } from "@/shared/lib/format-date";
import { cn } from "@/shared/lib/utils";
import { Alert, AlertDescription } from "@/shared/ui/alert";
import { Avatar, AvatarFallback } from "@/shared/ui/avatar";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { useAdminAreaTabAccess } from "../use-navigation";
import { MemberReceiptsPanel } from "./member-receipts";

export const GIFT_ACTIONS: Record<GiftLedgerEntry["type"], string> = {
  release: "Given", waiver_release: "Given by exception", expiry: "Expired", transfer: "Lost on transfer", carry_in: "Carried from old card", held: "Held for upgrade", correction: "Corrected",
};

const dayType = (entry: GiftLedgerEntry) => (entry.bucket === "weekday" ? "Weekday" : "Weekend");
// Corrections repeat per gift, so their reference tells them apart.
const entryKey = (entry: GiftLedgerEntry) => `${entry.tranche}:${entry.bucket}:${entry.type}:${entry.type === "correction" ? entry.reference : ""}`;
const count = (value: number | undefined) => (value ?? 0).toLocaleString("en-PH");
const decisionLabel = (waiver: WaiverRequest) => (waiver.decision ? (waiver.decision.granted ? "Approved" : "Declined") : "Pending");
const decisionStatus = (waiver: WaiverRequest) => waiver.decision ? (waiver.decision.granted ? "approved" : "declined") : "pending";

/**
 * Plain-word status of a yearly gift. A gift that is due while a payment hold lasts is Paused; it
 * is released when the hold ends (doc 09 section 17.2). "Not earned" is the Non-Activated outcome.
 */
function giftStatus(tranche: PointsTranche, financialHold: boolean, today: string): { label: string; status: string } {
  switch (tranche.status) {
    case "released": return { label: "Given", status: "active" };
    case "released_by_waiver": return { label: "Given by exception", status: "released_by_waiver" };
    case "forfeited": return { label: "Lost", status: "forfeited" };
    case "non_activated": return { label: "Not earned", status: "non_activated" };
    case "late_held": return { label: "Held (late payments)", status: "on_hold" };
    default: return financialHold && tranche.dueDate <= today ? { label: "Paused", status: "on_hold" } : { label: "Waiting", status: "pending" };
  }
}

/** Qualifying spend against the yearly minimum, with the peso values as text. */
function SpendProgress({ spent, minimum }: { spent: number; minimum: number }) {
  const percent = minimum > 0 ? Math.min(100, Math.round((spent * 100) / minimum)) : 0;
  return (
    <div className="tw:flex tw:min-w-40 tw:flex-col tw:gap-1">
      <div role="progressbar" aria-label="Spending that counts" aria-valuemin={0} aria-valuemax={minimum} aria-valuenow={Math.min(spent, minimum)} className="tw:h-2 tw:overflow-hidden tw:rounded-full tw:bg-muted">
        <div className={cn("tw:h-full tw:rounded-full", spent >= minimum ? "tw:bg-success" : "tw:bg-primary")} style={{ width: `${percent}%` }} />
      </div>
      <span className="tw:text-xs tw:whitespace-nowrap tw:text-muted-foreground"><Money value={spent} /> of <Money value={minimum} /></span>
    </div>
  );
}

const trancheColumns = (financialHold: boolean, today: string): ColumnDef<PointsTranche, unknown>[] => [
  { id: "year", header: "Year", cell: ({ row }) => <span className="tw:font-semibold">{`Year ${row.original.number}`}</span> },
  { id: "due", header: "Due Date", cell: ({ row }) => formatDate(row.original.dueDate) },
  { id: "spend", header: "Spend", cell: ({ row }) => <SpendProgress spent={row.original.qualifyingCentavos} minimum={row.original.minimumCentavos} /> },
  {
    id: "status", header: "Status",
    cell: ({ row }) => { const status = giftStatus(row.original, financialHold, today); return <StatusBadge status={status.status} label={status.label} />; },
  },
  { id: "released", header: "Given on", cell: ({ row }) => formatDate(row.original.releaseDate) },
];

const giftColumns: ColumnDef<GiftLedgerEntry, unknown>[] = [
  { id: "date", header: "Date", cell: ({ row }) => formatDate(row.original.date) },
  { id: "gift", header: "Gift", cell: ({ row }) => `Year ${row.original.tranche}` },
  { id: "type", header: "Type", cell: ({ row }) => dayType(row.original) },
  { id: "action", header: "Action", cell: ({ row }) => GIFT_ACTIONS[row.original.type] },
  { id: "points", header: "Points", cell: ({ row }) => <span className="tw:font-semibold">{count(row.original.points)}</span> },
];

const USE_ACTIONS: Record<PointsUseLine["kind"], string> = { reserved: "Reserved", used: "Used", returned: "Returned", lost: "Lost" };
const signed = (value: number, day: string) => (value ? [`${value > 0 ? "+" : "−"}${count(Math.abs(value))} ${day}`] : []);
const useColumns: ColumnDef<PointsUseLine, unknown>[] = [
  { id: "date", header: "Date", cell: ({ row }) => formatDate(row.original.date) },
  { id: "number", header: "Number", cell: ({ row }) => <span className="tw:font-semibold">{row.original.reference || EMPTY}</span> },
  { id: "place", header: "Room Or Counter", cell: ({ row }) => row.original.place || EMPTY },
  { id: "action", header: "Action", cell: ({ row }) => USE_ACTIONS[row.original.kind] },
  { id: "points", header: "Points", cell: ({ row }) => <span className="tw:font-semibold">{[...signed(row.original.weekday, "weekday"), ...signed(row.original.weekend, "weekend")].join(", ")}</span> },
];

/** A bill that was refused before approval is stored as voided; staff see the word of the action. */
const BillStatus = ({ bill }: { bill: ResortSpend }) => <BizBadge status={bill.status} label={bill.status === "voided" ? "Declined" : undefined} />;

const billColumns: ColumnDef<ResortSpend, unknown>[] = [
  { id: "or", header: "Official Receipt", cell: ({ row }) => <span className="tw:font-semibold">{row.original.verificationRef ?? EMPTY}</span> },
  { id: "date", header: "Bill Date", cell: ({ row }) => formatDate(row.original.date) },
  { id: "spend", header: "Amount", cell: ({ row }) => <Money value={row.original.amountCentavos} /> },
  { id: "status", header: "Status", cell: ({ row }) => <BillStatus bill={row.original} /> },
];

const waiverColumns: ColumnDef<WaiverRequest, unknown>[] = [
  { id: "year", header: "Year", cell: ({ row }) => <span className="tw:font-semibold">{`Year ${row.original.tranche}`}</span> },
  { id: "date", header: "Request Received", cell: ({ row }) => formatDate(row.original.date) },
  { id: "ground", header: "Ground", cell: ({ row }) => row.original.ground },
  { id: "status", header: "Decision", cell: ({ row }) => <StatusBadge status={decisionStatus(row.original)} label={decisionLabel(row.original)} /> },
  { id: "release", header: "Given on", cell: ({ row }) => formatDate(row.original.decision?.releaseDate ?? null) },
];

type Waiting<T> = T & { customerName: string };
/** What still waits on any card, oldest first, for staff who have not picked a cardholder yet. */
const waitingOf = <T extends { date: string }>(list: readonly MembershipPoints[], of: (item: MembershipPoints) => T[]): Waiting<T>[] =>
  list.flatMap((item) => of(item).map((row) => ({ ...row, customerName: item.customerName }))).sort((a, b) => a.date.localeCompare(b.date));
const cardholderColumn = { id: "cardholder", header: "Cardholder", cell: ({ row }: { row: { original: { customerName: string } } }) => <span className="tw:font-semibold">{row.original.customerName}</span> };
const waitingBillColumns = [cardholderColumn, ...billColumns.slice(0, 3)] as ColumnDef<Waiting<ResortSpend>, unknown>[];
const waitingWaiverColumns = [cardholderColumn, ...waiverColumns.slice(0, 3)] as ColumnDef<Waiting<WaiverRequest>, unknown>[];

type Picker = { picked: string | undefined; setPicked: (id: string) => void };
const PickerContext = createContext<Picker | null>(null);

/** Shares the chosen membership between the picker and the Welcome Gift, Resort bills and Waivers panels. */
export function StayPointsMembershipProvider({ children }: { children: ReactNode }) {
  const [picked, setPicked] = useState<string | undefined>();
  const value = useMemo(() => ({ picked, setPicked }), [picked]);
  return <PickerContext.Provider value={value}>{children}</PickerContext.Provider>;
}

/** The chosen membership's points. Nobody is chosen until staff pick a cardholder. Without a provider, each panel keeps its own choice. */
function useSelectedMembership() {
  const shared = useContext(PickerContext);
  const [localPicked, setLocalPicked] = useState<string | undefined>();
  const points = useStayPoints();
  const picked = shared ? shared.picked : localPicked;
  const list = points.data ?? [];
  const current = list.find((item) => item.membershipId === picked);
  // A product that allows supplementary holders (Gold today) lets staff choose the holder.
  const products = useVipProducts();
  const supplementary = ((products.data ?? []).find((item) => item.code === current?.productCode)?.supplementaryHolders ?? 0) > 0;
  return { points, list, current, supplementary, setPicked: shared ? shared.setPicked : setLocalPicked };
}

/** Name, tier, card number and dates of the chosen cardholder, plus the payment-hold alert when one applies. */
function CardholderSummary({ current }: { current: MembershipPoints }) {
  const tierName = useTierDisplayName();
  const claimDate = current.cardClaimDate ?? null;
  const secondAnniversary = claimDate ? addYearsToDate(claimDate, 2) : null;
  const padDate = current.ledger?.padDate;
  const pointsStart = padDate
    ? formatDate(padDate)
    : secondAnniversary ? `Starts at the first stay, or on ${formatDate(secondAnniversary)}` : "Starts at the first stay, or two years after the card is claimed";
  return (
    <>
      <Card aria-label="Cardholder summary">
        <div className="tw:flex tw:items-center tw:gap-4">
          <Avatar className="tw:size-14 tw:bg-primary/10 tw:text-lg tw:text-primary"><AvatarFallback>{initialsOf(current.customerName)}</AvatarFallback></Avatar>
          <div className="tw:min-w-0">
            <p className="tw:m-0 tw:truncate tw:text-lg tw:font-semibold">{current.customerName}</p>
            <div className="tw:mt-1 tw:flex tw:flex-wrap tw:items-center tw:gap-2">
              <ToneBadge tone="info">{tierName(current.productCode) ?? EMPTY}</ToneBadge>
              {current.financialHold ? <BizBadge status="on_hold" label="Payment Hold" /> : <BizBadge status={current.status} />}
            </div>
          </div>
        </div>
        <InfoGrid label="Cardholder details" columns={3}>
          <InfoItem term="Card number"><span className="tw:font-mono">{current.cardId ?? EMPTY}</span></InfoItem>
          <InfoItem term="Card claim date">{formatDate(claimDate)}</InfoItem>
          <InfoItem term="Points start date">{pointsStart}</InfoItem>
        </InfoGrid>
      </Card>
      {current.financialHold ? (
        <Alert variant="destructive" className="tw:border-destructive/40 tw:bg-destructive/10">
          <TriangleAlert aria-hidden="true" />
          <AlertDescription>Points are paused: this account has a payment hold. New gifts and stays resume when the hold is cleared.</AlertDescription>
        </Alert>
      ) : null}
    </>
  );
}

/** Cardholder search with its loading and empty states, then the chosen cardholder's summary. Shared by three tabs. */
export function StayPointsMembershipPicker() {
  const { points, list, current, setPicked } = useSelectedMembership();
  return (
    <QueryState isLoading={points.isLoading} error={points.error}>
      {list.length === 0 ? <InfoNote>No memberships with a VIP Number are visible.</InfoNote> : (
        <>
          <SelectField label="Find a cardholder" placeholder="Search by name or card number" value={current?.membershipId}
            options={list.map((item) => ({ value: item.membershipId, label: `${item.customerName} · ${item.cardId ?? EMPTY}` }))} onChange={setPicked} />
          {current ? <CardholderSummary current={current} /> : (
            <div className="tw:flex tw:flex-col tw:items-center tw:gap-3 tw:rounded-2xl tw:border tw:border-dashed tw:border-border tw:bg-card tw:px-6 tw:py-12 tw:text-center">
              <span aria-hidden="true" className="tw:flex tw:size-12 tw:items-center tw:justify-center tw:rounded-full tw:bg-(--color-brand-soft) tw:text-primary"><Search className="tw:size-5" /></span>
              <p className="tw:m-0 tw:text-muted-foreground">Pick a cardholder to see their yearly gifts and points.</p>
            </div>
          )}
        </>
      )}
    </QueryState>
  );
}

type GiftDetail = { kind: "tranche"; number: number } | { kind: "entry"; key: string };

/** Welcome Gift balances, yearly gifts and gift history of the chosen cardholder. */
export function WelcomeGiftPanel() {
  const { current } = useSelectedMembership();
  const [detail, setDetail] = useState<GiftDetail | null>(null);
  const [correcting, setCorrecting] = useState(false);
  const canCorrect = useOperation("vip.change.request");
  const today = useMemo(() => manilaToday(), []);
  const columns = useMemo(() => trancheColumns(current?.financialHold ?? false, today), [current?.financialHold, today]);
  if (!current) return null;
  const ledger = current.ledger;
  const balances = ledger?.balances;
  const padDate = formatDate(ledger?.padDate);
  const tranche = detail?.kind === "tranche" ? ledger?.tranches.find((item) => item.number === detail.number) : undefined;
  const entry = detail?.kind === "entry" ? ledger?.entries.find((item) => entryKey(item) === detail.key) : undefined;

  let sheetTitle = "Yearly gift";
  let sheetBadge: ReactNode;
  let sections: DetailSection[] = [];
  if (tranche) {
    const status = giftStatus(tranche, current.financialHold, today);
    sheetTitle = `Year ${tranche.number} gift`;
    sheetBadge = <StatusBadge status={status.status} label={status.label} />;
    sections = [{
      rows: [
        { label: "Spend period", value: `${formatDate(tranche.startDate)} to ${formatDate(tranche.endDate)}` },
        { label: "Due date", value: formatDate(tranche.dueDate) },
        { label: "Spending that counts", value: <Money value={tranche.qualifyingCentavos} /> },
        { label: "Minimum spend", value: <Money value={tranche.minimumCentavos} /> },
        { label: "Status", value: status.label },
        { label: "Given on", value: tranche.releaseDate ? formatDate(tranche.releaseDate) : null },
        { label: "Points start date", value: padDate },
      ],
    }];
  } else if (entry) {
    sheetTitle = `${GIFT_ACTIONS[entry.type]} · Year ${entry.tranche}`;
    sections = [{
      rows: [
        { label: "Date", value: formatDate(entry.date) },
        { label: "Gift", value: `Year ${entry.tranche}` },
        { label: "Type", value: dayType(entry) },
        { label: "Action", value: GIFT_ACTIONS[entry.type] },
        { label: "Points", value: count(entry.points) },
        { label: "Reference", value: entry.reference },
      ],
    }];
  }

  return (
    <>
      {canCorrect && ledger?.entries.some((item) => item.type === "release" || item.type === "waiver_release") ? (
        <div><Button type="button" variant="outline" onClick={() => setCorrecting(true)}>Correct Points</Button></div>
      ) : null}
      {correcting && ledger ? <PointsDialog membershipId={current.membershipId} ledger={ledger} onClose={() => setCorrecting(false)} /> : null}
      <AdminStatGrid columns={4}>
        <AdminStatCard label="Weekday Points Available" value={count(balances?.spendableWeekday)} icon={Wallet} tone="info" />
        <AdminStatCard label="Weekend Points Available" value={count(balances?.spendableWeekend)} icon={Coins} tone="violet" />
        <AdminStatCard label="Gifts Given" value={count(balances?.released)} icon={Gift} tone="success" />
        <AdminStatCard label="Points Used" value={count(balances?.redeemed)} icon={Clock} tone="accent" />
      </AdminStatGrid>
      <Card aria-label="Other points">
        <InfoGrid label="Other points" columns={3}>
          <InfoItem term="Reserved for upcoming stays">{count(balances?.reserved)}</InfoItem>
          <InfoItem term="Lost">{count(balances?.forfeited)}</InfoItem>
          <InfoItem term="Held for upgrade">{count((balances?.held ?? 0) + (current.heldFromOldCard ?? 0))}</InfoItem>
        </InfoGrid>
      </Card>
      <section aria-label="Yearly gifts" className="tw:flex tw:flex-col tw:gap-3">
        <h2 className="tw:m-0 tw:text-lg tw:font-semibold">Yearly Gifts</h2>
        {ledger?.projected ? <p className="tw:m-0 tw:text-sm tw:text-muted-foreground">Dates follow the deemed start date, two years after the card claim date, until the points start date is set.</p> : null}
        <DataTable data={ledger?.tranches ?? []} columns={columns} getRowId={(row) => String(row.number)} emptyText="Yearly gift dates appear once the points start date is set." caption="Yearly Gifts"
          onRowOpen={(row) => setDetail({ kind: "tranche", number: row.number })} getRowLabel={(row) => `Open year ${row.number} gift`} />
      </section>
      <section aria-label="Gift history" className="tw:flex tw:flex-col tw:gap-3">
        <h2 className="tw:m-0 tw:text-lg tw:font-semibold">Gift History</h2>
        <DataTable data={ledger?.entries ?? []} columns={giftColumns} getRowId={entryKey} emptyText="No gift movements recorded." caption="Gift History"
          onRowOpen={(row) => setDetail({ kind: "entry", key: entryKey(row) })} getRowLabel={(row) => `Open ${GIFT_ACTIONS[row.type].toLowerCase()} entry for year ${row.tranche}`} />
      </section>
      <section aria-label="Stays and counter slips" className="tw:flex tw:flex-col tw:gap-3">
        <h2 className="tw:m-0 tw:text-lg tw:font-semibold">Stays And Counter Slips</h2>
        <DataTable data={current.uses ?? []} columns={useColumns} getRowId={(row) => row.id} emptyText="No points used on stays or counter slips." caption="Stays And Counter Slips" />
      </section>
      <RecordDetailsSheet open={detail !== null && sections.length > 0} onClose={() => setDetail(null)} title={sheetTitle} subtitle={current.customerName} badge={sheetBadge} sections={sections} />
    </>
  );
}

/** Resort bill actions are available from both the row menu and details. */
export function ResortBillsPanel() {
  const { current, supplementary, points, list, setPicked } = useSelectedMembership();
  const isRowUnread = useUnreadRows<ResortSpend>("resort-spend");
  const action = useStayPointsAction();
  const access = useAccessSnapshot();
  const canEnter = access.can("stay-points", "create");
  const canApprove = useOperation("stay-points.approve");
  const canRefund = useOperation("stay-points.refund") && access.can("stay-points", "delete");
  const venues = useStayPointsVenues(canEnter);
  const { confirmRun, dialog: confirmation } = useConfirmRun();
  const [dialog, setDialog] = useState<StayPointsDialogKind | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [declineId, setDeclineId] = useState<string | null>(null);
  if (points.isLoading || points.error || !list.length) return null;
  if (!current) return (
    <section aria-label="Bills waiting for approval" className="tw:flex tw:flex-col tw:gap-3">
      <h2 className="tw:m-0 tw:text-lg tw:font-semibold">Waiting For Approval</h2>
      <DataTable data={waitingOf(list, (item) => item.spends.filter((bill) => bill.status === "submitted"))} columns={waitingBillColumns} getRowId={(row) => row.id} isRowUnread={isRowUnread}
        emptyText="No bills wait for approval." caption="Bills Waiting For Approval" onRowOpen={(row) => { setPicked(row.membershipId); setDetailId(row.id); }}
        getRowLabel={(row) => `Open resort bill ${row.verificationRef ?? formatDate(row.date)} of ${row.customerName}`} />
    </section>
  );

  const approve = (bill: ResortSpend) => confirmRun({
    title: "Approve This Resort Bill?", description: "Its amount will count toward the spending that counts in the period of its bill date.",
    confirmText: "Approve Bill", tone: "success", successTitle: "Resort bill approved.", errorTitle: "Could not approve the bill",
    action: () => action.mutateAsync({ action: "approve", spendId: bill.id }),
  });
  const mayApprove = (bill: ResortSpend) => canApprove && bill.status === "submitted";
  // Approving and declining belong to the same people; an approved bill is corrected only by a refund.
  const mayRefund = (bill: ResortSpend) => canRefund && bill.status === "verified";
  const billActions = (target: ResortSpend): (RowActionItem & { variant?: DetailAction["variant"]; next?: boolean })[] => [
    ...(mayApprove(target) ? [{ key: "approve", label: "Approve Bill", icon: Check, variant: "success" as const, next: true, onClick: () => approve(target) },
      { key: "decline", label: "Decline Bill", icon: Ban, tone: "danger" as const, variant: "destructive" as const, onClick: () => { setDetailId(null); setDeclineId(target.id); } }] : []),
    ...(mayRefund(target) ? [{ key: "refund", label: "Record Refund", icon: Undo2, tone: "warning" as const, variant: "warning" as const, onClick: () => { setDetailId(null); setDialog({ kind: "refund", id: target.id }); } }] : []),
  ];
  const billName = (bill: ResortSpend) => `resort bill ${bill.verificationRef ?? formatDate(bill.date)}`;
  const bill = detailId ? current.spends.find((item) => item.id === detailId) : undefined;
  const venueName = bill?.venueId ? venues.data?.find((item) => item.id === bill.venueId)?.name : undefined;
  const refunds = bill ? current.refunds.filter((item) => item.spendId === bill.id) : [];

  return (
    <>
      <DataTable data={current.spends} columns={billColumns} getRowId={(row) => row.id} isRowUnread={isRowUnread} emptyText="No resort bills recorded." caption="Pending Bills"
        onRowOpen={(row) => setDetailId(row.id)} getRowLabel={(row) => `Open ${billName(row)}`}
        rowActions={(row) => {
          const actions = billActions(row);
          return actions.length ? <RowActionsMenu itemName={billName(row)} extraItems={actions} /> : undefined;
        }} />
      {bill ? <ReadOpenedRecord type="resort-spend" id={bill.id} /> : null}
      <RecordDetailsSheet
        open={bill !== undefined}
        onClose={() => setDetailId(null)}
        title={bill?.verificationRef ?? "Resort bill"}
        subtitle={current.customerName}
        badge={bill ? <BillStatus bill={bill} /> : undefined}
        sections={bill ? [
          {
            title: "Bill",
            rows: [
              { label: "Official receipt", value: bill.verificationRef },
              { label: "Bill date", value: formatDate(bill.date) },
              ...(venueName ? [{ label: "AFhomes Direct Operation", value: venueName }] : []),
              ...(bill.holder ? [{ label: "Cardholder", value: bill.holder === "supplementary" ? "Extra cardholder" : "Primary" }] : []),
              ...(bill.grossCentavos !== undefined ? [{ label: "Total bill amount", value: <Money value={bill.grossCentavos} /> }] : []),
              ...(bill.excludedCentavos !== undefined ? [{ label: "Amount not eligible for points", value: <Money value={bill.excludedCentavos} /> }] : []),
              { label: "Qualifying amount", value: <Money value={bill.amountCentavos} /> },
              { label: "Notes", value: bill.description },
              ...(bill.approvedDate ? [{ label: "Approved on", value: formatDate(bill.approvedDate) }] : []),
            ],
          },
          ...refunds.map((refund, index) => ({
            title: refunds.length > 1 ? `Refund ${index + 1}` : "Refund",
            rows: [
              { label: "Refund date", value: formatDate(refund.date) },
              { label: "Qualifying amount refunded", value: <Money value={refund.amountCentavos} /> },
              { label: "Reason", value: refund.reason },
            ],
          })),
        ] : []}
        footer={bill ? <DetailActions actions={billActions(bill)} /> : undefined}
      />
      {dialog ? <StayPointsDialog dialog={dialog} membershipId={current.membershipId} gold={supplementary} venues={venues.data ?? []}
        tranches={[]} pending={action.isPending} submit={action.mutateAsync} onClose={() => setDialog(null)} /> : null}
      {declineId ? <ReasonDialog placeholder="What is wrong with this bill?" open title="Decline This Bill?" description="Use this for a bill that is wrong or cannot be checked. It stays in the history as declined, keeps its receipt number and counts for nothing. To correct it, add a new bill. The system gives it a new number; write the paper number in Notes."
        confirmText="Decline Bill" tone="destructive" successText="Resort bill declined." onClose={() => setDeclineId(null)}
        onSubmit={(reason) => action.mutateAsync({ action: "decline", spendId: declineId, reason })} /> : null}
      {confirmation}
    </>
  );
}

/** Compassionate Waiver requests of the chosen membership. Recording and deciding need stay-points.waiver. */
export function WaiversPanel() {
  const { current, supplementary, list, setPicked } = useSelectedMembership();
  const action = useStayPointsAction();
  const canWaive = useOperation("stay-points.waiver");
  const [dialog, setDialog] = useState<StayPointsDialogKind | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  if (!current) return list.length ? (
    <section aria-label="Exception requests waiting for a decision" className="tw:flex tw:flex-col tw:gap-3">
      <h2 className="tw:m-0 tw:text-lg tw:font-semibold">Waiting For A Decision</h2>
      <DataTable data={waitingOf(list, (item) => item.waivers.filter((waiver) => !waiver.decision))} columns={waitingWaiverColumns} getRowId={(row) => row.id}
        emptyText="No exception requests wait for a decision." caption="Exception Requests Waiting For A Decision" onRowOpen={(row) => { setPicked(row.membershipId); setDetailId(row.id); }}
        getRowLabel={(row) => `Open exception request for year ${row.tranche} of ${row.customerName}`} />
    </section>
  ) : null;

  const waiver = detailId ? current.waivers.find((item) => item.id === detailId) : undefined;
  const waiverActions = (target: WaiverRequest): (RowActionItem & { variant?: DetailAction["variant"]; next?: boolean })[] => canWaive && !target.decision ? [
    { key: "approve", label: "Approve Exception", icon: Check, variant: "success", next: true, onClick: () => { setDetailId(null); setDialog({ kind: "grant", id: target.id }); } },
    { key: "decline", label: "Decline Exception", icon: Ban, variant: "destructive", onClick: () => { setDetailId(null); setDialog({ kind: "refuse", id: target.id }); } },
  ] : [];

  return (
    <>
      <DataTable data={current.waivers} columns={waiverColumns} getRowId={(row) => row.id} caption="Special Cases" emptyText="No exception requests."
        onRowOpen={(row) => setDetailId(row.id)} getRowLabel={(row) => `Open exception request for year ${row.tranche}`}
        rowActions={(row) => {
          const actions = waiverActions(row);
          return actions.length ? <RowActionsMenu itemName={`exception request for year ${row.tranche}`} extraItems={actions} /> : undefined;
        }} />
      <RecordDetailsSheet
        open={waiver !== undefined}
        onClose={() => setDetailId(null)}
        title={waiver ? `Exception Request · Year ${waiver.tranche}` : "Exception Request"}
        subtitle={current.customerName}
        badge={waiver ? <StatusBadge status={decisionStatus(waiver)} label={decisionLabel(waiver)} /> : undefined}
        sections={waiver ? [
          {
            title: "Request",
            rows: [
              { label: "Year", value: `Year ${waiver.tranche}` },
              { label: "Request received", value: formatDate(waiver.date) },
              { label: "Ground", value: waiver.ground },
              { label: "Document reference", value: waiver.supportingReference },
            ],
          },
          {
            title: "Decision",
            rows: [
              { label: "Decision", value: decisionLabel(waiver) },
              ...(waiver.decision ? [
                { label: "Decided on", value: formatDate(waiver.decision.date) },
                { label: "Given on", value: waiver.decision.releaseDate ? formatDate(waiver.decision.releaseDate) : null },
                { label: "Written reason", value: waiver.decision.reason },
              ] : []),
            ],
          },
        ] : []}
        footer={waiver ? <DetailActions actions={waiverActions(waiver)} /> : undefined}
      />
      {dialog ? <StayPointsDialog dialog={dialog} membershipId={current.membershipId} gold={supplementary} venues={[]}
        tranches={[]} pending={action.isPending} submit={action.mutateAsync} onClose={() => setDialog(null)} /> : null}
    </>
  );
}

/** Tranches that can still take a waiver request: non-activated, with no pending or granted request. */
const waiverTranches = (current: MembershipPoints) => current.ledger?.tranches.filter((item) => item.status === "non_activated" &&
  !current.waivers.some((waiver) => waiver.tranche === item.number && waiver.decision?.granted !== false)) ?? [];

type BillEntryProps = { selected?: LoyaltyHolder; earnPoints?: boolean; discountPercent?: number | null };

/** "Earn Points" (resort bill entry) for the chosen membership, or for a cardholder found in Customer Search (stay-points.enter). */
export function EnterResortBillButton(props: BillEntryProps = {}) {
  // A cardholder found by search or scan needs nothing from the Stay Points list, which counter staff may not read.
  return props.selected ? <BillEntryButton {...props} membershipId={props.selected.membershipId} /> : <PickedBillEntryButton {...props} />;
}

function PickedBillEntryButton(props: BillEntryProps) {
  const { current, supplementary } = useSelectedMembership();
  return current ? <BillEntryButton {...props} membershipId={current.membershipId} gold={supplementary} /> : null;
}

/** Owns its form dialog. */
function BillEntryButton({ membershipId, selected, gold = false, earnPoints = false, discountPercent }: BillEntryProps & { membershipId: string; gold?: boolean }) {
  const canEnter = useOperation("stay-points.enter");
  const [open, setOpen] = useState(false);
  if (!canEnter) return null;
  return (
    <>
      <Button type="button" variant={selected ? "success" : undefined} onClick={() => setOpen(true)}>{selected ? <ReceiptText aria-hidden="true" /> : null}Earn Points</Button>
      {open ? <BillDialog membershipId={membershipId} selectedHolder={selected} gold={gold} discountPercent={discountPercent} earnPoints={earnPoints} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

/** "Record waiver request" for the chosen membership (stay-points.waiver, while a tranche can take one). Owns its form dialog. */
export function RecordWaiverRequestButton() {
  const { current, supplementary } = useSelectedMembership();
  const action = useStayPointsAction();
  const canWaive = useOperation("stay-points.waiver");
  const [open, setOpen] = useState(false);
  const tranches = current ? waiverTranches(current) : [];
  if (!canWaive || !current || (!tranches.length && !open)) return null;
  return (
    <>
      <Button type="button" onClick={() => setOpen(true)}>Record Exception</Button>
      {open ? <StayPointsDialog dialog={{ kind: "request" }} membershipId={current.membershipId} gold={supplementary} venues={[]}
        tranches={tranches} pending={action.isPending} submit={action.mutateAsync} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

const STAY_TAB_ACTIONS: Record<string, () => ReactNode> = {
  "resort-bills": () => <><PosUploadButton /><EnterResortBillButton /></>,
  waivers: () => <RecordWaiverRequestButton />,
};

/**
 * Stay Points area (ADMIN_AREA_TABS["stay-points"]). The membership picker is shared by the
 * Welcome Gift, Resort bills and Waivers tabs; Member Receipts covers all members, so it has none.
 */
export function StayPointsAreaPage() {
  const access = useAdminAreaTabAccess("stay-points");
  const work = useVipTabs();
  // The server gives this list only to a role that sees every sale.
  const seesReceipts = useOperation("sales.viewAll");
  const withPicker = (panel: ReactNode) => <><StayPointsMembershipPicker />{panel}</>;
  return (
    <StayPointsMembershipProvider>
      <AreaPage
        anyOf={["stay-points"]}
        title="Stay Points"
        actions={(tab) => STAY_TAB_ACTIONS[tab]?.() ?? null}
        tabs={[
          { value: "welcome-gift", label: "Annual Points", allowed: access["welcome-gift"], render: () => withPicker(<WelcomeGiftPanel />) },
          { value: "resort-bills", label: "Pending Bills", allowed: access["resort-bills"], render: () => withPicker(<ResortBillsPanel />) },
          { value: "member-receipts", label: "Member Receipts", icon: ReceiptText, allowed: access["member-receipts"] && seesReceipts, render: () => <MemberReceiptsPanel /> },
          { value: "waivers", label: "Special Cases", allowed: access.waivers, render: () => withPicker(<WaiversPanel />) },
          { value: "late-payments", label: "Late Payments", allowed: access["late-payments"], render: () => <LatePaymentsPanel /> },
          { value: "stays", label: "Hotel Stays", allowed: access.stays && work.stays, render: () => <VipWorkPanel area="stays" /> },
        ]}
      />
    </StayPointsMembershipProvider>
  );
}
