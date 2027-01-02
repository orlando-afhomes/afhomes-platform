"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useCommissions, useOperation } from "@/data/business-queries";
import { AreaPage } from "@/shared/components/admin";
import { ADMIN_AREA_TABS, type AdminAreaTabValue } from "../navigation";
import { useAdminAreaTabAccess } from "../use-navigation";
import { Button } from "@/shared/ui/button";
import { ContractStartDialog } from "../components/contract-dialog";
import { LeaderPayrollPanel } from "./leader-payroll";
import { AllowanceRatesPanel } from "./allowance-rates";
import { CommissionRatesPanel, type RateSaleContext } from "./commission-assignment";
import { CommissionRecoveryPanel, useCommissionRecoveryVisible } from "./commissions-page";
import { SellerCommissionsPanel } from "./seller-commissions";

/** Leader payroll with the start date each leader needs before a month can be prepared (doc 08 section 15.3). */
function LeaderAllowancesTab() {
  const canSetStart = useOperation("commission.rates.manage");
  const client = useQueryClient();
  const [startOpen, setStartOpen] = useState(false);
  return (
    <>
      {canSetStart ? <div className="tw:flex tw:justify-end"><Button type="button" variant="outline" onClick={() => setStartOpen(true)}>Contract Start Dates</Button></div> : null}
      {startOpen ? <ContractStartDialog onClose={() => { setStartOpen(false); void client.invalidateQueries({ queryKey: ["leader-payroll"] }); }} /> : null}
      <LeaderPayrollPanel />
    </>
  );
}

export function CommissionsAreaPage() {
  const access = useAdminAreaTabAccess("commissions");
  const recoveryAllowed = useCommissionRecoveryVisible();
  const commissionsLoading = useCommissions().isLoading;
  const router = useRouter();
  const params = useSearchParams();
  // A direct link stays on its tab until the commission list can answer.
  const recoveryVisible = recoveryAllowed || (commissionsLoading && params?.get("tab") === "recovery");
  const saleId = access.commissions && ["commissions", "rates"].includes(params?.get("tab") ?? "")
    ? params.get("sale") : null;
  const saleRole = params?.get("role") === "DRI" ? "DRI" : "DSC";
  const saleContext: RateSaleContext | undefined = saleId ? { saleId, role: saleRole } : undefined;
  const saleLink = saleId ? `${saleId}:${saleRole}` : "";
  useEffect(() => {
    if (saleId && params?.get("tab") === "rates") {
      const next = new URLSearchParams(params.toString());
      next.set("tab", "commissions");
      router.replace(`/admin/commissions?${next}`);
    }
  }, [params, router, saleId]);
  const [seenSaleLink, setSeenSaleLink] = useState(saleLink);
  const [editing, setEditing] = useState(Boolean(saleLink));
  if (seenSaleLink !== saleLink) {
    setSeenSaleLink(saleLink);
    setEditing(Boolean(saleLink));
  }

  const onEditingChange = (open: boolean) => {
    if (!open && saleContext) {
      const url = new URL(window.location.href);
      url.searchParams.delete("sale");
      url.searchParams.delete("role");
      // Pass null so Next synchronizes useSearchParams with the updated URL.
      window.history.replaceState(null, "", url);
    }
    setEditing(open);
  };
  const panels: Record<AdminAreaTabValue<"commissions">, () => ReactNode> = {
    commissions: () => (
      <SellerCommissionsPanel tableActions={
        <CommissionRatesPanel editing={editing} onEditingChange={onEditingChange} saleContext={saleContext} showSchedule={false} />
      } />
    ),
    recovery: () => <CommissionRecoveryPanel />,
    rates: () => <CommissionRatesPanel editing={false} onEditingChange={onEditingChange} />,
    allowances: () => <LeaderAllowancesTab />,
    "allowance-rates": () => <AllowanceRatesPanel />,
  };
  const tabs = ADMIN_AREA_TABS.commissions.map(({ label, value }) => ({
    label,
    value,
    allowed: access[value] && (value !== "recovery" || recoveryVisible),
    render: panels[value],
  }));

  return (
    <AreaPage
      anyOf={["commissions", "sales"]}
      title="Commissions"
      tabs={tabs}
    />
  );
}
