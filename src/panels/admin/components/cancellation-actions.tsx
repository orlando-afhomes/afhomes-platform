"use client";

import { useState } from "react";
import { Ban, CircleX } from "lucide-react";
import { useOperation } from "@/data/business-queries";
import type { ContractView } from "@/data/contracts/contract-repository";
import type { RowActionItem } from "@/shared/components/modern/row-menu";
import { useDevIdentity } from "@/shared/providers/identity-provider";
import { ConfirmCancellationDialog, DeclineCancellationDialog } from "./contract-dialogs";

type Decision = "confirm" | "decline";

function cancellationItems(contract: ContractView, canDecide: boolean, reviewerId: string, isSuperAdmin: boolean, open: (decision: Decision) => void): RowActionItem[] {
  const request = contract.cancellation;
  if (!canDecide || request?.status !== "requested" || (request.requestedBy === reviewerId && !isSuperAdmin)) return [];
  return [
    { key: "confirm", label: "Confirm Cancellation", variant: "destructive", icon: CircleX, onClick: () => open("confirm") },
    { key: "decline", label: "Decline Cancellation", variant: "warning", icon: Ban, onClick: () => open("decline") },
  ];
}

export function useCancellationActions() {
  const canDecide = useOperation("finance.refund");
  const { identity } = useDevIdentity();
  const [selection, setSelection] = useState<{ contract: ContractView; decision: Decision } | null>(null);
  const close = () => setSelection(null);
  // Doc 01: a Super Administrator may both request and decide a cancellation; everyone else needs a second person.
  const isSuperAdmin = identity.status === "active" && identity.roles.includes("super_admin");
  const itemsFor = (contract: ContractView) => cancellationItems(contract, canDecide, identity.id, isSuperAdmin, (decision) => setSelection({ contract, decision }));
  const dialogs = !selection || !canDecide ? null : selection.decision === "confirm" ? (
    <ConfirmCancellationDialog contract={selection.contract} open onClose={close} />
  ) : (
    <DeclineCancellationDialog contract={selection.contract} open onClose={close} />
  );
  return { itemsFor, dialogs };
}
