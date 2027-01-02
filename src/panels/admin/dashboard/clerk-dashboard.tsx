"use client";

import { FileText, Receipt, ReceiptText, Users } from "lucide-react";
import { useDashboardOverview } from "@/data/business-queries";
import { DashboardHeader } from "@/shared/components/dashboard/dashboard-layout";
import { DashboardPendingActions, DashboardPendingItem } from "@/shared/components/dashboard/pending-actions";

/** Clerk to-do list: what needs the Clerk's own attention. Each count links to the page where it is handled. */
export function ClerkDashboard() {
  // IR-4B0E: the counts come from the server; this page has no date range, so it asks for today alone.
  const overview = useDashboardOverview({ from: "", to: "", valid: false });
  const returnedReceipts = overview.data?.payments.returnedByMe ?? 0;
  const slipsWaiting = overview.data?.payments.slipsWaiting;
  const openContracts = overview.data?.contracts.open ?? 0;
  const openCustomers = overview.data?.customers?.open ?? 0;

  return (
    <>
      <DashboardHeader title="My To-Do List" description="Work waiting for you." />
      <div className="tw:mt-6 tw:max-w-2xl">
        <DashboardPendingActions title="To Do" description="Open an item to finish it">
          {slipsWaiting != null ? (
            <DashboardPendingItem
              href="/admin/customers?status=payment-slips"
              label="Payment Slips To Enter"
              count={slipsWaiting}
              icon={Receipt}
              tone="accent"
              loading={overview.isLoading}
              error={overview.error}
            />
          ) : null}
          <DashboardPendingItem
            href="/admin/sales?tab=contracts&status=returned-receipts"
            label="Returned Receipts To Correct"
            count={returnedReceipts}
            icon={ReceiptText}
            tone="accent"
            loading={overview.isLoading}
            error={overview.error}
          />
          <DashboardPendingItem
            href="/admin/sales?tab=contracts&status=open"
            label="Contracts To Finish Or Fix"
            count={openContracts}
            icon={FileText}
            tone="info"
            loading={overview.isLoading}
            error={overview.error}
          />
          <DashboardPendingItem
            href="/admin/customers"
            label="Customers To Finish Or Fix"
            count={openCustomers}
            icon={Users}
            tone="brand"
            loading={overview.isLoading}
            error={overview.error}
          />
        </DashboardPendingActions>
      </div>
    </>
  );
}
