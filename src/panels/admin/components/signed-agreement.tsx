"use client";

import { useState } from "react";
import { FileSignature, FileText } from "lucide-react";
import { toast } from "sonner";
import type { ContractView, SignedAgreementFileView } from "@/data/contracts/contract-repository";
import { useAttachSignedAgreement, useRecordSignedAgreement, useReplaceSignedAgreement } from "@/data/business-queries";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { FormDialog } from "@/shared/components/modern/form-dialog";
import { AdminSection } from "@/shared/components/admin";
import { FilePicker } from "@/shared/forms/modern/file-picker";
import { TextAreaField } from "@/shared/forms/modern";
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_LABEL } from "@/shared/lib/file-data";
import { formatDate } from "@/shared/lib/format-date";
import { Button, buttonVariants } from "@/shared/ui/button";

type SignedAgreementMode = "record" | "attach" | "replace";

const uploadStamp = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila" });

function uploadedText(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : uploadStamp.format(date);
}

function isPdfFile(file: File): boolean {
  return file.type === "application/pdf" || (file.type === "" && /\.pdf$/i.test(file.name));
}

const MODE_TEXT: Record<SignedAgreementMode, { title: string; submitText: string; success: string }> = {
  record: {
    title: "Record Signed Reservation Agreement?",
    submitText: "Record Agreement",
    success: "Signed agreement recorded.",
  },
  attach: {
    title: "Attach Signed Reservation Agreement PDF",
    submitText: "Upload Signed PDF",
    success: "Signed agreement PDF attached.",
  },
  replace: {
    title: "Replace Signed Agreement PDF",
    submitText: "Replace PDF",
    success: "Signed agreement PDF replaced.",
  },
};

/** Upload dialog for recording, backfilling or replacing the signed Reservation Agreement PDF. */
export function SignedAgreementDialog({ contract, mode, onClose }: {
  contract: Pick<ContractView, "id" | "customerName" | "signedAgreementRecordedDate" | "signedAgreementFiles">;
  mode: SignedAgreementMode;
  onClose: () => void;
}) {
  const record = useRecordSignedAgreement();
  const attach = useAttachSignedAgreement();
  const replace = useReplaceSignedAgreement();
  const [file, setFile] = useState<File | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | undefined>();
  const pending = record.isPending || attach.isPending || replace.isPending;
  const files = contract.signedAgreementFiles ?? [];
  const current = files[files.length - 1];
  const text = MODE_TEXT[mode];
  const description = mode === "record"
    ? "Upload the signed PDF. It will be stored privately."
    : mode === "attach"
      ? `Upload the missing signed PDF. The recorded date stays ${formatDate(contract.signedAgreementRecordedDate)}.`
      : "Upload a new signed PDF and give a reason. Earlier versions are kept.";

  const chooseFile = (next: File | undefined) => {
    if (!next) return;
    if (!isPdfFile(next)) {
      setError("Choose a PDF file.");
      return;
    }
    if (next.size === 0) {
      setError("The selected PDF is empty.");
      return;
    }
    if (next.size > MAX_UPLOAD_BYTES) {
      setError(`Choose a PDF up to ${MAX_UPLOAD_LABEL}.`);
      return;
    }
    setError(undefined);
    setFile(next);
  };

  const submit = async () => {
    if (!file) {
      setError("Choose the signed agreement PDF.");
      return;
    }
    if (mode === "replace" && !reason.trim()) {
      setError("Provide a reason for replacing the signed agreement PDF.");
      return;
    }
    setError(undefined);
    try {
      if (mode === "record") await record.mutateAsync({ id: contract.id, file });
      else if (mode === "attach") await attach.mutateAsync({ id: contract.id, file });
      else await replace.mutateAsync({ id: contract.id, file, reason: reason.trim() });
      toast.success(text.success);
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save the signed agreement PDF.");
    }
  };

  return (
    <FormDialog
      open
      title={text.title}
      description={description}
      submitText={text.submitText}
      submitVariant={mode === "replace" ? "default" : "success"}
      pending={pending}
      error={error}
      onClose={onClose}
      onSubmit={() => void submit()}
    >
      {mode === "replace" && current ? (
        <p className="tw:m-0 tw:text-sm tw:text-muted-foreground">
          Current PDF: <span className="tw:font-medium tw:text-foreground">{current.fileName}</span>
        </p>
      ) : null}
      <FilePicker
        variant="panel"
        label="Signed Agreement PDF (Required)"
        fileName={file?.name}
        accept="application/pdf"
        hint={`PDF only · Up to ${MAX_UPLOAD_LABEL} · Stored privately`}
        disabled={pending}
        onSelect={chooseFile}
        onClear={() => { setFile(null); setError(undefined); }}
      />
      {mode === "replace" ? (
        <TextAreaField
          label="Replacement reason"
          required
          value={reason}
          onChange={(value) => { setReason(value); setError(undefined); }}
          placeholder="Why is the signed PDF being replaced?"
          disabled={pending}
        />
      ) : null}
    </FormDialog>
  );
}

/** Overview panel showing the recorded date, stored PDFs, version history and allowed actions. */
export function SignedAgreementPanel({ contract, canApprove }: { contract: ContractView; canApprove: boolean }) {
  const [mode, setMode] = useState<SignedAgreementMode | null>(null);
  const files = contract.signedAgreementFiles ?? [];
  const current = files[files.length - 1];
  const previous = files.slice(0, -1).reverse();
  const recorded = Boolean(contract.signedAgreementRecordedDate);
  const canUpload = canApprove && !contract.replacedByContractId && contract.status !== "cancelled" && contract.cancellation?.status !== "requested";

  return (
    <AdminSection title="Signed Agreement" icon={FileSignature}>
      <div className="tw:flex tw:flex-col tw:gap-4">
        {!recorded ? (
          <p className="tw:m-0 tw:text-sm tw:text-muted-foreground">Not Yet Recorded. Use Record Agreement when the signed PDF is ready.</p>
        ) : (
          <>
            <div className="tw:flex tw:flex-wrap tw:items-baseline tw:justify-between tw:gap-x-3 tw:gap-y-1">
              <span className="tw:text-sm tw:font-medium tw:text-foreground">Recorded Date</span>
              <time dateTime={contract.signedAgreementRecordedDate} className="tw:text-sm tw:font-medium tw:text-foreground tw:tabular-nums">
                {formatDate(contract.signedAgreementRecordedDate)}
              </time>
            </div>

            {current ? (
              <div className="tw:flex tw:flex-col tw:gap-3 tw:rounded-xl tw:border tw:border-border tw:bg-muted/30 tw:p-4">
                <div className="tw:flex tw:items-start tw:gap-3">
                  <span
                    aria-hidden="true"
                    className="tw:flex tw:size-9 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-lg tw:bg-primary/10 tw:text-primary"
                  >
                    <FileText className="tw:size-4" />
                  </span>
                  <div className="tw:flex tw:min-w-0 tw:flex-1 tw:flex-col tw:gap-0.5">
                    <span className="tw:text-xs tw:font-medium tw:text-muted-foreground">Current PDF · Version {current.version}</span>
                    <span className="tw:text-sm tw:font-medium tw:wrap-anywhere tw:text-foreground">{current.fileName}</span>
                    <span className="tw:text-xs tw:text-muted-foreground">
                      {uploadedText(current.uploadedAt)} · Uploaded By {current.uploadedByName || "Unknown"}
                    </span>
                  </div>
                </div>
                <div className="tw:flex tw:flex-wrap tw:gap-2">
                  <a href={current.url} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline", size: "sm" })}>
                    <FileText aria-hidden="true" className="tw:size-3.5" />
                    View PDF
                  </a>
                  {canUpload ? (
                    <Button type="button" variant="orange" size="sm" onClick={() => setMode("replace")}>Replace PDF</Button>
                  ) : null}
                </div>
              </div>
            ) : (
              <InfoNote tone="warning" title="Signed PDF Missing">
                <div className="tw:flex tw:flex-col tw:items-start tw:gap-3">
                  <span>The agreement date is recorded, but no signed PDF is stored yet.</span>
                  {canUpload ? (
                    <Button type="button" variant="outline" size="sm" onClick={() => setMode("attach")}>Upload Signed PDF</Button>
                  ) : null}
                </div>
              </InfoNote>
            )}

            {previous.length > 0 ? (
              <div className="tw:flex tw:flex-col tw:gap-2">
                <h3 className="tw:m-0 tw:text-xs tw:font-semibold tw:text-muted-foreground">Previous Versions</h3>
                <ul className="tw:m-0 tw:flex tw:list-none tw:flex-col tw:gap-2 tw:p-0">
                  {previous.map((file: SignedAgreementFileView) => (
                    <li key={file.fileId} className="tw:flex tw:flex-wrap tw:items-start tw:justify-between tw:gap-2 tw:rounded-lg tw:border tw:border-border tw:bg-muted/30 tw:px-3 tw:py-2.5">
                      <div className="tw:flex tw:min-w-0 tw:flex-1 tw:flex-col tw:gap-0.5">
                        <span className="tw:text-sm tw:font-medium tw:wrap-anywhere tw:text-foreground">{file.fileName}</span>
                        <span className="tw:text-xs tw:text-muted-foreground">
                          Version {file.version} · {uploadedText(file.uploadedAt)} · Uploaded By {file.uploadedByName || "Unknown"}
                        </span>
                        {file.reason ? <span className="tw:text-xs tw:text-muted-foreground">Reason: {file.reason}</span> : null}
                      </div>
                      <a href={file.url} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline", size: "sm" })}>
                        View PDF
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </>
        )}
      </div>
      {mode ? <SignedAgreementDialog contract={contract} mode={mode} onClose={() => setMode(null)} /> : null}
    </AdminSection>
  );
}
