"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { UserRoundCog } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { useCommissionRates, useOperation, useRemoveCommissionRate, useSales, useSaveCommissionRate } from "@/data/business-queries";
import { useTierDisplayName } from "../components/use-name";
import type { CommissionRateDirectory } from "@/data/contracts/commission-repository";
import { useIgpRegister } from "@/data/igp-queries";
import { parseCommissionRate } from "@/modules/commissions/rules";
import { COMMISSION_ROLE_LABELS, commissionRoleLabel, type CommissionProduct, type CommissionRole } from "@/modules/commissions/types";
import { formatDate } from "@/shared/lib/format-date";
import { formatBasisPoints } from "@/shared/lib/money";
import { FormDialog } from "@/shared/components/modern/form-dialog";
import { QueryState } from "@/shared/components/modern/query-state";
import { useConfirmRun } from "@/shared/components/modern/use-confirm";
import { SelectField, TextField } from "@/shared/forms/modern";
import { CommissionRateSchedule } from "./rate-schedule";

const productLabel = (product: CommissionProduct) => (product === "IGP" ? "Property (IGP)" : "VIP");

type RateRow = CommissionRateDirectory["rates"][number];
export type RateSaleContext = { saleId: string; role: CommissionRole };
type RateSale = {
  id: string;
  customerId: string;
  customerName: string;
  label: string;
  product: CommissionProduct;
  sellerMemberId: string | null;
  referrerMemberId: string | null;
};
export function CommissionRatesPanel({ editing, onEditingChange, saleContext, showSchedule = true, seller }: {
  editing: boolean;
  onEditingChange: (open: boolean) => void;
  saleContext?: RateSaleContext;
  showSchedule?: boolean;
  seller?: { id: string; product: CommissionProduct };
}) {
  const allowed = useOperation("commission.rates.manage");
  const query = useCommissionRates(allowed);
  const removeRate = useRemoveCommissionRate();
  const { confirmRun, dialog: confirmation } = useConfirmRun();
  const askRemove = (rate: RateRow) => {
    onEditingChange(false);
    confirmRun({
      title: "Remove seller override?",
      description: `${rate.memberName}: ${productLabel(rate.product)} ${commissionRoleLabel(rate.role)} override ${formatBasisPoints(rate.rateBp)}. This seller will follow the Commission Rate Schedule for future issuances. Issued sales keep their frozen rates.`,
      confirmText: "Remove Override",
      danger: true,
      tone: "destructive",
      action: () => removeRate.mutateAsync({ memberId: rate.memberId, product: rate.product, role: rate.role }),
      successTitle: "Seller override removed.",
      errorTitle: "Could not remove the seller override.",
    });
  };
  return (
    <>
      {showSchedule ? (
        <QueryState isLoading={query.isLoading} error={query.error}>
          <CommissionRateSchedule periods={query.data?.periods ?? []} canManage={allowed} />
        </QueryState>
      ) : null}
      {allowed && !showSchedule ? (
        <Button type="button" disabled={!query.data} onClick={() => onEditingChange(true)}>
          <UserRoundCog aria-hidden="true" />{seller ? "Manage Overrides" : "Set Override"}
        </Button>
      ) : null}
      {allowed && editing && query.data ? (
        <RateDialog key={saleContext ? `${saleContext.saleId}:${saleContext.role}` : "direct"}
          directory={query.data} onClose={() => onEditingChange(false)} saleContext={saleContext} seller={seller}
          onRemove={seller ? askRemove : undefined} />
      ) : null}
      {confirmation}
    </>
  );
}

function RateDialog({ directory, onClose, saleContext, seller, onRemove }: {
  directory: CommissionRateDirectory;
  onClose: () => void;
  saleContext?: RateSaleContext;
  seller?: { id: string; product: CommissionProduct };
  onRemove?: (rate: RateRow) => void;
}) {
  const vip = useSales();
  const tierName = useTierDisplayName();
  const igp = useIgpRegister(true);
  const [customerChoice, setCustomerChoice] = useState<string>();
  const [saleChoice, setSaleChoice] = useState<string>();
  const [directSeller, setDirectSeller] = useState(seller?.id ?? "");
  const [directProduct, setDirectProduct] = useState<CommissionProduct>(seller?.product ?? "VIP");
  const [role, setRole] = useState<CommissionRole>(saleContext?.role ?? "DSC");
  const [reason, setReason] = useState("");
  const [draft, setDraft] = useState<{ key: string; rate: string }>();
  const [error, setError] = useState<string>();
  const save = useSaveCommissionRate();
  const sales = useMemo<RateSale[]>(() => [
    ...(vip.data ?? []).filter((sale) => sale.status !== "cancelled" && sale.status !== "rejected").map((sale) => ({
      id: sale.id,
      customerId: sale.customerId,
      customerName: sale.customerName,
      label: `${tierName(sale.productCode) ?? "VIP"} · ${sale.schemeLabel} · ${formatDate(sale.recordedDate)} · Contract ${sale.contractId}`,
      product: "VIP" as const,
      sellerMemberId: sale.sellerMemberId,
      referrerMemberId: sale.referrerMemberId,
    })),
    ...(igp.data?.sales ?? []).filter((sale) => sale.status !== "cancelled" && sale.status !== "replaced").map((sale) => ({
      id: sale.id,
      customerId: sale.customerId,
      customerName: sale.buyerName,
      label: `Property (IGP) · ${sale.seriesNumber} · ${formatDate(sale.date)}`,
      product: "IGP" as const,
      sellerMemberId: sale.sellerMemberId,
      referrerMemberId: sale.referrerMemberId,
    })),
  ], [vip.data, igp.data, tierName]);
  const customers = [...new Map(sales.map((sale) => [sale.customerId, sale.customerName]))]
    .map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
  const readingLink = Boolean(saleContext) && customerChoice === undefined;
  const linkedSale = readingLink ? sales.find((sale) => sale.id === saleContext?.saleId && sale.product === "VIP") : undefined;
  const customerId = customerChoice ?? linkedSale?.customerId ?? "";
  const customerSales = sales.filter((sale) => sale.customerId === customerId);
  const selectedSale = linkedSale ?? (saleChoice
    ? customerSales.find((sale) => sale.id === saleChoice)
    : customerSales.length === 1 ? customerSales[0] : undefined);
  const fromSale = Boolean(customerId) || readingLink;
  const product = fromSale ? selectedSale?.product : directProduct;
  const fromSaleSeller = role === "DSC" ? selectedSale?.sellerMemberId : selectedSale?.referrerMemberId;
  const memberId = fromSale ? directory.members.find((member) => member.id === fromSaleSeller)?.id ?? "" : directSeller;
  const loadingSales = vip.isLoading || igp.isLoading;
  const resetRateFields = () => {
    setDraft(undefined);
    setReason("");
    setError(undefined);
  };
  const current = directory.rates.find((item) => item.memberId === memberId && item.product === product && item.role === role);
  const roleLabel = (type: CommissionRole) => {
    if (!seller) return COMMISSION_ROLE_LABELS[type];
    const override = directory.rates.find((item) => item.memberId === seller.id && item.product === seller.product && item.role === type);
    return `${type} (${COMMISSION_ROLE_LABELS[type]}) · ${override ? `${formatBasisPoints(override.rateBp)} override` : "No override"}`;
  };
  const key = `${memberId}-${product}-${role}`;
  const values = draft?.key === key ? draft : {
    key,
    rate: current ? String(current.rateBp / 100) : "",
  };
  return (
    <FormDialog open title={seller ? "Manage Overrides" : "Set Seller Override"}
      description="Applies to this seller’s future issuances and takes priority over scheduled rates."
      submitText={seller ? (current ? "Save Changes" : "Add Override") : "Save Rate"} error={error} pending={save.isPending}
      onClose={onClose} onSubmit={() => {
        if (fromSale && !selectedSale) {
          setError("Choose a sale for this customer, or set the rate directly for a seller.");
          return;
        }
        const rateBp = values.rate.trim() ? parseCommissionRate(values.rate) : null;
        if (fromSale && !memberId) {
          setError(`This sale has no available ${role === "DSC" ? "closing seller" : "referrer"} to set a rate for.`);
          return;
        }
        if (!memberId || !product || rateBp === null) {
          setError("Choose a seller and enter a valid rate. Use 0 for an approved zero.");
          return;
        }
        void save.mutateAsync({ memberId, product, role, rateBp, reason }).then(() => {
          toast.success("Seller override saved.");
          onClose();
        }).catch((failure: Error) => setError(failure.message));
      }}>
      {seller ? null : <SelectField label="Customer" value={customerId} options={customers} allowClear clearLabel="Set rate directly for a seller"
        loading={loadingSales} placeholder="Search by customer name"
        hint="Optional. Select a customer to find the seller on an existing sale."
        error={readingLink && !linkedSale && !loadingSales ? "This sale could not be opened. Select a customer or set the rate directly." : undefined}
        onChange={(value) => {
          setCustomerChoice(value);
          setSaleChoice(undefined);
          setRole("DSC");
          resetRateFields();
        }} />}
      {customerId ? (
        <SelectField label="Sale" required value={selectedSale?.id ?? ""} disabled={customerSales.length === 1}
          options={customerSales.map((sale) => ({ value: sale.id, label: sale.label }))}
          onChange={(value) => {
            setSaleChoice(value);
            setCustomerChoice(customerId);
            setRole("DSC");
            resetRateFields();
          }} />
      ) : null}
      <SelectField label="Seller" required value={memberId} disabled={fromSale || Boolean(seller)} onChange={(value) => {
        setDirectSeller(value);
        resetRateFields();
      }}
        options={directory.members.map(({ id, name }) => ({ value: id, label: name }))} />
      <SelectField label="Product" required value={product} disabled={fromSale || Boolean(seller)} onChange={(value) => {
        setDirectProduct(value);
        resetRateFields();
      }} options={[{ value: "VIP", label: "VIP" }, { value: "IGP", label: "Property (IGP)" }]} />
      <SelectField label="Commission type" required value={role} onChange={(value) => {
        setRole(value);
        resetRateFields();
      }} options={[{ value: "DSC", label: roleLabel("DSC") }, { value: "DRI", label: roleLabel("DRI"), disabled: fromSale && !selectedSale?.referrerMemberId }]} />
      <TextField label="Override rate (%)" required hint="Enter 0 for an approved zero." inputMode="decimal" value={values.rate} onChange={(rate) => setDraft({ ...values, rate })} />
      <TextField placeholder="Who approved this rate, and why?" label="Reason" value={reason} onChange={setReason} />
      {current && onRemove ? (
        <Button type="button" variant="outline" className="tw:justify-self-start" disabled={save.isPending} onClick={() => onRemove(current)}>
          Remove Override
        </Button>
      ) : null}
    </FormDialog>
  );
}
