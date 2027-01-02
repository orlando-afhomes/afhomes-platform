import type { HistoryBatchStatus } from "@/modules/history/batch";
import type { OldKind } from "@/modules/history/types";
import { ToneBadge, type BadgeTone } from "@/shared/components/modern/status-badge";

export const KIND_LABEL: Record<OldKind, string> = { accreditation: "Sellers", sale: "VIP Sales" };
const STATUS: Record<HistoryBatchStatus, { label: string; tone: BadgeTone }> = {
  draft: { label: "Draft", tone: "neutral" }, submitted: { label: "Waiting For Approval", tone: "amber" }, approved: { label: "Approved", tone: "green" }, rejected: { label: "Rejected", tone: "red" },
};
export const BatchBadge = ({ status }: { status: HistoryBatchStatus }) => <ToneBadge tone={STATUS[status].tone}>{STATUS[status].label}</ToneBadge>;
