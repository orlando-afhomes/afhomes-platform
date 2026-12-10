"use client";

import { useParams } from "next/navigation";
import { CustomerDetailPage } from "./customer-detail";
import { CustomerFormPage } from "./customer-form";
import { FinanceCancellationDetailPage } from "./cancellation-detail";
import { FinanceCollectionDetailPage } from "./collection-detail";
import { SalesContractDetailPage } from "./contract-detail";

/** Route-level adapters: read the dynamic segment on the client, as the member detail page does. */
export function CustomerDetailRoute() {
  const { id } = useParams<{ id: string }>();
  return <CustomerDetailPage customerId={id} />;
}

export function CustomerEditRoute() {
  const { id } = useParams<{ id: string }>();
  return <CustomerFormPage customerId={id} />;
}

export function SalesContractDetailRoute() {
  const { id } = useParams<{ id: string }>();
  return <SalesContractDetailPage contractId={id} />;
}

export function FinanceCollectionDetailRoute() {
  const { id } = useParams<{ id: string }>();
  return <FinanceCollectionDetailPage contractId={id} />;
}

export function FinanceCancellationDetailRoute() {
  const { id } = useParams<{ id: string }>();
  return <FinanceCancellationDetailPage contractId={id} />;
}
