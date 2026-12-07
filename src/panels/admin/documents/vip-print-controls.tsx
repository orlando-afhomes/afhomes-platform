"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Download, ExternalLink, Printer, X } from "lucide-react";
import { useCustomer, useMembers } from "@/data/queries";
import { useDevIdentity } from "@/shared/providers/identity-provider";
import { Button, buttonVariants } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { manilaToday } from "@/shared/lib/dates";
import { useConfirmRun } from "@/shared/components/modern/use-confirm-run";
import { canPrintGrant, printCustomerData, templateKeyFor, type PrintDocumentInput, type SaleContacts } from "@/modules/contracts/print-data";
import type { OrgMember } from "@/modules/organization/types";
import type { GenealogyEntry } from "@/modules/contracts/types";
import type { ContractView } from "@/data/contracts/contract-repository";
import type { PaymentView } from "@/data/contracts/payment-repository";

type PreparedCopy = {
  id: string;
  at: string;
  input: PrintDocumentInput;
  revision: string;
  label: string;
  pdf: Blob;
  signed?: Blob;
};

// The provider owns a different store per browser session. Generated or signed PDFs reset with it.
/** In-memory print archive for this browser session; nothing is persisted. */
const archive = new Map<string, PreparedCopy[]>();
const timestamp = new Intl.DateTimeFormat("en-PH", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Manila" });

export function archiveFor() {
  return archive;
}

export function applicationPrintKey(customerId: string) {
  return `application:${customerId}`;
}

// A copy printed before the applicant, card, plan, price or team changed no longer matches the saved record.
const applicationFingerprint = (input: PrintDocumentInput | undefined) =>
  input?.kind === "application" ? JSON.stringify([input.customer, input.tierCode, input.priceCentavos, input.schemeLabel, input.contacts]) : null;

export function linkPreparedApplication(draftKey: string, customerId: string, current?: PrintDocumentInput) {
  const archive = archiveFor();
  const key = applicationPrintKey(customerId);
  const copies = archive.get(draftKey);
  if (!copies || key === draftKey) return;
  const fingerprint = applicationFingerprint(current && "customer" in current ? { ...current, customer: printCustomerData(current.customer) } : current);
  const matching = copies.filter((copy) => fingerprint !== null && applicationFingerprint(copy.input) === fingerprint);
  if (matching.length) archive.set(key, [...(archive.get(key) ?? []), ...matching]);
  archive.delete(draftKey);
}

export function salePrintContacts(
  members: readonly OrgMember[],
  sellerId?: string | null,
  referrerId?: string | null,
  recordedTeam?: readonly GenealogyEntry[],
): SaleContacts {
  const team: { displayName: string; designation: string }[] = recordedTeam ? [...recordedTeam] : [];
  if (!recordedTeam) {
    const visited = new Set<string>();
    let current = members.find((member) => member.id === sellerId);
    while (current && !visited.has(current.id)) {
      team.push(current);
      visited.add(current.id);
      const parent = current.parentId;
      current = members.find((member) => member.id === parent);
    }
  }
  const referrer = members.find((member) => member.id === referrerId);
  return {
    director: team.find((entry) => entry.designation === "SVD")?.displayName,
    seniorManager: team.find((entry) => entry.designation === "SSM")?.displayName,
    manager: team.find((entry) => entry.designation === "SM")?.displayName,
    referrer: referrer?.displayName,
    referrerPhone: referrer?.sellerProfile?.mobileNumber,
    referrerEmail: referrer?.sellerProfile?.email,
  };
}

function downloadPdf(pdf: Blob, filename: string) {
  const location = URL.createObjectURL(pdf);
  const link = document.createElement("a");
  link.href = location;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(location), 60_000);
}

function PrintPreview({ file, children }: { file: Blob; children: (url: string) => ReactNode }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const location = URL.createObjectURL(file);
    // The generated PDF exists only for the lifetime of this preview.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setUrl(location);
    return () => URL.revokeObjectURL(location);
  }, [file]);
  return url ? children(url) : null;
}

type PrintProps = {
  variant?: "info" | "indigo" | "violet";
  title: string;
  input?: PrintDocumentInput;
  archiveKey?: string;
  allowSignedSample?: boolean;
  currentVipNumber?: string;
};

export function VipPrintControl(props: PrintProps) {
  const { identity } = useDevIdentity();
  return <VipPrintSession key={identity.id} {...props} />;
}

function VipPrintSession({ title, variant = "info", input, archiveKey, allowSignedSample, currentVipNumber }: PrintProps) {
  const attachId = useId();
  const [open, setOpen] = useState(false);
  const [copy, setCopy] = useState<PreparedCopy | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const running = useRef(false);
  const [, refresh] = useState(0);
  const { confirmRun, dialog: removeDialog } = useConfirmRun();
  const copies = archiveKey ? archiveFor().get(archiveKey) ?? [] : [];
  const generate = async () => {
    if (!input || running.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    try {
      const projected = "customer" in input ? { ...input, customer: printCustomerData(input.customer) } : input;
      const snapshot = structuredClone("payments" in projected ? {
        ...projected,
        payments: projected.payments.map((payment) => ({
          ...payment, evidenceFileDataUrl: undefined, evidenceFileName: null, history: [],
        })),
      } : projected);
      const { renderVipDocument } = await import("./vip-print-pdf");
      const document = await renderVipDocument(snapshot);
      const next: PreparedCopy = {
        id: crypto.randomUUID(),
        at: new Date().toISOString(),
        input: snapshot,
        revision: document.revision,
        label: document.label,
        pdf: new Blob([Uint8Array.from(document.bytes)], { type: "application/pdf" }),
      };
      if (archiveKey) {
        const archive = archiveFor();
        archive.set(archiveKey, [...(archive.get(archiveKey) ?? []), next]);
      }
      setCopy(next);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The PDF could not be prepared. Try again.");
    } finally {
      running.current = false;
      setBusy(false);
    }
  };
  const removeCopy = (target: PreparedCopy, number: number) => confirmRun({
    title: `Remove Copy ${number}?`,
    description: "This removes the prepared copy from this list. You can prepare a new copy any time.",
    confirmText: "Remove",
    danger: true,
    successTitle: "Copy removed",
    errorTitle: "Copy could not be removed",
    action: () => {
      if (!archiveKey) return;
      const archive = archiveFor();
      const remaining = (archive.get(archiveKey) ?? []).filter((item) => item.id !== target.id);
      archive.set(archiveKey, remaining);
      if (copy?.id === target.id) setCopy(remaining.at(-1) ?? null);
      refresh((count) => count + 1);
    },
  });
  const attach = async (file: File | undefined) => {
    if (!file || !copy || !allowSignedSample || copy.signed || running.current) return;
    if ((file.type !== "application/pdf" && !(file.type === "" && /\.pdf$/i.test(file.name))) || file.size > 5 * 1024 * 1024) {
      setError("Choose a PDF no larger than 5 MB.");
      return;
    }
    running.current = true;
    setBusy(true);
    setError("");
    try {
      const { PDFDocument } = await import("pdf-lib");
      const pdf = await PDFDocument.load(await file.arrayBuffer());
      if (pdf.getPageCount() === 0) throw new Error("Empty PDF");
      const next = { ...copy, signed: file };
      if (archiveKey) {
        const archive = archiveFor();
        archive.set(archiveKey, (archive.get(archiveKey) ?? []).map((item) => item.id === next.id ? next : item));
      }
      setCopy(next);
    } catch {
      setError("This PDF could not be opened. Choose a readable PDF.");
    } finally {
      running.current = false;
      setBusy(false);
    }
  };
  if (!input && copies.length === 0) return null;
  return (
    <>
    <Dialog open={open} onOpenChange={(next) => {
      if (next || !running.current) setOpen(next);
    }}>
      <Button variant={variant} onClick={() => {
        setOpen(true);
        setError("");
        setCopy(copies.at(-1) ?? null);
        if (copies.length === 0) void generate();
      }}><Printer aria-hidden="true" />{title}</Button>
      <DialogContent showCloseButton={!busy} className="tw:sm:max-w-4xl tw:max-h-[94dvh] tw:overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>Review the PDF. Use the print button in the PDF viewer to print it.</DialogDescription>
        </DialogHeader>
        {copies.length > 1 ? (
          <div className="tw:flex tw:flex-wrap tw:gap-2" aria-label="Prepared copies">
            {copies.map((item, index) => (
              <div key={item.id} className="tw:flex tw:items-center tw:gap-0.5">
                <Button variant={copy?.id === item.id ? "secondary" : "outline"} size="sm" disabled={busy} onClick={() => {
                  setError("");
                  setCopy(item);
                }}>Copy {index + 1} · {timestamp.format(new Date(item.at))}</Button>
                <Button variant="ghost" size="icon-sm" disabled={busy} aria-label={`Remove copy ${index + 1}`} title={`Remove copy ${index + 1}`} onClick={() => removeCopy(item, index + 1)}>
                  <X aria-hidden="true" />
                </Button>
              </div>
            ))}
          </div>
        ) : null}
        {error ? <p role="alert" className="tw:text-destructive">{error}</p> : null}
        {busy ? <p role="status">Preparing PDF…</p> : null}
        {copy ? <PrintPreview key={copy.id} file={copy.pdf}>{(url) => (
          <>
            <iframe src={url} title={title + " preview"} className="tw:h-[55dvh] tw:w-full tw:rounded-md tw:border" />
            <p className="tw:text-xs tw:text-muted-foreground">{copy.revision} · {timestamp.format(new Date(copy.at))}</p>
            {currentVipNumber ? <p className="tw:text-xs tw:text-muted-foreground">Linked purchase VIP Number: {currentVipNumber}</p> : null}
            {allowSignedSample && archiveKey ? (
              copy.signed ? (
                <Button variant="cyan" onClick={() => downloadPdf(copy.signed!, "afhomes-signed.pdf")}>Download Signed</Button>
              ) : (
                <div className="tw:grid tw:gap-1">
                  <label htmlFor={attachId}>Attach the signed PDF to this copy</label>
                  <Input id={attachId} type="file" accept="application/pdf" disabled={busy} onChange={(event) => {
                    const file = event.currentTarget.files?.[0];
                    event.currentTarget.value = "";
                    void attach(file);
                  }} />
                </div>
              )
            ) : null}
            {/* Each action has its own color: New Copy green, Open PDF blue, Download orange. */}
            <DialogFooter>
              {input && archiveKey ? <Button variant="default" onClick={generate} disabled={busy}>New Copy</Button> : null}
              <a data-action-variant="info" className={buttonVariants({ variant: "info" })} href={url} target="_blank" rel="noreferrer"><ExternalLink aria-hidden="true" />Open PDF to print</a>
              <a data-action-variant="orange" className={buttonVariants({ variant: "orange" })} href={url} download={`afhomes-${copy.label}.pdf`}><Download aria-hidden="true" />Download PDF</a>
            </DialogFooter>
          </>
        )}</PrintPreview> : null}
        {!copy && !busy && input ? <DialogFooter><Button onClick={generate}>Try again</Button></DialogFooter> : null}
      </DialogContent>
    </Dialog>
    {removeDialog}
    </>
  );
}

/** Print buttons sit in one row of equal width, so every button is as wide as the widest. */
const PRINT_ROW_CLASS = "tw:grid tw:w-full tw:gap-2 tw:sm:w-fit tw:sm:auto-cols-fr tw:sm:grid-flow-col";

/**
 * The contract's print actions: Print Agreement, Print Grant and an optional `summaryControl`, in one row of equal width.
 * Each button shows only when its document can be printed (the control hides itself without input). Print Grant needs a
 * finalized contract with its VIP Number on a plan that has a supplied Grant template (Standard, 4-month plan at the
 * template price); other plans have no Grant to print, so no button and no warning appear.
 */
export function ContractPrintControls({ contract, payments, referrerId, summaryControl }: { contract: ContractView; payments: PaymentView[]; referrerId?: string | null; summaryControl?: ReactNode }) {
  const customerQuery = useCustomer(contract.customerId);
  const members = useMembers();
  const customer = customerQuery.data && !customerQuery.data.restricted ? customerQuery.data : undefined;
  const available = Boolean(templateKeyFor("reservation", contract) && contract.schedule.length && contract.priceCentavos > 0 && contract.status !== "cancelled");
  const grant = canPrintGrant(contract);
  if (!customer) return summaryControl ? <div className={PRINT_ROW_CLASS}>{summaryControl}</div> : null;
  const contacts = salePrintContacts(members.data ?? [], contract.sellerMemberId, referrerId, contract.genealogy);
  const data = { customer, contract, payments, contacts, date: manilaToday() };
  return (
    <div className="tw:space-y-3">
      <div className={PRINT_ROW_CLASS}>
        <VipPrintControl title="Print Agreement" archiveKey={`reservation:${contract.id}`} input={available ? { kind: "reservation", ...data } : undefined} allowSignedSample={Boolean(contract.signedAgreementRecordedDate)} currentVipNumber={contract.vipNumber} />
        <VipPrintControl title="Print Grant" variant="indigo" archiveKey={`grant:${contract.id}`} input={grant ? { kind: "grant", ...data } : undefined} allowSignedSample={grant} />
        {summaryControl}
      </div>
    </div>
  );
}

export function FinancePrintControl({ contract, payments }: { contract: ContractView; payments: PaymentView[] }) {
  if (!payments.some((payment) => payment.status === "verified")) return null;
  return <VipPrintControl title="Print Summary" variant="violet" input={{ kind: "finance", contract, payments, customerName: contract.customerName, date: manilaToday() }} />;
}

export function ApplicationReprint({ customerId, input, title = "Print Application" }: { customerId: string; input?: PrintDocumentInput; title?: string }) {
  return <VipPrintControl title={title} archiveKey={applicationPrintKey(customerId)} input={input} allowSignedSample />;
}
