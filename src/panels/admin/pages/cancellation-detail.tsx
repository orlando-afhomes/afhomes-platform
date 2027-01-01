"use client";

import { totalVerifiedCentavos } from "@/modules/finance/rules";
import { CANCELLATION_GROUND_LABELS } from "@/modules/contracts/types";
import { formatDate } from "@/shared/lib/format-date";
import { DetailActions } from "@/shared/components/modern/detail-actions";
import { DetailList, DetailRow, InfoNote } from "@/shared/components/modern/detail-list";
import { Money } from "@/shared/components/modern/money";
import { AdminSection } from "@/shared/components/admin";
import { useCancellationActions } from "../components/cancellation-actions";
import { ContractLedgerSection, ContractPageFrame } from "../components/contract-sections";

const CRUMBS = [{ label: "Finance" }, { label: "Cancellations", href: "/admin/finance?tab=cancellations" }];

/** Finance decision on a requested cancellation with forfeiture. Requesters do not see decision actions, except a Super Administrator. */
export function FinanceCancellationDetailPage({ contractId }: { contractId: string }) {
  const { itemsFor, dialogs } = useCancellationActions();

  return (
    <ContractPageFrame
      contractId={contractId}
      anyOf={["finance"]}
      requiresCancellation
      parentCrumbs={CRUMBS}
      actions={({ contract }) => <DetailActions header actions={itemsFor(contract)} />}
    >
      {(record) => {
        const { contract } = record;
        const request = contract.cancellation;
        return (
          <>
            {request ? (
              <AdminSection title="Cancellation Request">
                <DetailList>
                  <DetailRow term="Status">{request.status === "requested" ? "Awaiting Finance decision" : "Confirmed"}</DetailRow>
                  <DetailRow term="Ground">{CANCELLATION_GROUND_LABELS[request.ground]}</DetailRow>
                  <DetailRow term="Reason">{request.reason}</DetailRow>
                  <DetailRow term="Requested by">{contract.cancellationRequesterName ?? "Former staff account"}</DetailRow>
                  <DetailRow term="Requested on">{formatDate(request.requestedAt)}</DetailRow>
                  <DetailRow term="Amount the company keeps"><Money value={request.status === "confirmed" ? (request.forfeitedCentavos ?? 0) : totalVerifiedCentavos(record.payments)} /></DetailRow>
                </DetailList>
              </AdminSection>
            ) : (
              <InfoNote title="No Cancellation Request">This contract has no cancellation request.</InfoNote>
            )}
            <ContractLedgerSection record={record} />
            {dialogs}
          </>
        );
      }}
    </ContractPageFrame>
  );
}
