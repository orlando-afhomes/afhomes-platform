import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ContractView } from "@/data/contracts/contract-repository";
import type { PaymentView } from "@/data/contracts/payment-repository";
import { getGrantedOperations } from "@/modules/identity/permissions";
import { ApiWrapper, identityById, json, renderWithApi, sessionBody } from "@/test/api-harness";
import { ApplicationReprint, ContractPrintControls, FinancePrintControl } from "./print-controls";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const customer = { id: "cust-1", displayName: "Ana Santos", firstName: "Ana", lastName: "Santos", restricted: false, status: "approved" };

// Only the fields the controls read. A completed Gold Spot Cash contract is eligible for the dynamic Grant.
const spotCash = {
  id: "contract-1",
  customerId: "cust-1",
  productCode: "G1",
  status: "finalized",
  classification: "S",
  schemeId: "scheme-spot-cash",
  schemeStatus: "configured",
  vipNumber: "26120700001G1C01S",
  signedAgreementRecordedDate: "2026-12-07",
  requiredInitialCentavos: 31_200_000,
  validityYears: 22,
  benefits: { vipDiscountPercent: 25, earningCycles: 20, lifetimePoints: 500_000, pointsPerCycle: 25_000, weekdayPointsPerCycle: 17_500, weekendPointsPerCycle: 7_500, minSpendPerCycleCentavos: 300_000, supplementaryHolders: 1 },
  schedule: [
    { seq: 1, purpose: "reservation", amountCentavos: 1_000_000, label: "Reservation", dueDate: "2026-12-07" },
    { seq: 2, purpose: "full", amountCentavos: 30_200_000, label: "Balance", dueDate: "2026-12-14" },
  ],
  priceCentavos: 31_200_000,
  genealogy: [],
  sellerMemberId: null,
} as unknown as ContractView;

// The 4-month installment plan the Gold Grant template describes: P390,000 as P10,000 plus four P95,000 payments.
const installment = {
  ...spotCash,
  schemeId: "scheme-installment-4m",
  signedAgreementRecordedDate: "2026-12-07",
  requiredInitialCentavos: 10_500_000,
  priceCentavos: 39_000_000,
  schedule: [
    { seq: 1, purpose: "reservation", amountCentavos: 1_000_000, label: "Reservation", dueDate: "2026-12-07" },
    ...[2, 3, 4, 5].map((seq) => ({ seq, purpose: "installment", amountCentavos: 9_500_000, label: `Installment ${seq - 1}`, dueDate: "2027-01-07" })),
  ],
} as unknown as ContractView;

const printIdentity = { ...identityById("dev-super-admin"), staffId: "staff-1" };
const printOperations = [...getGrantedOperations(printIdentity)];

function renderAsPrintStaff(
  ui: React.ReactNode,
  handler: (url: URL, init?: RequestInit) => Response | Promise<Response> | undefined = () => undefined,
  operations: readonly string[] = printOperations,
) {
  vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
    const url = new URL(input, "http://localhost");
    if (url.pathname === "/api/v1/session") return json({ ...sessionBody("dev-super-admin"), identity: printIdentity, operations: [...operations] });
    if (url.pathname === "/api/v1/customers/cust-1") return json({ customer });
    return handler(url, init) ?? json({ items: [], nextCursor: null });
  });
  return render(<ApiWrapper>{ui}</ApiWrapper>);
}

function renderControls(contract: ContractView, props: Partial<React.ComponentProps<typeof ContractPrintControls>> = {}) {
  return renderAsPrintStaff(<ContractPrintControls contract={contract} payments={[]} {...props} />);
}

const verified = { status: "verified", amountCentavos: 10_500_000, adjustments: [] } as unknown as PaymentView;

function pdf() {
  return new Response("%PDF-test", { headers: {
    "Content-Type": "application/pdf",
    "X-Document-Revision": "template-r2",
    "X-Document-Label": "grant-gold",
  } });
}

function stubBlobUrls() {
  vi.stubGlobal("URL", Object.assign(class extends URL {}, {
    createObjectURL: vi.fn(() => "blob:print-preview"),
    revokeObjectURL: vi.fn(),
  }));
}

describe("ContractPrintControls", () => {
  it("shows all three VIP print actions to an SSD Super Administrator without a delegated grant", async () => {
    renderAsPrintStaff(<>
      <ApplicationReprint customerId="cust-1" />
      <ContractPrintControls contract={installment} payments={[verified]} />
    </>);
    for (const name of ["Print Application", "Print Agreement", "Print Grant"]) {
      expect(await screen.findByRole("button", { name })).toBeTruthy();
    }
  });
  it("hides VIP print actions from built-in administrators without the separate grant", async () => {
    renderWithApi(<ContractPrintControls contract={installment} payments={[verified]} summaryControl={<FinancePrintControl contract={installment} payments={[verified]} />} />, "dev-admin");
    await screen.findByRole("button", { name: "Print Summary" });
    expect(screen.queryByRole("button", { name: "Print Agreement" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Print Grant" })).toBeNull();
  });

  it("explains why the Grant cannot print when its payment schedule is incomplete", async () => {
    renderControls({ ...spotCash, schedule: [spotCash.schedule[0]] });
    expect(await screen.findByText("Grant Unavailable:")).toBeTruthy();
    expect(screen.getByText("Schedule Does Not Match The Contract Price.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Print Grant" })).toBeNull();
  });

  it("withholds the Grant even with verified payment when contract validity is under three years", async () => {
    renderControls({ ...installment, validityYears: 2 }, { payments: [verified] });
    expect(await screen.findByText("Grant Unavailable:")).toBeTruthy();
    expect(screen.getByText("Grant Needs At Least Three Years Of Validity.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Print Grant" })).toBeNull();
  });

  it("does not show Grant eligibility details without print permission", async () => {
    renderWithApi(<ContractPrintControls contract={installment} payments={[]} summaryControl={<FinancePrintControl contract={installment} payments={[verified]} />} />, "dev-admin");
    await screen.findByRole("button", { name: "Print Summary" });
    expect(screen.queryByText(/Grant unavailable/i)).toBeNull();
  });

  it("offers Print Grant for an approved Spot Cash plan once the full price is verified", async () => {
    const paid = { status: "verified", amountCentavos: 31_200_000, adjustments: [] } as unknown as PaymentView;
    renderControls(spotCash, { payments: [paid] });
    const grant = await screen.findByRole("button", { name: /Print Grant/ });
    expect((grant as HTMLButtonElement).disabled).toBe(false);
  });

  it.each([spotCash, installment])("offers both print buttons after the reservation fee is verified, before signing or finalization", async (plan) => {
    const reservation = { status: "verified", amountCentavos: 1_000_000, adjustments: [] } as unknown as PaymentView;
    renderControls({ ...plan, status: "submitted", signedAgreementRecordedDate: undefined }, { payments: [reservation] });
    expect(await screen.findByRole("button", { name: "Print Agreement" })).toBeEnabled();
    expect(await screen.findByRole("button", { name: "Print Grant" })).toBeEnabled();
  });

  it("hides Print Grant until the VIP Number is issued, and keeps the summary control in the same row", async () => {
    renderControls({ ...installment, vipNumber: null } as unknown as ContractView, { summaryControl: <button type="button">Print Summary</button> });
    const summary = await screen.findByRole("button", { name: "Print Summary" });
    expect(screen.queryByRole("button", { name: /Print Grant/ })).toBeNull();
    expect(summary.parentElement?.className).toContain("auto-cols-fr");
  });

  it("hides Print Grant with a VIP Number but no verified initial payment", async () => {
    renderControls(installment);
    await screen.findByRole("button", { name: "Print Agreement" });
    expect(screen.queryByRole("button", { name: "Print Grant" })).toBeNull();
  });

  it("rechecks the server on reopening a Grant, without showing the previously allowed PDF", async () => {
    stubBlobUrls();
    let allowed = true;
    renderAsPrintStaff(<ContractPrintControls contract={installment} payments={[verified]} />, (url, init) => {
      if (url.pathname === "/api/v1/customers/cust-1") return json({ customer });
      if (url.pathname !== "/api/v1/vip-documents/contract-1" || url.searchParams.get("kind") !== "grant" || init?.cache !== "no-store") return;
      return allowed ? pdf() : json({ error: { message: "This Grant is no longer eligible." } }, 409);
    });
    fireEvent.click(await screen.findByRole("button", { name: "Print Grant" }));
    expect(await screen.findByTitle("Print Grant preview")).toBeTruthy();
    expect(screen.getByText("Generated")).toBeVisible();
    expect(screen.queryByText(/template-r2/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    allowed = false;
    fireEvent.click(screen.getByRole("button", { name: "Print Grant" }));
    expect((await screen.findByRole("alert")).textContent).toContain("no longer eligible");
    expect(screen.queryByTitle("Print Grant preview")).toBeNull();
  });

  it("rejects a stale Grant on download even while the preview is open", async () => {
    stubBlobUrls();
    let allowed = true;
    renderAsPrintStaff(<ContractPrintControls contract={installment} payments={[verified]} />, (url) => {
      if (url.pathname === "/api/v1/customers/cust-1") return json({ customer });
      if (url.pathname !== "/api/v1/vip-documents/contract-1" || url.searchParams.get("kind") !== "grant") return;
      return allowed ? pdf() : json({ error: { message: "This Grant is no longer eligible." } }, 409);
    });
    fireEvent.click(await screen.findByRole("button", { name: "Print Grant" }));
    await screen.findByTitle("Print Grant preview");
    allowed = false;
    fireEvent.click(screen.getByRole("button", { name: "Download PDF" }));
    expect((await screen.findByRole("alert")).textContent).toContain("no longer eligible");
    expect(screen.queryByTitle("Print Grant preview")).toBeNull();
  });

  it("replaces and removes a signed PDF from the print dialog", async () => {
    stubBlobUrls();
    renderAsPrintStaff(<ContractPrintControls contract={installment} payments={[verified]} />, (url) => {
      if (url.pathname === "/api/v1/vip-documents/contract-1" && url.searchParams.get("kind") === "reservation") return pdf();
    });
    fireEvent.click(await screen.findByRole("button", { name: "Print Agreement" }));
    await screen.findByTitle("Print Agreement preview");
    const footer = within(screen.getByRole("dialog").querySelector<HTMLElement>('[data-slot="dialog-footer"]')!);
    for (const name of ["New Copy", "Open PDF", "Download PDF"]) expect(footer.getByRole("button", { name })).toBeVisible();
    expect(footer.queryByRole("button", { name: "More actions" })).not.toBeInTheDocument();
    const input = screen.getByLabelText("Signed PDF", { selector: "input" });
    const { PDFDocument } = await import("pdf-lib");
    const document = await PDFDocument.create();
    document.addPage();
    const bytes = await document.save();
    for (const name of ["signed-first.pdf", "signed-revised.pdf"]) {
      const file = new File([name], name, { type: "application/pdf" });
      Object.defineProperty(file, "arrayBuffer", { value: async () => bytes.buffer });
      fireEvent.change(input, { target: { files: [file] } });
      expect(await screen.findByText(name)).toBeVisible();
    }
    expect(screen.queryByText("signed-first.pdf")).not.toBeInTheDocument();
    expect(footer.getByRole("button", { name: "Download Signed" })).toBeVisible();
    expect(footer.queryByRole("button", { name: "More actions" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remove file" }));
    expect(screen.queryByRole("button", { name: "Download Signed" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Choose file" })).toHaveFocus();
  });

  it("uses the stored signed PDF instead of asking for another upload", async () => {
    stubBlobUrls();
    const storedFile = {
      fileId: "file-1", fileName: "signed-ra.pdf", size: 1200, contentType: "application/pdf",
      uploadedAt: "2026-12-07T02:00:00.000Z", uploadedByName: "Admin", version: 2, reason: null,
      url: "/api/v1/contracts/contract-1/signed-agreement/file-1",
    };
    renderAsPrintStaff(<ContractPrintControls contract={{ ...installment, signedAgreementFiles: [storedFile] }} payments={[verified]} />, (url) => {
      if (url.pathname === "/api/v1/customers/cust-1") return json({ customer });
      if (url.pathname === "/api/v1/vip-documents/contract-1" && url.searchParams.get("kind") === "reservation") return pdf();
    });
    fireEvent.click(await screen.findByRole("button", { name: "Print Agreement" }));
    await screen.findByTitle("Print Agreement preview");
    expect(screen.queryByLabelText("Signed PDF", { selector: "input" })).not.toBeInTheDocument();
    expect(screen.getByText("signed-ra.pdf")).toBeVisible();
    expect(screen.getByText(/Signed PDF · Version 2/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Replace PDF" })).toBeEnabled();
    expect(screen.getByRole("link", { name: /View PDF/ }).getAttribute("href")).toBe(storedFile.url);
    const footer = within(screen.getByRole("dialog").querySelector<HTMLElement>('[data-slot="dialog-footer"]')!);
    expect(footer.queryByRole("link", { name: /Download Signed/ })).not.toBeInTheDocument();
    const download = screen.getByRole("link", { name: /Download Signed/ });
    expect(download.getAttribute("href")).toBe(storedFile.url);
    expect(download.getAttribute("download")).toBe("signed-ra.pdf");
  });

  it("hides Replace PDF without approval permission or while cancellation is requested", async () => {
    stubBlobUrls();
    const storedFile = {
      fileId: "file-1", fileName: "signed-ra.pdf", size: 1200, contentType: "application/pdf",
      uploadedAt: "2026-12-07T02:00:00.000Z", uploadedByName: "Admin", version: 2, reason: null,
      url: "/api/v1/contracts/contract-1/signed-agreement/file-1",
    };
    const handler = (url: URL) => {
      if (url.pathname === "/api/v1/customers/cust-1") return json({ customer });
      if (url.pathname === "/api/v1/vip-documents/contract-1" && url.searchParams.get("kind") === "reservation") return pdf();
    };
    renderAsPrintStaff(
      <ContractPrintControls contract={{ ...installment, signedAgreementFiles: [storedFile] }} payments={[verified]} />,
      handler,
      printOperations.filter((operation) => operation !== "contracts.approve"),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Print Agreement" }));
    await screen.findByTitle("Print Agreement preview");
    expect(screen.queryByRole("button", { name: "Replace PDF" })).not.toBeInTheDocument();
    cleanup();

    renderAsPrintStaff(
      <ContractPrintControls contract={{ ...installment, cancellation: { status: "requested" }, signedAgreementFiles: [storedFile] } as unknown as ContractView} payments={[verified]} />,
      handler,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Print Agreement" }));
    await screen.findByTitle("Print Agreement preview");
    expect(screen.queryByRole("button", { name: "Replace PDF" })).not.toBeInTheDocument();
  });

  it("shows the loading state while the PDF is being prepared", async () => {
    stubBlobUrls();
    let release!: (response: Response) => void;
    const pending = new Promise<Response>((resolve) => { release = resolve; });
    renderAsPrintStaff(<ContractPrintControls contract={installment} payments={[verified]} />, (url) => {
      if (url.pathname === "/api/v1/customers/cust-1") return json({ customer });
      if (url.pathname === "/api/v1/vip-documents/contract-1" && url.searchParams.get("kind") === "reservation") return pending;
    });
    fireEvent.click(await screen.findByRole("button", { name: "Print Agreement" }));
    const status = await screen.findByRole("status");
    expect(status).toHaveTextContent("Preparing PDF…");
    expect(screen.getByText(/Preparing The PDF/i)).toBeVisible();
    release(pdf());
    expect(await screen.findByTitle("Print Agreement preview")).toBeTruthy();
  });

  it("loads the finance summary from its own authenticated document kind", async () => {
    stubBlobUrls();
    renderWithApi(<FinancePrintControl contract={installment} payments={[verified]} />, "dev-super-admin", (url, init) => {
      if (url.pathname === "/api/v1/vip-documents/contract-1" && url.searchParams.get("kind") === "finance" && init?.credentials === "same-origin") return pdf();
    });
    fireEvent.click(await screen.findByRole("button", { name: "Print Summary" }));
    expect(await screen.findByTitle("Print Summary preview")).toBeTruthy();
  });
});
