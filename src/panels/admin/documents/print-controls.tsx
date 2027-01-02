"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Clock3, Download, ExternalLink, FileText, IdCard, Info, Printer, RefreshCw } from "lucide-react";
import { Spinner } from "@/shared/ui/spinner";
import { useOperation } from "@/data/business-queries";
import { SESSION_EXPIRED_EVENT } from "@/data/http/client";
import { useDevIdentity } from "@/shared/providers/identity-provider";
import { Button, buttonVariants } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { FilePicker } from "@/shared/forms/modern/file-picker";
import { SignedAgreementDialog } from "../components/signed-agreement";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { grantPrintBlockReason, templateKeyFor } from "@/modules/contracts/print-data";
import type { CustomerDraftInput } from "@/modules/customers/types";
import type { ContractView } from "@/data/contracts/contract-repository";
import type { PaymentView } from "@/data/contracts/payment-repository";

type DraftDocument = {
  customer: CustomerDraftInput;
  customerId?: string;
  tierCode: string;
  priceCentavos: number;
  schemeLabel: string;
};

type PrintSource =
  | { kind: "draft"; draft: DraftDocument }
  | { kind: "application"; id: string; contractId?: string }
  | { kind: "reservation" | "grant" | "finance"; id: string };

type PreparedPdf = { at: Date; label: string; pdf: Blob };

const timestamp = new Intl.DateTimeFormat("en-PH", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Manila" });
const pdfError = "The PDF Could Not Be Prepared. Try Again.";

/** Short, direct wording for the Grant print-block notice (the stored check keeps its full text). */
function shortGrantReason(reason: string): string {
  const exact: Record<string, string> = {
    "This contract has been replaced.": "Contract replaced.",
    "The Grant says the customer is Filipino, but the customer record says something else. Ask Legal for the right wording.": "Customer is not recorded as Filipino. Ask Legal.",
    "This contract has been cancelled.": "Contract cancelled.",
    "A cancellation request is awaiting a decision.": "Cancellation awaiting decision.",
    "There is no Grant for this card level.": "No Grant for this card level.",
    "The payment plan is not approved and set up for printing.": "Payment plan not approved for printing.",
    "The VIP Number has not been issued yet.": "VIP Number pending.",
    "The contract price is missing or invalid.": "Contract price missing or invalid.",
    "The payment schedule is missing.": "Payment schedule missing.",
    "The payment schedule contains an invalid amount.": "Schedule has an invalid amount.",
    "The payment schedule does not match the contract price.": "Schedule does not match the contract price.",
    "The required payment is missing or invalid.": "Required payment missing or invalid.",
    "Verified payments do not cover the full reservation fee after any refunds or reversals.": "Verified payments do not cover the reservation fee.",
    "Verified payments do not cover the required initial payment after any refunds or reversals.": "Verified payments do not cover the required initial payment.",
    "The Grant validity snapshot is missing or cannot be expressed (need at least three years).": "Grant needs at least three years of validity.",
    "The contract has no benefits snapshot for the Grant.": "Grant benefits snapshot missing.",
    "The Grant benefits snapshot needs at least one annual gift cycle.": "Grant needs at least one yearly gift cycle.",
    "The Grant benefits snapshot does not match its annual Welcome Gift tranches.": "Grant yearly gift totals do not match.",
    "The Grant benefits snapshot weekday and weekend points do not add up to one annual tranche.": "Grant weekday and weekend points do not match.",
    "Grant wording supports at most one supplementary cardholder.": "Grant allows at most one extra cardholder.",
    "The Grant discount snapshot is above one hundred percent.": "Grant discount is over 100%.",
  };
  const short = exact[reason]
    ?? reason.replace(/^The (.+) Grant benefits snapshot is incomplete\.$/, "$1 Grant benefits are incomplete.");
  return short.replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

function documentPath(source: PrintSource) {
  if (source.kind === "draft") return "/api/v1/vip-documents/draft";
  const search = new URLSearchParams({ kind: source.kind });
  if (source.kind === "application" && source.contractId) search.set("contractId", source.contractId);
  return `/api/v1/vip-documents/${encodeURIComponent(source.id)}?${search}`;
}

async function preparePdf(source: PrintSource, path: string, signal: AbortSignal): Promise<PreparedPdf> {
  const response = await fetch(path, {
    credentials: "same-origin", cache: "no-store", signal,
    ...(source.kind === "draft" ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(source.draft) } : { method: "GET" }),
  });
  if (!response.ok) {
    if (response.status === 401) window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
    const body = await response.json().catch(() => null) as { error?: { message?: string } } | null;
    throw new Error(body?.error?.message || pdfError);
  }
  if (response.headers.get("Content-Type")?.split(";")[0]?.trim().toLowerCase() !== "application/pdf") throw new Error(pdfError);
  const label = response.headers.get("X-Document-Label") || "document";
  return { at: new Date(), label, pdf: await response.blob() };
}

function temporaryPdfUrl(pdf: Blob) {
  const location = URL.createObjectURL(pdf);
  window.setTimeout(() => URL.revokeObjectURL(location), 60_000);
  return location;
}

function downloadPdf(pdf: Blob, filename: string) {
  const link = document.createElement("a");
  link.href = temporaryPdfUrl(pdf);
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
}

/** Loading state that holds the preview's footprint while the PDF is generated. */
function PrintLoading() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="tw:flex tw:h-[min(55dvh,32rem)] tw:min-h-64 tw:flex-col tw:overflow-hidden tw:rounded-xl tw:border tw:border-border tw:bg-muted/30"
    >
      <div aria-hidden="true" className="tw:flex tw:shrink-0 tw:items-center tw:justify-between tw:gap-3 tw:border-b tw:border-border tw:bg-card tw:px-4 tw:py-2.5">
        <div className="tw:flex tw:items-center tw:gap-2.5">
          <span className="tw:flex tw:size-7 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-md tw:bg-primary/10 tw:text-primary">
            <FileText className="tw:size-4" />
          </span>
          <span className="ui-skeleton tw:h-2.5 tw:w-28 tw:rounded-full" />
        </div>
        <div className="tw:flex tw:items-center tw:gap-1.5">
          <span className="ui-skeleton tw:h-6 tw:w-16 tw:rounded-md" />
          <span className="ui-skeleton tw:h-6 tw:w-10 tw:rounded-md" />
        </div>
      </div>
      <div className="tw:flex tw:min-h-0 tw:flex-1 tw:items-center tw:justify-center tw:p-5">
        <div aria-hidden="true" className="tw:flex tw:w-full tw:max-w-[17rem] tw:flex-col tw:rounded-lg tw:border tw:border-border tw:bg-card tw:p-5 tw:shadow-(--shadow-raised)">
          <div className="tw:flex tw:flex-col tw:items-center tw:gap-2 tw:border-b tw:border-border tw:pb-4">
            <span className="ui-skeleton tw:size-8 tw:rounded-full" />
            <span className="ui-skeleton tw:h-2.5 tw:w-28 tw:rounded-full" />
            <span className="ui-skeleton tw:h-1.5 tw:w-20 tw:rounded-full" />
          </div>
          <div className="tw:mt-4 tw:flex tw:flex-col tw:gap-2">
            <span className="ui-skeleton tw:h-1.5 tw:w-full tw:rounded-full" />
            <span className="ui-skeleton tw:h-1.5 tw:w-11/12 tw:rounded-full" />
            <span className="ui-skeleton tw:h-1.5 tw:w-4/5 tw:rounded-full" />
          </div>
          <div className="tw:mt-4 tw:grid tw:grid-cols-2 tw:gap-2">
            <span className="ui-skeleton tw:h-10 tw:rounded-md" />
            <span className="ui-skeleton tw:h-10 tw:rounded-md" />
          </div>
          <div className="tw:mt-4 tw:flex tw:flex-col tw:gap-2">
            <span className="ui-skeleton tw:h-1.5 tw:w-2/3 tw:rounded-full" />
            <span className="ui-skeleton tw:h-1.5 tw:w-full tw:rounded-full" />
          </div>
        </div>
      </div>
      <div className="tw:flex tw:shrink-0 tw:items-center tw:justify-center tw:gap-3 tw:border-t tw:border-border tw:bg-card tw:px-4 tw:py-3">
        <Spinner className="tw:size-5 tw:text-primary" />
        <div className="tw:flex tw:flex-col tw:text-left">
          <p className="tw:m-0 tw:text-sm tw:font-semibold tw:text-foreground">Preparing PDF…</p>
          <p className="tw:m-0 tw:text-xs tw:text-muted-foreground">Your Preview Will Appear Shortly.</p>
        </div>
      </div>
    </div>
  );
}

function PrintPreview({ file, title }: { file: Blob; title: string }) {
  const [preview, setPreview] = useState<{ file: Blob; url: string }>();
  useEffect(() => {
    const url = URL.createObjectURL(file);
    // Restrict the URL to the lifetime of the current preview.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPreview({ file, url });
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return preview?.file === file ? <iframe src={preview.url} title={`${title} preview`} className="tw:h-[55dvh] tw:w-full tw:rounded-md tw:border" /> : null;
}

type StoredSignedPdf = { fileName: string; url: string; version: number };

type SignedAgreementContract = Pick<ContractView, "id" | "customerName" | "signedAgreementRecordedDate" | "signedAgreementFiles">;

type PrintProps = {
  variant?: "info" | "indigo" | "violet";
  title: string;
  source?: PrintSource;
  allowSignedSample?: boolean;
  /** Signed Reservation Agreement PDF stored with the contract; replaces the temporary picker. */
  storedSigned?: StoredSignedPdf | null;
  /** Contract record used to open the Replace PDF dialog from the signed PDF row. */
  replaceContract?: SignedAgreementContract;
  currentVipNumber?: string;
};

export function VipPrintControl({ source, ...props }: PrintProps) {
  const { identity, status } = useDevIdentity();
  const canPrint = useOperation("vip-documents.print");
  if (!source || status !== "signed-in" || (source.kind !== "finance" && !canPrint)) return null;
  const path = documentPath(source);
  return <VipPrintSession key={`${identity.id}:${path}`} source={source} path={path} {...props} />;
}

function VipPrintSession({ title, variant = "info", source, path, allowSignedSample, storedSigned, replaceContract, currentVipNumber }: Omit<PrintProps, "source"> & { source: PrintSource; path: string }) {
  const [open, setOpen] = useState(false);
  const [replaceOpen, setReplaceOpen] = useState(false);
  const [copy, setCopy] = useState<PreparedPdf | null>(null);
  const [signed, setSigned] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const running = useRef<AbortController | null>(null);
  useEffect(() => () => running.current?.abort(), []);

  const request = async (action: "preview" | "open" | "download" | "signed") => {
    if (running.current) return;
    // Open synchronously while the browser still recognizes the user's click.
    const tab = action === "open" ? window.open("about:blank", "_blank") : null;
    if (action === "open" && !tab) {
      setError("Allow Pop-Ups To Open The PDF, Or Download It Instead.");
      return;
    }
    if (tab) tab.opener = null;
    const controller = new AbortController();
    running.current = controller;
    setBusy(true);
    setCopy(null);
    setError("");
    try {
      const next = await preparePdf(source, path, controller.signal);
      if (controller.signal.aborted) {
        tab?.close();
        return;
      }
      setCopy(next);
      if (tab) tab.location.replace(temporaryPdfUrl(next.pdf));
      if (action === "download") downloadPdf(next.pdf, `afhomes-${next.label}.pdf`);
      if (action === "signed" && signed) downloadPdf(signed, "afhomes-signed.pdf");
    } catch (failure) {
      tab?.close();
      if (!controller.signal.aborted) {
        setCopy(null);
        setSigned(null);
        setError(failure instanceof Error ? failure.message : pdfError);
      }
    } finally {
      running.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  };

  const attach = async (file: File | undefined) => {
    if (!file || !copy || !allowSignedSample || running.current) return;
    if ((file.type !== "application/pdf" && !(file.type === "" && /\.pdf$/i.test(file.name))) || file.size > 5 * 1024 * 1024) {
      setError("Choose A PDF No Larger Than 5 MB.");
      return;
    }
    const controller = new AbortController();
    running.current = controller;
    setBusy(true);
    setError("");
    try {
      const { PDFDocument } = await import("pdf-lib");
      const pdf = await PDFDocument.load(await file.arrayBuffer());
      if (pdf.getPageCount() === 0) throw new Error("Empty PDF");
      if (!controller.signal.aborted) setSigned(file);
    } catch {
      if (!controller.signal.aborted) setError("This PDF Could Not Be Opened. Choose A Readable PDF.");
    } finally {
      running.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  };

  return (
    <>
    <Dialog open={open} onOpenChange={(next) => {
      if (!running.current) {
        setOpen(next);
        if (!next) setCopy(null);
      }
    }}>
      <Button variant={variant} onClick={() => {
        setOpen(true);
        void request("preview");
      }}><Printer aria-hidden="true" />{title}</Button>
      <DialogContent showCloseButton={!busy} className="tw:flex tw:max-h-[calc(100dvh-2rem)] tw:flex-col tw:overflow-hidden tw:sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {busy && !copy ? "Preparing The PDF. Your Preview Will Appear Shortly." : "Review The PDF, Then Print It From The Viewer."}
          </DialogDescription>
        </DialogHeader>
        <div className="tw:grid tw:min-h-0 tw:grid-cols-[minmax(0,1fr)] tw:gap-4 tw:overflow-y-auto tw:overscroll-contain">
          {error ? <p role="alert" className="tw:text-destructive">{error}</p> : null}
          {busy && !copy ? <PrintLoading /> : null}
          {busy && copy ? (
            <p role="status" className="tw:m-0 tw:flex tw:items-center tw:gap-2 tw:text-sm tw:font-medium tw:text-muted-foreground">
              <Spinner className="tw:size-4 tw:text-primary" />
              Preparing PDF…
            </p>
          ) : null}
          {copy ? <>
            <PrintPreview file={copy.pdf} title={title} />
            <div className={`tw:grid tw:grid-cols-1 tw:gap-3 tw:rounded-xl tw:border tw:border-border tw:bg-muted/20 tw:p-3 ${currentVipNumber ? "tw:sm:grid-cols-2" : ""}`}>
              <div className="tw:flex tw:min-w-0 tw:items-center tw:gap-2.5">
                <span aria-hidden="true" className="tw:flex tw:size-9 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-lg tw:bg-primary/10 tw:text-primary">
                  <Clock3 className="tw:size-4" />
                </span>
                <div className="tw:flex tw:min-w-0 tw:flex-col tw:gap-0.5">
                  <span className="tw:text-xs tw:font-medium tw:text-muted-foreground">Generated</span>
                  <time dateTime={copy.at.toISOString()} className="tw:text-sm tw:font-semibold tw:text-foreground tw:tabular-nums">{timestamp.format(copy.at)}</time>
                </div>
              </div>
              {currentVipNumber ? (
                <div className="tw:flex tw:min-w-0 tw:items-center tw:gap-2.5">
                  <span aria-hidden="true" className="tw:flex tw:size-9 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-lg tw:bg-primary/10 tw:text-primary">
                    <IdCard className="tw:size-4" />
                  </span>
                  <div className="tw:flex tw:min-w-0 tw:flex-col tw:gap-0.5">
                    <span className="tw:text-xs tw:font-medium tw:text-muted-foreground">VIP Number</span>
                    <span className="tw:truncate tw:font-mono tw:text-sm tw:font-semibold tw:tracking-wide tw:text-foreground">{currentVipNumber}</span>
                  </div>
                </div>
              ) : null}
            </div>
            {storedSigned ? (
              <div className="tw:rounded-lg tw:border tw:border-border tw:bg-muted/30 tw:p-3">
                <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-3">
                  <div className="tw:flex tw:min-w-0 tw:items-start tw:gap-2.5">
                    <span aria-hidden="true" className="tw:flex tw:size-9 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-lg tw:bg-primary/10 tw:text-primary">
                      <FileText className="tw:size-4" />
                    </span>
                    <div className="tw:flex tw:min-w-0 tw:flex-col tw:gap-0.5">
                      <span className="tw:text-xs tw:font-medium tw:text-muted-foreground">Signed PDF · Version {storedSigned.version}</span>
                      <span className="tw:text-sm tw:font-medium tw:wrap-anywhere tw:text-foreground">{storedSigned.fileName}</span>
                    </div>
                  </div>
                  <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-2">
                    {replaceContract ? (
                      <Button type="button" variant="orange" size="sm" disabled={busy} onClick={() => setReplaceOpen(true)}>
                        <RefreshCw aria-hidden="true" className="tw:size-3.5" />
                        Replace PDF
                      </Button>
                    ) : null}
                    <a href={storedSigned.url} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline", size: "sm" })}>
                      <FileText aria-hidden="true" className="tw:size-3.5" />
                      View PDF
                    </a>
                    <a href={storedSigned.url} download={storedSigned.fileName} className={buttonVariants({ variant: "indigo", size: "sm" })}>
                      <Download aria-hidden="true" className="tw:size-3.5" />
                      Download Signed
                    </a>
                  </div>
                </div>
              </div>
            ) : allowSignedSample ? (
              <FilePicker variant="row" label="Signed PDF" fileName={signed?.name} hint="Temporary Copy · 5 MB Max · Not Saved" accept="application/pdf" disabled={busy}
                onSelect={(file) => void attach(file)} onClear={() => { setSigned(null); setError(""); }} />
            ) : null}
          </> : null}
        </div>
        {copy ? (
          <DialogFooter showAllActions className="tw:shrink-0 tw:px-4 tw:pb-5">
            <Button onClick={() => void request("preview")} disabled={busy}>New Copy</Button>
            <Button variant="info" onClick={() => void request("open")} disabled={busy}><ExternalLink aria-hidden="true" />Open PDF</Button>
            <Button variant="orange" onClick={() => void request("download")} disabled={busy}><Download aria-hidden="true" />Download PDF</Button>
            {!storedSigned && allowSignedSample && signed ? <Button variant="indigo" disabled={busy} onClick={() => void request("signed")}><Download aria-hidden="true" />Download Signed</Button> : null}
          </DialogFooter>
        ) : null}
        {!copy && !busy ? <DialogFooter className="tw:shrink-0 tw:pb-5"><Button onClick={() => void request("preview")}>Try again</Button></DialogFooter> : null}
      </DialogContent>
    </Dialog>
    {replaceOpen && replaceContract ? <SignedAgreementDialog contract={replaceContract} mode="replace" onClose={() => setReplaceOpen(false)} /> : null}
    </>
  );
}

/** Print buttons sit in one row of equal width, so every button is as wide as the widest. */
const PRINT_ROW_CLASS = "tw:grid tw:w-full tw:gap-2 tw:sm:w-fit tw:sm:auto-cols-fr tw:sm:grid-flow-col";

export function ContractPrintControls({ contract, payments, summaryControl }: { contract: ContractView; payments: PaymentView[]; referrerId?: string | null; summaryControl?: ReactNode }) {
  const { status } = useDevIdentity();
  const canPrint = useOperation("vip-documents.print") && status === "signed-in";
  const canApprove = useOperation("contracts.approve") && status === "signed-in";
  if (!canPrint && !summaryControl) return null;
  const available = canPrint && Boolean(templateKeyFor("reservation", contract) && contract.schedule.length && contract.priceCentavos > 0 && contract.status !== "cancelled" && !contract.replacedByContractId);
  const citizenship = canPrint ? contract.grantCitizenship : null;
  const grantReason = canPrint ? grantPrintBlockReason(contract, payments) ?? (citizenship?.block ? citizenship.text : null) : null;
  const signedFiles = contract.signedAgreementFiles ?? [];
  const storedSigned = signedFiles.length > 0 ? signedFiles[signedFiles.length - 1] : null;
  const canReplaceSigned = canApprove && !contract.replacedByContractId && contract.status !== "cancelled" && contract.cancellation?.status !== "requested";
  return (
    <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-2">
      <div className={PRINT_ROW_CLASS}>
        <VipPrintControl title="Print Agreement" source={available ? { kind: "reservation", id: contract.id } : undefined} allowSignedSample={Boolean(contract.signedAgreementRecordedDate)} storedSigned={storedSigned} replaceContract={canReplaceSigned ? contract : undefined} currentVipNumber={contract.vipNumber} />
        <VipPrintControl title="Print Grant" variant="indigo" source={canPrint && grantReason === null ? { kind: "grant", id: contract.id } : undefined} allowSignedSample currentVipNumber={contract.vipNumber} />
        {summaryControl}
      </div>
      {grantReason ? (
        <div className="tw:flex tw:min-h-10 tw:w-fit tw:max-w-full tw:items-center tw:gap-2.5 tw:rounded-lg tw:border tw:border-warning/25 tw:bg-warning/8 tw:px-3 tw:py-1.5">
          <span
            aria-hidden="true"
            className="tw:flex tw:size-6 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-md tw:bg-warning/15 tw:text-warning"
          >
            <Info className="tw:size-3.5" />
          </span>
          <p className="tw:m-0 tw:text-sm tw:leading-snug tw:text-(--color-text-secondary)">
            <span className="tw:font-semibold tw:text-foreground">Grant Unavailable: </span>
            {shortGrantReason(grantReason)}
          </p>
        </div>
      ) : citizenship ? <InfoNote tone="warning" title="Check Before Printing the Grant">{citizenship.text}</InfoNote> : null}
    </div>
  );
}

export function FinancePrintControl({ contract, payments }: { contract: ContractView; payments: PaymentView[] }) {
  if (!payments.some((payment) => payment.status === "verified")) return null;
  return <VipPrintControl title="Print Summary" variant="violet" source={{ kind: "finance", id: contract.id }} />;
}

export function ApplicationReprint({ customerId, contractId, title = "Print Application" }: { customerId: string; contractId?: string; title?: string }) {
  return <VipPrintControl title={title} source={{ kind: "application", id: customerId, contractId }} allowSignedSample />;
}
