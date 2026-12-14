"use client";

import { useCustomer } from "@/data/queries";
import { useContractsPage } from "@/data/business-queries";
import type { ContractView } from "@/data/contracts/contract-repository";
import { preferOpenContract } from "@/modules/contracts/rules";
import { isEditableRegistration } from "@/modules/customers/review";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { ErrorState } from "@/shared/components/modern/error-state";
import { FormSkeleton } from "@/shared/components/modern/skeletons";
import { AdminPage } from "@/shared/components/admin";
import { CustomerApplicationWizard } from "./customer-wizard";

/**
 * New and Edit customer share one layout: the same stepped application wizard.
 * Editing pre-fills the wizard from the saved record; submitted customers are
 * saved through the audited correction workflow.
 */
export function CustomerFormPage({ customerId }: { customerId?: string }) {
  const customers = useCustomer(customerId);
  const existing = customerId ? customers.data ?? undefined : undefined;
  const isCorrection = Boolean(existing && !isEditableRegistration(existing.status) && existing.status !== "rejected");
  const contracts = useContractsPage({ limit: 500, page: 1, customerId }, { enabled: isCorrection });
  const purchases = isCorrection && !contracts.isPlaceholderData ? contracts.data?.items ?? [] : [];
  const purchase = purchases.reduce<ContractView | undefined>(preferOpenContract, undefined) ?? purchases[0];
  const loading = (Boolean(customerId) && customers.isLoading) || (isCorrection && (contracts.isPending || contracts.isPlaceholderData));
  return (
    <AdminPage anyOf={["customers"]} title={customerId ? "Edit Customer" : "New Customer"} crumbs={[{ label: "Customers", href: "/admin/customers" }, { label: customerId ? "Edit" : "New" }]}>
      {loading ? (
        <FormSkeleton fields={5} />
      ) : customerId && customers.error && !existing ? (
        <ErrorState text={customers.error instanceof Error ? customers.error.message : undefined} onRetry={() => void customers.refetch()} />
      ) : customerId && !existing ? (
        <InfoNote title="Customer Not Found">This customer does not exist or is not visible to this account.</InfoNote>
      ) : isCorrection && contracts.isError && !contracts.data ? (
        <ErrorState text="Could not check the customer's contracts." onRetry={() => void contracts.refetch()} />
      ) : (
        <CustomerApplicationWizard key={existing?.id ?? "new"} existing={existing} purchase={purchase} />
      )}
    </AdminPage>
  );
}
