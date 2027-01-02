"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { ArrowLeft, BriefcaseBusiness, Package } from "lucide-react";
import { useCommissionRates, useCommissions, useOperation } from "@/data/business-queries";
import type { CommissionRateDirectory, CommissionView } from "@/data/contracts/commission-repository";
import { resolveCommissionRate } from "@/modules/commissions/rate-schedule";
import type { CommissionProduct, CommissionRole } from "@/modules/commissions/types";
import { designationLabel } from "@/modules/sales-network/display";
import { AdminPage } from "@/shared/components/admin";
import { DataTable, type ColumnDef } from "@/shared/components/modern/data-table";
import { FilterBar } from "@/shared/components/modern/filter-bar";
import { QueryState } from "@/shared/components/modern/query-state";
import { manilaToday } from "@/shared/lib/dates";
import { humanize } from "@/shared/lib/humanize";
import { formatBasisPoints } from "@/shared/lib/money";
import { matchesSearch, optionsFrom } from "@/shared/lib/search";
import { buttonVariants } from "@/shared/ui/button";
import { useUnreadRows } from "../notifications/record-read";
import { useAdminAreaTabAccess } from "../use-navigation";
import { CommissionRatesPanel } from "./commission-assignment";
import { CommissionPayoutBar } from "./commission-payouts";
import { CommissionsPanel, CommissionTotals, PAYOUT_FILTERS } from "./commissions-page";

const products = [{ label: "VIP", value: "VIP" }, { label: "Property (IGP)", value: "IGP" }];
type Member = CommissionRateDirectory["members"][number];
type SellerRow = {
  id: string;
  name: string;
  position: string;
  dsc: string;
  dri: string;
  records: CommissionView[];
};

const columns: ColumnDef<SellerRow, unknown>[] = [
  { id: "seller", header: "Seller / Referrer", cell: ({ row }) => <span className="tw:font-semibold">{row.original.name}</span> },
  { accessorKey: "position", header: "Position", cell: ({ row }) => designationLabel(row.original.position) },
  { accessorKey: "dsc", header: "Today’s DSC" },
  { accessorKey: "dri", header: "Today’s DRI" },
  { id: "records", header: "Records", cell: ({ row }) => row.original.records.length },
];

// Rates are shown only to people who may manage them; for others a dash would read as "no rate set".
const columnsWithoutRates = columns.filter((column) => !("accessorKey" in column) || (column.accessorKey !== "dsc" && column.accessorKey !== "dri"));

function rateToday(directory: CommissionRateDirectory | undefined, member: Member | undefined, product: CommissionProduct, role: CommissionRole, date: string): string {
  if (!directory || !member?.eligibleProducts.includes(product)) return "—";
  const override = directory.rates.find((rate) => rate.memberId === member.id && rate.product === product && rate.role === role);
  const rate = resolveCommissionRate({
    product, role, designation: member.designation, issueDate: date, overrideRateBp: override?.rateBp, periods: directory.periods,
  });
  return "rateBp" in rate ? formatBasisPoints(rate.rateBp) : "—";
}

function listParams(product: CommissionProduct, search: string, status: string) {
  const params = new URLSearchParams({ tab: "commissions", product });
  if (search) params.set("search", search);
  if (status !== "all") params.set("status", status);
  return params;
}

export function SellerCommissionsPanel({ tableActions }: { tableActions?: ReactNode }) {
  const router = useRouter();
  const params = useSearchParams();
  const [product, setProduct] = useState<CommissionProduct>(params?.get("product") === "IGP" ? "IGP" : "VIP");
  const [search, setSearch] = useState(params?.get("search") ?? "");
  const [status, setStatus] = useState(params?.get("status") || "all");
  const canManageRates = useOperation("commission.rates.manage");
  const canPayout = useOperation("commission.payout");
  const canPrepare = useOperation("commission.payout.prepare");
  const canApprove = useOperation("commission.approve");
  const rates = useCommissionRates(canManageRates);
  const commissions = useCommissions();
  const unread = useUnreadRows<CommissionView>("commission");
  const all = commissions.data ?? [];
  const productRecords = all.filter((item) => item.product === product);
  const allowedPayoutFilter = canPayout && Object.hasOwn(PAYOUT_FILTERS, status) ? PAYOUT_FILTERS[status] : undefined;
  const people = new Map<string, { name: string; position: string; member?: Member; records: CommissionView[] }>();
  for (const item of productRecords) {
    const group = people.get(item.recipientMemberId);
    if (group) group.records.push(item);
    else people.set(item.recipientMemberId, { name: item.recipientName, position: item.recipientDesignation, records: [item] });
  }
  const directory = canManageRates && !rates.error ? rates.data : undefined;
  for (const member of directory?.members ?? []) {
    if (!member.eligibleProducts.includes(product)) continue;
    people.set(member.id, { name: member.name, position: member.designation, member, records: people.get(member.id)?.records ?? [] });
  }
  const date = manilaToday();
  const rows = [...people.entries()].flatMap(([id, person]): SellerRow[] => {
    const matchingStatus = person.records.filter((record) => status === "all" || (allowedPayoutFilter?.matches(record) ?? record.status === status));
    const matchingRecords = matchingStatus.filter((record) => matchesSearch(search, person.name, record.recipientName, record.customerName, record.saleReference));
    if (!matchingRecords.length && (status !== "all" || person.records.length > 0 || !matchesSearch(search, person.name))) return [];
    return [{
      id, name: person.name, position: person.position, records: matchingRecords,
      dsc: rateToday(directory, person.member, product, "DSC", date),
      dri: rateToday(directory, person.member, product, "DRI", date),
    }];
  }).sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const statusOptions = [
    ...optionsFrom("All statuses", all.map((record) => record.status), humanize),
    ...(canPayout ? Object.entries(PAYOUT_FILTERS).map(([value, { label }]) => ({ value, label })) : []),
  ];

  return (
    <>
      {canPayout || canPrepare || canApprove ? <CommissionPayoutBar commissions={all} /> : null}
      <CommissionTotals records={productRecords} />
      {canManageRates && tableActions ? <div className="tw:mb-4 tw:flex tw:justify-end">{tableActions}</div> : null}
      <FilterBar search={search} onSearch={setSearch} searchLabel="Search commissions" searchPlaceholder="Seller, customer or sale reference" filters={[
        { label: "Product filter", value: product, onChange: (value) => setProduct(value === "IGP" ? "IGP" : "VIP"), options: products },
        { label: "Status filter", value: status, onChange: setStatus, options: statusOptions },
      ]} />
      {canManageRates && rates.error ? <p role="alert">Today’s seller rates could not be loaded.</p> : null}
      <QueryState isLoading={commissions.isLoading || (canManageRates && rates.isLoading)} error={commissions.error}>
        <DataTable
          caption="Seller Commissions" data={rows} columns={canManageRates ? columns : columnsWithoutRates}
          getRowId={(row) => row.id}
          isRowUnread={(row) => row.records.some(unread)}
          emptyText="No sellers or referrers match the filters."
          getRowLabel={(row) => `Open commission details for ${row.name}`}
          onRowOpen={(row) => {
            const saved = listParams(product, search, status);
            window.history.replaceState(null, "", `/admin/commissions?${saved}`);
            saved.delete("tab");
            router.push(`/admin/commissions/sellers/${encodeURIComponent(row.id)}?${saved}`);
          }}
        />
      </QueryState>
    </>
  );
}

export function SellerCommissionDetails({ sellerId }: { sellerId: string }) {
  const access = useAdminAreaTabAccess("commissions");
  const canManageRates = useOperation("commission.rates.manage");
  const rates = useCommissionRates(access.commissions && canManageRates);
  const commissions = useCommissions(access.commissions);
  const params = useSearchParams();
  const [editing, setEditing] = useState(false);
  const product = params?.get("product") === "IGP" ? "IGP" : "VIP";
  const backHref = `/admin/commissions?${listParams(product, params?.get("search") ?? "", params?.get("status") || "all")}`;
  const directory = canManageRates && !rates.error ? rates.data : undefined;
  const member = directory?.members.find((person) => person.id === sellerId);
  const record = commissions.data?.find((item) => item.recipientMemberId === sellerId && item.product === product);
  const eligible = member?.eligibleProducts.includes(product);
  const exists = Boolean(eligible || record);
  const name = member?.name ?? record?.recipientName ?? "Seller Commissions";
  const position = member?.designation ?? record?.recipientDesignation;
  const description = exists ? (
    <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-2">
      {position ? <span className="tw:inline-flex tw:items-center tw:gap-1.5 tw:rounded-md tw:border tw:border-border tw:bg-card tw:px-2.5 tw:py-1 tw:text-foreground"><BriefcaseBusiness aria-hidden="true" className="tw:size-3.5 tw:text-primary" />{designationLabel(position)}</span> : null}
      <span className="tw:inline-flex tw:items-center tw:gap-1.5 tw:rounded-md tw:bg-[var(--color-brand-soft)] tw:px-2.5 tw:py-1 tw:font-medium tw:text-primary"><Package aria-hidden="true" className="tw:size-3.5" />{product === "IGP" ? "Property (IGP)" : "VIP"}</span>
    </div>
  ) : undefined;

  return (
    <AdminPage anyOf={["commissions"]} title={name} description={description} backInline
      crumbs={[{ label: "Commissions" }, { label: "Seller Commissions", href: backHref }, { label: name }]}
      back={<Link href={backHref} aria-label="Back to Seller Commissions" title="Back to Seller Commissions" className={buttonVariants({ variant: "outline", size: "icon" })}><ArrowLeft aria-hidden="true" /></Link>}
      actions={eligible && canManageRates ? (
        <CommissionRatesPanel showSchedule={false} editing={editing} onEditingChange={setEditing} seller={{ id: sellerId, product }} />
      ) : undefined}>
      <QueryState isLoading={commissions.isLoading || (canManageRates && rates.isLoading)} error={commissions.error ?? (record ? null : rates.error)}>
        {exists ? <CommissionsPanel recipientMemberId={sellerId} product={product} compactTotals /> : <p>No seller or referrer found for this product.</p>}
      </QueryState>
    </AdminPage>
  );
}
