"use client";

import {
  CalendarDays,
  Download,
  Eye,
  FileSignature,
  FolderOpen,
  IdCard,
  Receipt,
  User,
  type LucideIcon,
} from "lucide-react";
import { useCustomer } from "@/data/queries";
import type { ContractView } from "@/data/contracts/contract-repository";
import type { PaymentView } from "@/data/contracts/payment-repository";
import type { Customer } from "@/modules/customers/types";
import type { ContractRecord } from "./contract-sections";
import { formatDate } from "@/shared/lib/format-date";
import { humanize } from "@/shared/lib/humanize";
import { cn } from "@/shared/lib/utils";
import { ToneBadge, toneClass, type BadgeTone } from "@/shared/components/modern/status-badge";
import { buttonVariants } from "@/shared/ui/button";

type ContractFileItem = {
  id: string;
  name: string;
  category: string;
  sortDate: string;
  dateLabel: string;
  meta: string | null;
  url: string;
  tone: BadgeTone;
  Icon: LucideIcon;
};

function formatFileDate(value: string | null | undefined): string {
  if (!value) return "No Date";
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return formatDate(value);
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return value;
  return new Date(time).toLocaleDateString("en-PH", {
    timeZone: "Asia/Manila",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function buildFiles({
  contracts,
  payments,
  customer,
}: {
  contracts: readonly ContractView[];
  payments: readonly PaymentView[];
  customer?: Customer;
}): ContractFileItem[] {
  return [
    ...contracts.flatMap((contract) =>
      (contract.signedAgreementFiles ?? []).map((file) => ({
        id: `agreement-${contract.id}-${file.fileId}`,
        name: file.fileName,
        category: "Signed Agreement",
        sortDate: file.uploadedAt,
        dateLabel: formatFileDate(file.uploadedAt),
        meta: [`Version ${file.version}`, file.uploadedByName ? `Uploaded By ${file.uploadedByName}` : null, file.reason ? `Reason: ${file.reason}` : null].filter(Boolean).join(" · ") || null,
        url: file.url,
        tone: "success" as const,
        Icon: FileSignature,
      })),
    ),
    ...payments.filter((payment) => payment.evidenceFileDataUrl).map((payment) => {
      const uploadedAt = payment.evidenceUploadedAt ?? payment.paidDate;
      return {
        id: `payment-${payment.id}`,
        name: payment.evidenceFileName || "Receipt File",
        category: "Payment",
        sortDate: uploadedAt,
        dateLabel: formatFileDate(uploadedAt),
        meta: humanize(payment.purpose),
        url: payment.evidenceFileDataUrl!,
        tone: "info" as const,
        Icon: Receipt,
      };
    }),
    ...(customer?.governmentIdImage ? [{
      id: "customer-id-primary",
      name: customer.governmentIdImage.fileName,
      category: "ID",
      sortDate: customer.governmentIdImage.uploadedAt ?? "",
      dateLabel: formatFileDate(customer.governmentIdImage.uploadedAt),
      meta: "Primary",
      url: customer.governmentIdImage.dataUrl,
      tone: "violet" as const,
      Icon: IdCard,
    }] : []),
    ...(customer?.supplementaryHolder?.governmentIdImage ? [{
      id: "customer-id-supplementary",
      name: customer.supplementaryHolder.governmentIdImage.fileName,
      category: "ID",
      sortDate: customer.supplementaryHolder.governmentIdImage.uploadedAt ?? "",
      dateLabel: formatFileDate(customer.supplementaryHolder.governmentIdImage.uploadedAt),
      meta: "Supplementary",
      url: customer.supplementaryHolder.governmentIdImage.dataUrl,
      tone: "violet" as const,
      Icon: IdCard,
    }] : []),
    ...(customer?.profilePhoto ? [{
      id: "customer-profile-photo",
      name: customer.profilePhoto.fileName,
      category: "Profile Photo",
      sortDate: customer.profilePhoto.uploadedAt ?? "",
      dateLabel: formatFileDate(customer.profilePhoto.uploadedAt),
      meta: "Customer",
      url: customer.profilePhoto.dataUrl,
      tone: "teal" as const,
      Icon: User,
    }] : []),
  ].sort((a, b) => (Date.parse(b.sortDate) || 0) - (Date.parse(a.sortDate) || 0));
}

function FilesCard({ ariaLabel, subtitle, files, notice }: { ariaLabel: string; subtitle: string; files: ContractFileItem[]; notice?: string }) {
  return (
    <section aria-label={ariaLabel} className="tw:rounded-2xl tw:border tw:border-border tw:bg-card tw:p-5 tw:text-card-foreground tw:shadow-(--shadow-soft) tw:sm:p-6">
      <div className="tw:mb-4 tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-3">
        <div className="tw:flex tw:min-w-0 tw:items-center tw:gap-3">
          <span aria-hidden="true" className="tw:flex tw:size-10 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-xl tw:bg-primary/10 tw:text-primary">
            <FolderOpen className="tw:size-5" />
          </span>
          <div className="tw:min-w-0">
            <h3 className="tw:m-0 tw:text-lg tw:font-semibold tw:text-foreground">Files</h3>
            <p className="tw:m-0 tw:text-sm tw:text-muted-foreground">{subtitle}</p>
          </div>
        </div>
        {files.length > 0 ? <ToneBadge tone="neutral">{files.length} {files.length === 1 ? "File" : "Files"}</ToneBadge> : null}
      </div>
      {notice ? <p className="tw:mb-3 tw:text-sm tw:text-(--color-text-secondary)">{notice}</p> : null}
      {files.length === 0 ? (
        <p className="tw:m-0 tw:text-sm tw:text-muted-foreground">No Files Yet.</p>
      ) : (
        <ul className="tw:m-0 tw:flex tw:list-none tw:flex-col tw:gap-2.5 tw:p-0">
          {files.map((file) => (
            <li
              key={file.id}
              className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-3 tw:rounded-xl tw:border tw:border-border tw:bg-muted/20 tw:p-3.5 tw:transition-colors tw:hover:border-primary/25 tw:hover:bg-muted/40"
            >
              <div className="tw:flex tw:min-w-0 tw:flex-1 tw:items-start tw:gap-3">
                <span aria-hidden="true" className={cn("tw:flex tw:size-10 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-lg", toneClass(file.tone))}>
                  <file.Icon className="tw:size-4.5" />
                </span>
                <div className="tw:flex tw:min-w-0 tw:flex-1 tw:flex-col tw:gap-1">
                  <span className="tw:text-sm tw:font-semibold tw:wrap-anywhere tw:text-foreground">{file.name}</span>
                  <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-1.5 tw:text-xs">
                    <span className={cn("tw:inline-flex tw:items-center tw:rounded-full tw:px-2 tw:py-0.5 tw:text-[11px] tw:font-semibold", toneClass(file.tone))}>
                      {file.category}
                    </span>
                    <span className="tw:inline-flex tw:items-center tw:gap-1 tw:rounded-full tw:bg-(--color-brand-soft) tw:px-2 tw:py-0.5 tw:text-[11px] tw:font-semibold tw:text-(--color-brand-primary)">
                      <CalendarDays aria-hidden="true" className="tw:size-3 tw:shrink-0" />
                      <time dateTime={file.sortDate || undefined}>{file.dateLabel}</time>
                    </span>
                    {file.meta ? (
                      <span className="tw:inline-flex tw:items-center tw:rounded-full tw:bg-muted tw:px-2 tw:py-0.5 tw:text-[11px] tw:font-medium tw:text-(--color-text-secondary)">
                        {file.meta}
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>
              <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-2">
                <a href={file.url} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline", size: "sm" })}>
                  <Eye aria-hidden="true" className="tw:size-3.5" />
                  View
                </a>
                <a href={file.url} download={file.name} className={buttonVariants({ variant: "indigo", size: "sm" })}>
                  <Download aria-hidden="true" className="tw:size-3.5" />
                  Download
                </a>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Every stored file connected to this contract: signed agreements, payment proofs and customer IDs. */
export function ContractFilesSection({ record }: { record: ContractRecord }) {
  const { contract, payments } = record;
  const customerQuery = useCustomer(contract.customerId);
  const customer = customerQuery.data && !customerQuery.data.restricted ? customerQuery.data : undefined;
  const files = buildFiles({ contracts: [contract], payments, customer });
  return <FilesCard ariaLabel="Contract Files" subtitle="All files related to this contract." files={files} />;
}

/** Every stored file connected to this customer across all purchases. */
export function CustomerFilesSection({
  customer,
  contracts,
  payments,
  paymentsError,
}: {
  customer: Customer;
  contracts: readonly ContractView[];
  payments: readonly PaymentView[];
  paymentsError?: boolean;
}) {
  const files = buildFiles({ contracts, payments, customer: customer.restricted ? undefined : customer });
  return (
    <FilesCard
      ariaLabel="Customer Files"
      subtitle="All files related to this customer."
      files={files}
      notice={paymentsError ? "Payment proofs could not be loaded." : undefined}
    />
  );
}
