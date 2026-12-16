"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Download, ExternalLink, Printer } from "lucide-react";
import { useOperation } from "@/data/business-queries";
import { SESSION_EXPIRED_EVENT } from "@/data/http/client";
import { useDevIdentity } from "@/shared/providers/identity-provider";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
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

type PreparedPdf = { at: Date; revision: string; label: string; pdf: Blob };

const timestamp = new Intl.DateTimeFormat("en-PH", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Manila" });
const pdfError = "The PDF could not be prepared. Try again.";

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
  const revision = decodeURIComponent(response.headers.get("X-Document-Revision") ?? "");
  const label = response.headers.get("X-Document-Label") || "document";
  return { at: new Date(), revision, label, pdf: await response.blob() };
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

type PrintProps = {
  variant?: "info" | "indigo" | "violet";
  title: string;
  source?: PrintSource;
  allowSignedSample?: boolean;
  currentVipNumber?: string;
};

export function VipPrintControl({ source, ...props }: PrintProps) {
  const { identity, status } = useDevIdentity();
  const canPrint = useOperation("vip-documents.print");
  if (!source || status !== "signed-in" || (source.kind !== "finance" && !canPrint)) return null;
  const path = documentPath(source);
  return <VipPrintSession key={`${identity.id}:${path}`} source={source} path={path} {...props} />;
}

function VipPrintSession({ title, variant = "info", source, path, allowSignedSample, currentVipNumber }: Omit<PrintProps, "source"> & { source: PrintSource; path: string }) {
  const attachId = useId();
  const [open, setOpen] = useState(false);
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
      setError("Allow pop-ups to open the PDF in a new tab, or download it instead.");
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
      setError("Choose a PDF no larger than 5 MB.");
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
      if (!controller.signal.aborted) setError("This PDF could not be opened. Choose a readable PDF.");
    } finally {
      running.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  };

  return (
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
      <DialogContent showCloseButton={!busy} className="tw:sm:max-w-4xl tw:max-h-[94dvh] tw:overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>Review the PDF. Use the print button in the PDF viewer to print it.</DialogDescription>
        </DialogHeader>
        {error ? <p role="alert" className="tw:text-destructive">{error}</p> : null}
        {busy ? <p role="status">Preparing PDF…</p> : null}
        {copy ? <>
          <PrintPreview file={copy.pdf} title={title} />
          <p className="tw:text-xs tw:text-muted-foreground">{copy.revision} · {timestamp.format(copy.at)}</p>
          {currentVipNumber ? <p className="tw:text-xs tw:text-muted-foreground">Linked purchase VIP Number: {currentVipNumber}</p> : null}
          {allowSignedSample ? (
            signed ? (
              <Button variant="cyan" disabled={busy} onClick={() => void request("signed")}>Download Signed</Button>
            ) : (
              <div className="tw:grid tw:gap-1">
                <label htmlFor={attachId}>Attach a signed PDF for this page</label>
                <Input id={attachId} type="file" accept="application/pdf" disabled={busy} onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  event.currentTarget.value = "";
                  void attach(file);
                }} />
              </div>
            )
          ) : null}
          <DialogFooter>
            <Button onClick={() => void request("preview")} disabled={busy}>New Copy</Button>
            <Button variant="info" onClick={() => void request("open")} disabled={busy}><ExternalLink aria-hidden="true" />Open PDF</Button>
            <Button variant="orange" onClick={() => void request("download")} disabled={busy}><Download aria-hidden="true" />Download PDF</Button>
          </DialogFooter>
        </> : null}
        {!copy && !busy ? <DialogFooter><Button onClick={() => void request("preview")}>Try again</Button></DialogFooter> : null}
      </DialogContent>
    </Dialog>
  );
}

/** Print buttons sit in one row of equal width, so every button is as wide as the widest. */
const PRINT_ROW_CLASS = "tw:grid tw:w-full tw:gap-2 tw:sm:w-fit tw:sm:auto-cols-fr tw:sm:grid-flow-col";

export function ContractPrintControls({ contract, payments, summaryControl }: { contract: ContractView; payments: PaymentView[]; referrerId?: string | null; summaryControl?: ReactNode }) {
  const { status } = useDevIdentity();
  const canPrint = useOperation("vip-documents.print") && status === "signed-in";
  if (!canPrint && !summaryControl) return null;
  const available = canPrint && Boolean(templateKeyFor("reservation", contract) && contract.schedule.length && contract.priceCentavos > 0 && contract.status !== "cancelled" && !contract.replacedByContractId);
  const grantReason = canPrint ? grantPrintBlockReason(contract, payments) : null;
  return (
    <>
      <div className={PRINT_ROW_CLASS}>
        <VipPrintControl title="Print Agreement" source={available ? { kind: "reservation", id: contract.id } : undefined} allowSignedSample={Boolean(contract.signedAgreementRecordedDate)} currentVipNumber={contract.vipNumber} />
        <VipPrintControl title="Print Grant" variant="indigo" source={canPrint && grantReason === null ? { kind: "grant", id: contract.id } : undefined} allowSignedSample />
        {summaryControl}
      </div>
      {grantReason ? <p className="tw:text-sm tw:text-muted-foreground">Grant cannot be printed: {grantReason}</p> : null}
    </>
  );
}

export function FinancePrintControl({ contract, payments }: { contract: ContractView; payments: PaymentView[] }) {
  if (!payments.some((payment) => payment.status === "verified")) return null;
  return <VipPrintControl title="Print Summary" variant="violet" source={{ kind: "finance", id: contract.id }} />;
}

export function ApplicationReprint({ customerId, contractId, title = "Print Application" }: { customerId: string; contractId?: string; title?: string }) {
  return <VipPrintControl title={title} source={{ kind: "application", id: customerId, contractId }} allowSignedSample />;
}
