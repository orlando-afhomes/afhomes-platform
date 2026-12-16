import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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

function renderAsPrintStaff(ui: React.ReactNode, handler: (url: URL, init?: RequestInit) => Response | undefined = () => undefined) {
  vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
    const url = new URL(input, "http://localhost");
    if (url.pathname === "/api/v1/session") return json({ ...sessionBody("dev-super-admin"), identity: printIdentity, operations: [...getGrantedOperations(printIdentity)] });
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
    expect(await screen.findByText(/Grant cannot be printed:.*schedule does not match the contract price/i)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Print Grant" })).toBeNull();
  });

  it("withholds the Grant even with verified payment when contract validity is under three years", async () => {
    renderControls({ ...installment, validityYears: 2 }, { payments: [verified] });
    expect(await screen.findByText(/Grant cannot be printed:.*at least three years/i)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Print Grant" })).toBeNull();
  });

  it("does not show Grant eligibility details without print permission", async () => {
    renderWithApi(<ContractPrintControls contract={installment} payments={[]} summaryControl={<FinancePrintControl contract={installment} payments={[verified]} />} />, "dev-admin");
    await screen.findByRole("button", { name: "Print Summary" });
    expect(screen.queryByText(/Grant cannot be printed/i)).toBeNull();
  });

  it("offers Print Grant for an approved Spot Cash plan once the full price is verified", async () => {
    const paid = { status: "verified", amountCentavos: 31_200_000, adjustments: [] } as unknown as PaymentView;
    renderControls(spotCash, { payments: [paid] });
    const grant = await screen.findByRole("button", { name: /Print Grant/ });
    expect((grant as HTMLButtonElement).disabled).toBe(false);
  });

  it("hides Print Grant for Spot Cash when only the reservation fee is verified", async () => {
    const partial = { status: "verified", amountCentavos: 1_000_000, adjustments: [] } as unknown as PaymentView;
    renderControls(spotCash, { payments: [partial] });
    expect(await screen.findByRole("button", { name: /Print Agreement/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Print Grant/ })).toBeNull();
  });

  it("offers Print Grant when the signed agreement and required initial payment are recorded", async () => {
    renderControls(installment, { payments: [verified] });
    const grant = await screen.findByRole("button", { name: /Print Grant/ });
    expect((grant as HTMLButtonElement).disabled).toBe(false);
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
    expect(screen.getByText(/template-r2/)).toBeTruthy();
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

  it("loads the finance summary from its own authenticated document kind", async () => {
    stubBlobUrls();
    renderWithApi(<FinancePrintControl contract={installment} payments={[verified]} />, "dev-super-admin", (url, init) => {
      if (url.pathname === "/api/v1/vip-documents/contract-1" && url.searchParams.get("kind") === "finance" && init?.credentials === "same-origin") return pdf();
    });
    fireEvent.click(await screen.findByRole("button", { name: "Print Summary" }));
    expect(await screen.findByTitle("Print Summary preview")).toBeTruthy();
  });
});
