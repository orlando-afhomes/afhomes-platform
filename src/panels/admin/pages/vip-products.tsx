"use client";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { CircleCheck, CircleOff, Pencil, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { PurgeDialog, usePurgeSelection } from "../components/purge-button";
import { useApproveProduct, useOperation, useUpdateProduct, useVipProducts } from "@/data/business-queries";
import { useAccessSnapshot } from "@/data/access-snapshot";
import type { VipProduct } from "@/modules/vip/types";
import { AreaPage } from "@/shared/components/admin";
import { DataTable, type ColumnDef } from "@/shared/components/modern/data-table";
import { Button } from "@/shared/ui/button";
import { FilterBar } from "@/shared/components/modern/filter-bar";
import { ReasonDialog } from "@/shared/components/modern/form-dialog";
import { formatDate } from "@/shared/lib/format-date";
import { matchesSearch } from "@/shared/lib/search";
import { BizBadge } from "@/shared/components/business/biz-badge";
import { Money } from "@/shared/components/modern/money";
import { ImagePreview } from "@/shared/components/modern/image-preview";
import { DetailActions, type DetailAction } from "@/shared/components/modern/detail-actions";
import { RecordDetailsSheet } from "@/shared/components/modern/record-sheet";
import { RowActionsMenu, type RowActionItem } from "@/shared/components/modern/row-menu";
import { QueryState } from "@/shared/components/modern/query-state";
import { TableSkeleton } from "@/shared/components/modern/skeletons";
import { ProductDialog } from "../components/vip-dialogs";
import { ReadOpenedRecord, useUnreadRows } from "../notifications/record-read";
import { ADMIN_AREA_TABS } from "../navigation";
import { useAdminAreaTabAccess } from "../use-navigation";
import { LIST_TABS, ListsPage, type ListTabId } from "./lists-page";
import { TierLevelsPanel } from "./tier-codes";

function SettingsPanelLoading() {
  return <div role="status" aria-busy="true"><span className="tw:sr-only">Loading settings…</span><TableSkeleton /></div>;
}

const PaymentSchemesTab = dynamic(() => import("./payment-schemes").then((module) => module.PaymentSchemesTab), { loading: SettingsPanelLoading });
const ExperiencesPanel = dynamic(() => import("./experiences-page").then((module) => module.ExperiencesPanel), { loading: SettingsPanelLoading });
const VerifyLimitPanel = dynamic(() => import("./verify-panel").then((module) => module.VerifyLimitPanel), { loading: SettingsPanelLoading });
const IgpProjectsTab = dynamic(() => import("./igp-projects").then((module) => module.IgpProjectsTab), { loading: SettingsPanelLoading });
const DataCleanupPanel = dynamic(() => import("./data-cleanup").then((module) => module.DataCleanupPanel), { loading: SettingsPanelLoading });

/** Header button per tab; visibility comes from the module's Create box. */
const ADD_BUTTONS: Partial<Record<string, string>> = {
  products: "New product",
  schemes: "New payment plan",
  "tier-codes": "Add card level",
  "igp-projects": "Add project",
  experiences: "New experience",
};

/**
 * Settings area (key "vip-products"): product setup plus the setup tabs moved
 * from Redemption, Organization, Finance and Sales. Each tab keeps the access
 * rule of the page it came from.
 */
export function VipProductsAreaPage() {
  const access = useAdminAreaTabAccess("vip-products");
  const snapshot = useAccessSnapshot();
  const igpManage = useOperation("igp.manage");
  const canCreate: Record<string, boolean> = {
    products: snapshot.can("vip-products", "create"),
    schemes: snapshot.can("vip-products", "create"),
    "tier-codes": snapshot.can("vip-products", "create"),
    "igp-projects": snapshot.can("sales", "create") && igpManage,
    experiences: snapshot.can("experiences", "create"),
  };
  const canManageLists = useOperation("settings.lists.manage") && snapshot.can("departments", "create");
  const [creating, setCreating] = useState<string | null>(null);
  const [list, setList] = useState<ListTabId>("program-category");
  const [addingListItem, setAddingListItem] = useState(false);
  const close = () => setCreating(null);
  const open = (tab: string) => creating === tab;
  const singular = (LIST_TABS.find((item) => item.value === list) ?? LIST_TABS[0]).singular;

  return (
    <AreaPage
      anyOf={["vip-products", "departments", "reports", "sales", "finance", "experiences"]}
      title="Settings"
      actions={(tab) => {
        if (tab === "lists" && canManageLists) {
          return <Button type="button" className="tw:min-h-11 tw:sm:min-h-8" onClick={() => setAddingListItem(true)}><Plus aria-hidden="true" /> Add {singular}</Button>;
        }
        const label = ADD_BUTTONS[tab];
        if (!label || !canCreate[tab]) return null;
        return (
          <Button type="button" className="tw:min-h-11 tw:sm:min-h-8" onClick={() => setCreating(tab)}>
            <Plus aria-hidden="true" /> {label}
          </Button>
        );
      }}
      tabs={ADMIN_AREA_TABS["vip-products"].map(({ value, label }) => ({
        value,
        label,
        allowed: access[value],
        render: () => {
          switch (value) {
            case "products": return <VipProductsTab creating={Boolean(canCreate.products) && open(value)} onCloseCreate={close} />;
            case "schemes": return <PaymentSchemesTab creating={Boolean(canCreate.schemes) && open(value)} onCloseCreate={close} />;
            case "tier-codes": return <TierLevelsPanel adding={Boolean(canCreate["tier-codes"]) && open(value)} onCloseAdd={close} />;
            case "lists": return <ListsPage embedded list={list} onListChange={setList} adding={addingListItem} onAddingChange={setAddingListItem} />;
            case "verify-limit": return <VerifyLimitPanel />;
            case "data-cleanup": return <DataCleanupPanel />;
            case "igp-projects": return <IgpProjectsTab adding={open(value)} onAddingClose={close} />;
            case "experiences": return <ExperiencesPanel creating={Boolean(canCreate.experiences) && open(value)} onCloseCreate={close} />;
          }
        },
      }))}
    />
  );
}

/**
 * Products tab of the VIP Products area. The area page owns the New product
 * button (shown with `vip-products.manage`) and passes `creating` down.
 */
type ProductAction = RowActionItem & { variant?: DetailAction["variant"]; menu?: boolean };

export function VipProductsTab({ creating, onCloseCreate }: { creating: boolean; onCloseCreate: () => void }) {
  const products = useVipProducts();
  const isRowUnread = useUnreadRows<VipProduct>("product", (row) => row.code);
  const access = useAccessSnapshot();
  const canManage = access.can("vip-products", "edit");
  const canApprove = useOperation("vip-products.approve");
  const canConfigure = useOperation("vip-products.manage");
  const canPurge = usePurgeSelection();
  const canRetire = access.can("vip-products", "delete");
  const updateProduct = useUpdateProduct();
  const [purgingProduct, setPurgingProduct] = useState<VipProduct | null>(null);
  const approveProduct = useApproveProduct();
  const [statusTarget, setStatusTarget] = useState<VipProduct | null>(null);
  const [approvalTarget, setApprovalTarget] = useState<VipProduct | null>(null);
  const [editing, setEditing] = useState<VipProduct | null>(null);
  const [productCode, setProductCode] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [approvalFilter, setApprovalFilter] = useState("all");
  const [tierFilter, setTierFilter] = useState("all");
  const tierNameOptions = useMemo(() => [...new Set((products.data ?? []).map((item) => item.tier))].map((tier) => ({ value: tier, label: tier })), [products.data]);
  const visibleProducts = useMemo(
    () => (products.data ?? []).filter((item) =>
      (statusFilter === "all" || item.status === statusFilter)
      && (approvalFilter === "all" || item.approvalStatus === approvalFilter)
      && (tierFilter === "all" || item.tier === tierFilter)
      && matchesSearch(search, item.name, item.code)),
    [products.data, search, statusFilter, approvalFilter, tierFilter],
  );

  const productColumns = useMemo<ColumnDef<VipProduct, unknown>[]>(
    () => [
      { id: "name", header: "Product", cell: ({ row }) => <span className="tw:font-semibold">{row.original.name}</span> },
      { id: "tier", header: "Card Level", meta: { className: "tw:hidden tw:sm:table-cell" }, cell: ({ row }) => row.original.tier },
      { id: "price", header: "Price", cell: ({ row }) => <Money value={row.original.priceCentavos} /> },
      { id: "status", header: "Status", cell: ({ row }) => (
        <span className="tw:flex tw:flex-wrap tw:gap-1">
          <BizBadge status={row.original.approvalStatus} />
          {row.original.approvalStatus === "approved" ? <BizBadge status={row.original.status} /> : null}
        </span>
      ) },
      { id: "updated", header: "Last Updated", meta: { className: "tw:hidden tw:sm:table-cell" }, cell: ({ row }) => lastChangeDate(row.original) },
    ],
    [],
  );
  const productDetail = (products.data ?? []).find((item) => item.code === productCode) ?? null;
  const productActions = (product: VipProduct): ProductAction[] => {
    const actions: ProductAction[] = [];
    if (canManage && canConfigure) actions.push({ key: "edit", label: "Edit Product", icon: Pencil, tone: "warning", variant: "warning", onClick: () => { setEditing(product); setProductCode(null); } });
    if (product.approvalStatus === "draft" && canApprove) {
      actions.push({ key: "approve", label: "Approve Product", icon: ShieldCheck, variant: "success", onClick: () => setApprovalTarget(product) });
    }
    if (product.approvalStatus === "approved" && canManage && canConfigure) {
      if (product.status === "retired") actions.push({ key: "available", label: "Make Available", icon: CircleCheck, variant: "success", onClick: () => setStatusTarget(product) });
      else if (canRetire) actions.push({ key: "unavailable", label: "Make Unavailable", icon: CircleOff, variant: "destructive", onClick: () => setStatusTarget(product) });
    }
    if (canManage && canPurge) actions.push({ key: "purge", label: "Delete Product", icon: Trash2, tone: "danger", variant: "destructive", menu: true, onClick: () => { setProductCode(null); setPurgingProduct(product); } });
    return actions;
  };

  return (
    <>
        <QueryState isLoading={products.isLoading} error={products.error}>
          <FilterBar search={search} onSearch={setSearch} searchLabel="Search products" searchPlaceholder="Product name or code" filters={[
            { label: "Status filter", value: statusFilter, onChange: setStatusFilter, options: [{ value: "all", label: "All statuses" }, { value: "active", label: "Active" }, { value: "retired", label: "Retired" }] },
            { label: "Approval filter", value: approvalFilter, onChange: setApprovalFilter, options: [{ value: "all", label: "All approvals" }, { value: "draft", label: "Draft" }, { value: "approved", label: "Approved" }] },
            { label: "Card level filter", value: tierFilter, onChange: setTierFilter, options: [{ value: "all", label: "All card levels" }, ...tierNameOptions] },
          ]} />
          <DataTable data={visibleProducts} columns={productColumns} isRowUnread={isRowUnread} getRowId={(row) => row.code} emptyText={(products.data ?? []).length === 0 ? "No products." : "No products match the filters."} caption="VIP Product Catalog" onRowOpen={(row) => setProductCode(row.code)} getRowLabel={(row) => `Open ${row.name}`}
            rowActions={(row) => <RowActionsMenu itemName={row.name} extraItems={productActions(row)} />} />
        </QueryState>
      <RecordDetailsSheet
        open={productDetail !== null}
        onClose={() => setProductCode(null)}
        title={productDetail?.name ?? "Product"}
        subtitle={productDetail ? `${productDetail.tier} level` : undefined}
        badge={productDetail ? (
          <span className="tw:flex tw:flex-wrap tw:gap-1">
            <BizBadge status={productDetail.approvalStatus} />
            {productDetail.approvalStatus === "approved" ? <BizBadge status={productDetail.status} /> : null}
          </span>
        ) : undefined}
        sections={
          productDetail
            ? [
                {
                  title: "Terms",
                  content: <ReadOpenedRecord type="product" id={productDetail.code} />,
                  rows: [
                    ...(productDetail.imageUrl
                      ? [{ label: "Product image", wide: true, value: (
                          <ImagePreview src={productDetail.imageUrl} fileName={productDetail.imageFileName} label={`${productDetail.name} product image`} />
                        ) }]
                      : []),
                    { label: "Card Level", value: productDetail.tier },
                    { label: "Description", value: productDetail.description ?? null, wide: true },
                    { label: "Other benefits", value: productDetail.benefitsSummary ?? null, wide: true },
                    { label: "Price", value: <Money value={productDetail.priceCentavos} /> },
                    { label: "Price source", value: <BizBadge status={productDetail.priceStatus} label={productDetail.priceStatus === "conflict" ? "Source conflict" : "Contract-stated"} /> },
                    { label: "Price note", value: productDetail.priceNote ? plainNote(productDetail.priceNote) : null, wide: true },
                    { label: "Validity", value: `${productDetail.validityYears} years (${productDetail.earningCycles} earning cycles)` },
                    { label: "VIP discount", value: `${productDetail.vipDiscountPercent}%` },
                    { label: "Extra cardholders", value: String(productDetail.supplementaryHolders) },
                  ],
                },
                {
                  title: "Stay Points",
                  rows: [
                    { label: "Lifetime points", value: productDetail.lifetimePoints.toLocaleString("en-PH") },
                    { label: "Per cycle", value: `${productDetail.pointsPerCycle.toLocaleString("en-PH")} (${productDetail.weekdayPointsPerCycle.toLocaleString("en-PH")} weekday, ${productDetail.weekendPointsPerCycle.toLocaleString("en-PH")} weekend)` },
                    { label: "Minimum spend per cycle", value: <Money value={productDetail.minSpendPerCycleCentavos} /> },
                  ],
                },
              ]
            : []
        }
        history={productDetail ? productDetail.changes.map((item) => ({ key: `${item.date}-${item.version}`, when: `Changed on ${formatDate(item.date)}`, text: item.reason })) : []}
        footer={productDetail ? <DetailActions actions={productActions(productDetail)} /> : undefined}
      />
      <ReasonDialog placeholder={statusTarget?.status === "active" ? "Why is sale of this product stopped?" : "Why can it be sold again?"}
        open={statusTarget !== null}
        title={statusTarget?.status === "active" ? `Make ${statusTarget.name} unavailable` : `Make ${statusTarget?.name ?? "product"} available`}
        description={statusTarget?.status === "active" ? "New sales can no longer choose this product. Contracts already signed are not changed." : "New sales can choose this product again."}
        confirmText={statusTarget?.status === "active" ? "Make Unavailable" : "Make Available"}
        successText={statusTarget?.status === "active" ? `${statusTarget.name} is now unavailable.` : `${statusTarget?.name ?? "Product"} is now available.`}
        danger={statusTarget?.status === "active"}
        tone={statusTarget?.status === "active" ? "destructive" : "success"}
        onClose={() => setStatusTarget(null)}
        onSubmit={(reason) => (statusTarget ? updateProduct.mutateAsync({ code: statusTarget.code, reason, input: { status: statusTarget.status === "active" ? "retired" : "active" } }) : Promise.resolve())}
      />
      <ReasonDialog placeholder="Signed approval document number"
        open={approvalTarget !== null}
        title={`Approve ${approvalTarget?.name ?? "product"}`}
        description="Approval needs complete terms, stated benefits, and an available payment plan. It activates the product for sale but does not issue a VIP Number. Listing it publicly is a separate choice."
        label="Approval reference"
        confirmText="Approve Product"
        successText={`${approvalTarget?.name ?? "Product"} is approved.`}
        tone="success"
        onClose={() => setApprovalTarget(null)}
        onSubmit={(reason) => (approvalTarget ? approveProduct.mutateAsync({ code: approvalTarget.code, reason }) : Promise.resolve())}
      />
      {canManage && !creating && editing ? <ReadOpenedRecord type="product" id={editing.code} /> : null}
      <ProductDialog product={editing} creating={creating} onClose={() => { setEditing(null); onCloseCreate(); }} />
      {purgingProduct ? (
        <PurgeDialog
          type="product"
          recordId={purgingProduct.code}
          open
          onClose={() => setPurgingProduct(null)}
          onDone={() => setPurgingProduct(null)}
        />
      ) : null}
    </>
  );
}

/** Date of the most recent change to a product, or an em dash when it has never changed. */
function lastChangeDate(product: VipProduct): string {
  const latest = product.changes.map((item) => item.date).sort().at(-1);
  return formatDate(latest);
}

/** Saved price notes start with "Created on" or "Updated on" and an ISO date (older ones, a technical "configuration version" prefix); show plain words instead. */
function plainNote(note: string): string {
  return note
    .replace(/^(Created|Updated) in configuration version \d+:\s*/, "$1: ")
    .replace(/^(Created|Updated) on (\d{4}-\d{2}-\d{2}):/, (_match, verb: string, date: string) => `${verb} on ${formatDate(date)}:`);
}
