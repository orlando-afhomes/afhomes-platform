"use client";

import { ReadOpenedRecord, useUnreadRows } from "../notifications/record-read";

import { Check, CircleCheck, Copy, Pencil, Wrench, X } from "lucide-react";
import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { notify } from "@/shared/components/modern/app-toaster";
import { useRegistrationApplications, useRegistrationReview, useRequestPasswordReset } from "@/data/queries";
import type { RegistrationApplication, RegistrationStatus } from "@/modules/accreditation/types";
import {
  REGISTRATION_STATUS_LABEL,
  applicantAddress,
  applicantDisplayName,
  canDecideRegistrations,
  canReviewRegistrations,
  correctionPath,
  isAwaitingOffice,
} from "@/modules/accreditation/registration";
import { manilaToday } from "@/modules/accreditation/dates";
import { programCategoryLabel } from "@/modules/sales-network/accredited-seller";
import { useProgramCategoryLabels } from "@/data/settings-queries";
import { AdminPage } from "@/shared/components/admin";
import { DataTable, type ColumnDef } from "@/shared/components/modern/data-table";
import { QueryState } from "@/shared/components/modern/query-state";
import { FilterBar } from "@/shared/components/modern/filter-bar";
import { FormDialog, ReasonDialog } from "@/shared/components/modern/form-dialog";
import { DetailActions } from "@/shared/components/modern/detail-actions";
import { RecordDetailsSheet, type DetailSection } from "@/shared/components/modern/record-sheet";
import { RowActionsMenu, type RowActionItem } from "@/shared/components/modern/row-menu";
import { StatusBadge } from "@/shared/components/modern/status-badge";
import { StandardDateField } from "@/shared/forms/modern";
import { formatDate } from "@/shared/lib/format-date";
import { useDevIdentity } from "@/shared/providers/identity-provider";
import { RegistrationCompletionDialog } from "./registration-dialog";
import type { TableOrder } from "@/shared/lib/table-order";

/** Newest application first; returned and pending applications rise ahead on the same date. */
const APPLICATION_ORDER: TableOrder<RegistrationApplication> = {
  date: (item) => item.submittedAt ?? item.createdAt,
  attention: (item) => (item.status === "needs_info" ? 3 : item.status === "submitted" || item.status === "pending_review" ? 2 : 0),
};

const ALL = "all";
const STATUS_FILTER = [
  { value: ALL, label: "All statuses" },
  { value: "waiting", label: "Waiting for the office" },
  ...(["submitted", "pending_review", "needs_info", "approved", "rejected"] as const).map((status) => ({ value: status, label: REGISTRATION_STATUS_LABEL[status] })),
];

const OPERATION_LABEL: Record<string, string> = {
  created: "Created",
  submitted: "Submitted by the applicant",
  resubmitted: "Corrected and resubmitted by the applicant",
  reviewed: "Checked and completed by the office",
  info_requested: "Returned to the applicant",
  approved: "Approved",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
};

type Action = { kind: "complete" | "approve" | "return" | "reject"; id: string };

function StatusTag({ status }: { status: RegistrationStatus }) {
  return <StatusBadge status={status} label={REGISTRATION_STATUS_LABEL[status]} />;
}

function maskedId(value: string): string {
  return value.length <= 4 ? "••••" : `${"•".repeat(value.length - 4)}${value.slice(-4)}`;
}

function applicantRows(item: RegistrationApplication["applicant"]) {
  return [
    { label: "Name", value: applicantDisplayName(item) },
    { label: "Mobile", value: item.mobileNumber },
    { label: "Email", value: item.email },
    { label: "Birth date", value: formatDate(item.dateOfBirth) },
    { label: "Address", value: applicantAddress(item) },
  ];
}

function detailSections(application: RegistrationApplication, programOptions: ReadonlyArray<{ value: string; label: string }>): DetailSection[] {
  const sections: DetailSection[] = [
    {
      title: "Application",
      rows: [
        { label: "Reference", value: <span className="tw:font-mono">{application.reference}</span> },
        { label: "Submission number", value: application.version },
        { label: "Submitted", value: formatDate(application.submittedAt) },
        { label: "Sponsor", value: application.sponsorLabel },
        ...(application.decisionReason ? [{ label: application.status === "rejected" ? "Rejected because" : "Returned because", value: application.decisionReason }] : []),
      ],
    },
    { title: "Applicant", rows: applicantRows(application.applicant) },
  ];
  const completion = application.completion;
  if (completion) {
    sections.push({
      title: "Seller Details (Office)",
      rows: [
        { label: "Gender", value: completion.gender },
        { label: "Civil status", value: completion.civilStatus },
        { label: "Government ID", value: `${completion.governmentIdType}, ${maskedId(completion.governmentIdNumber)}` },
        { label: "Application date", value: formatDate(completion.cardApplicationDate) },
        { label: "Program", value: programCategoryLabel(completion.programCategory, programOptions) },
        { label: "Card level", value: completion.vipCardLevel },
        { label: "Profile photo", value: completion.profilePhotoName },
      ],
    });
  }
  for (const version of application.versions.filter((item) => item.version < application.version).reverse()) {
    sections.push({
      title: `Earlier Submission ${version.version}`,
      rows: [{ label: "Submitted", value: formatDate(version.submittedAt) }, ...applicantRows(version.applicant), { label: "Returned because", value: version.returnReason ?? "—" }],
    });
  }
  return sections;
}

/** OST application queue (doc 03 section 9.2): Clerk checks, the Administrator or Super Administrator decides. */
export function RegistrationApplicationsPage({ embedded = false }: { embedded?: boolean } = {}) {
  const { identity } = useDevIdentity();
  const applications = useRegistrationApplications();
  const isRowUnread = useUnreadRows("registration");
  const programOptions = useProgramCategoryLabels();
  const review = useRegistrationReview();
  const passwordReset = useRequestPasswordReset();
  const canReview = canReviewRegistrations(identity);
  const canDecide = canDecideRegistrations(identity);
  const [search, setSearch] = useState("");
  const requested = useSearchParams()?.get("status");
  const [status, setStatus] = useState(() => STATUS_FILTER.find((item) => item.value === requested)?.value ?? ALL);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [action, setAction] = useState<Action | null>(null);
  const [approvedStart, setApprovedStart] = useState(manilaToday());
  const [approveError, setApproveError] = useState<string | undefined>();

  const all = useMemo(() => applications.data ?? [], [applications.data]);
  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return all
      .filter((item) => status === ALL || (status === "waiting" ? isAwaitingOffice(item.status) : item.status === status))
      .filter((item) => !term || [item.reference, applicantDisplayName(item.applicant), item.applicant.email, item.sponsorLabel].some((text) => text.toLowerCase().includes(term)))
      .sort((a, b) => (b.submittedAt ?? "").localeCompare(a.submittedAt ?? ""));
  }, [all, search, status]);
  const detail = detailId ? all.find((item) => item.id === detailId) ?? null : null;
  const target = action ? all.find((item) => item.id === action.id) ?? null : null;

  const openAction = (kind: Action["kind"], id: string) => {
    setDetailId(null);
    setApproveError(undefined);
    setApprovedStart(manilaToday());
    setAction({ kind, id });
  };

  const actionsFor = (item: RegistrationApplication): RowActionItem[] => {
    const awaiting = isAwaitingOffice(item.status);
    const token = item.status === "needs_info" ? item.correctionToken : null;
    const items: RowActionItem[] = [];
    if (canReview && awaiting) items.push({ key: "complete", label: item.completion ? "Update Details" : "Add Details", variant: item.completion ? "warning" : "default", icon: item.completion ? Pencil : CircleCheck, onClick: () => openAction("complete", item.id) });
    if (canDecide && item.status === "pending_review") items.push({ key: "approve", label: "Approve", variant: "success", icon: Check, onClick: () => openAction("approve", item.id) });
    if (canDecide && awaiting) {
      items.push({ key: "return", label: "Request Fix", variant: "warning", icon: Wrench, onClick: () => openAction("return", item.id) });
      items.push({ key: "reject", label: "Reject", variant: "destructive", icon: X, onClick: () => openAction("reject", item.id) });
    }
    if (token) items.push({ key: "copy", label: "Copy Link", variant: "violet", icon: Copy, onClick: () => void copyLink(token) });
    return items;
  };

  const columns = useMemo<ColumnDef<RegistrationApplication, unknown>[]>(
    () => [
      { id: "reference", header: "Reference", cell: ({ row }) => <span className="tw:font-mono">{row.original.reference}</span> },
      { id: "applicant", header: "Applicant", cell: ({ row }) => <span className="tw:font-semibold">{applicantDisplayName(row.original.applicant)}</span> },
      { id: "sponsor", header: "Sponsor", meta: { className: "tw:hidden tw:md:table-cell" }, cell: ({ row }) => row.original.sponsorLabel },
      { id: "submitted", header: "Submitted", meta: { className: "tw:hidden tw:sm:table-cell" }, cell: ({ row }) => formatDate(row.original.submittedAt) },
      { id: "status", header: "Status", cell: ({ row }) => <StatusTag status={row.original.status} /> },
    ],
    [],
  );

  const copyLink = async (token: string) => {
    const url = `${window.location.origin}${correctionPath(token)}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied.");
    } catch {
      toast.error("Could not copy the link.", { description: url });
    }
  };

  const approve = async () => {
    if (!action) return;
    setApproveError(undefined);
    try {
      const approved = await review.approve.mutateAsync({ id: action.id, approvedStart });
      toast.success("Application approved.", { description: "The Outsourced Seller record was created and the accreditation number issued." });
      setAction(null);
      if (approved.accountId) void sendPasswordEmail(approved.accountId);
    } catch (failure) {
      setApproveError(failure instanceof Error ? failure.message : "Could not approve this application.");
    }
  };

  // The approval is already saved here, so a failed email never looks like a failed approval.
  const sendPasswordEmail = async (accountId: string) => {
    try {
      const { message } = await passwordReset.mutateAsync(accountId);
      toast.success("Password email requested.", { description: message });
    } catch {
      notify.warning("The application is approved, but the password email was not sent.", "Open the seller in Sales Network and choose Reset Password.");
    }
  };

  return (
    <AdminPage
      embedded={embedded}
      anyOf={["accreditation-registrations"]}
      title="Seller Applications"
      crumbs={[{ label: "Sales Network" }, { label: "Seller Applications" }]}
    >
      <FilterBar search={search} onSearch={setSearch} searchLabel="Search applications" searchPlaceholder="Applicant name or number" filters={[{ label: "Status filter", value: status, onChange: setStatus, options: STATUS_FILTER }]} />
      <QueryState isLoading={applications.isLoading} error={applications.error} onRetry={() => void applications.refetch()}>
        <DataTable<RegistrationApplication>
          isRowUnread={isRowUnread}
          caption="Seller Applications"
          orderBy={APPLICATION_ORDER}
          data={rows}
          columns={columns}
          getRowId={(item) => item.id}
          emptyText="No applications found."
          onRowOpen={(item) => setDetailId(item.id)}
          getRowLabel={(item) => `Open application ${item.reference}`}
          rowActions={(item) => <RowActionsMenu itemName={`application ${item.reference}`} extraItems={actionsFor(item)} />}
        />
      </QueryState>
      <ReadOpenedRecord type="registration" id={applications.isSuccess ? detail?.id : null} />
      <RecordDetailsSheet
        open={detail !== null}
        onClose={() => setDetailId(null)}
        title={detail ? applicantDisplayName(detail.applicant) : "Application"}
        subtitle={detail?.reference}
        badge={detail ? <StatusTag status={detail.status} /> : undefined}
        sections={
          detail
            ? [
                ...detailSections(detail, programOptions),
                ...(detail.status === "needs_info" && detail.correctionToken
                  ? [
                      {
                        title: "Private Correction Link",
                        rows: [
                          { label: "Link", value: <span className="tw:font-mono tw:text-xs">{correctionPath(detail.correctionToken)}</span> },
                          { label: "Delivery", value: "Email and text delivery is not available yet. Copy the link and send it to the applicant yourself." },
                        ],
                      },
                    ]
                  : []),
              ]
            : []
        }
        history={detail?.history.map((entry, index) => ({
          key: `${entry.changedAt}-${index}`,
          when: formatDate(entry.changedAt),
          text: `${OPERATION_LABEL[entry.operation] ?? entry.operation}${entry.note ? `: ${entry.note}` : ""}`,
        }))}
        footer={detail ? <DetailActions actions={actionsFor(detail)} /> : undefined}
      />
      {action?.kind === "complete" ? (
        <RegistrationCompletionDialog
          key={action.id}
          initial={target?.completion ?? null}
          onClose={() => setAction(null)}
          onSubmit={async (completion) => {
            await review.complete.mutateAsync({ id: action.id, completion });
            toast.success("Application checked. It is ready for the Administrator's decision.");
          }}
        />
      ) : null}
      <FormDialog
        open={action?.kind === "approve"}
        title="Approve This Application?"
        description={`This creates the Outsourced Seller record under ${target?.sponsorLabel ?? "the sponsor"} and issues the accreditation number. The seller sets their own password through the reset email; no temporary password is created.`}
        submitText="Approve and Issue Accreditation Number"
        submitVariant="success"
        pending={review.approve.isPending}
        error={approveError}
        onClose={() => setAction(null)}
        onSubmit={() => void approve()}
      >
        <StandardDateField id="registration-approved-start" label="Accreditation start date" required value={approvedStart} onChange={setApprovedStart} hint="The accreditation is valid for one year from this date." />
      </FormDialog>
      <ReasonDialog placeholder="For example: upload a clearer photo of your ID"
        open={action?.kind === "return"}
        title="Request Fix"
        description="The applicant gets a private link to fix this same application and send it again. Tell them what to fix."
        label="What the Applicant Should Fix"
        confirmText="Return Application" tone="warning"
        successText="Application returned. Copy the correction link from the application to send it."
        onClose={() => setAction(null)}
        onSubmit={(reason) => review.returnForCorrection.mutateAsync({ id: action?.id ?? "", reason })}
      />
      <ReasonDialog placeholder="Why is this application rejected?"
        open={action?.kind === "reject"}
        title="Reject This Application?"
        description="The application is closed. The applicant may apply again later."
        label="Reason for Rejecting"
        confirmText="Reject Application"
        danger
        successText="Application rejected."
        onClose={() => setAction(null)}
        onSubmit={(reason) => review.reject.mutateAsync({ id: action?.id ?? "", reason })}
      />
    </AdminPage>
  );
}
