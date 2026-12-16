import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { ContractView } from "@/data/contracts/contract-repository";
import type { PaymentView } from "@/data/contracts/payment-repository";
import { getGrantedModuleIds, getGrantedOperations } from "@/modules/identity/permissions";
import type { DevIdentity } from "@/modules/identity/types";
import { ApiWrapper, json } from "@/test/api-harness";
import { SalesContractDetailPage } from "./contract-detail";

vi.mock("next/navigation", () => ({ usePathname: () => "/admin/sales/contracts/contract-1" }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const date = "2026-12-07";
const contract: ContractView = {
  id: "contract-1",
  customerId: "customer-1",
  customerName: "Test Customer",
  sellerName: null,
  sale: null,
  productCode: "G1",
  productConfigVersion: 1,
  status: "finalized",
  classification: "S",
  schemeId: "spot-cash",
  schemeLabel: "Spot Cash",
  schemeStatus: "configured",
  paymentCode: "C01",
  vipNumber: "26120700001G1C01S",
  vipNumberIssuedDate: date,
  signedAgreementRecordedDate: date,
  raNumber: null,
  requiredInitialCentavos: 31_200_000,
  validityYears: 22,
  benefits: { vipDiscountPercent: 25, earningCycles: 20, lifetimePoints: 500_000, pointsPerCycle: 25_000, weekdayPointsPerCycle: 17_500, weekendPointsPerCycle: 7_500, minSpendPerCycleCentavos: 300_000, supplementaryHolders: 1 },
  schedule: [
    { seq: 1, purpose: "reservation", amountCentavos: 1_000_000, label: "Reservation", dueDate: date },
    { seq: 2, purpose: "full", amountCentavos: 30_200_000, label: "Balance", dueDate: date },
  ],
  priceCentavos: 31_200_000,
  priceStatus: "contract_stated",
  customerAccepted: true,
  preparedBy: "clerk-1",
  createdAt: date,
  submittedAt: date,
  reviewedBy: "admin-1",
  finalizedAt: date,
  returnReason: null,
  cancelReason: null,
  sellerMemberId: null,
  genealogy: [],
  history: [],
  holds: [],
  missingCommissionRates: [],
};

const receipt: PaymentView = {
  id: "payment-1",
  contractId: contract.id,
  customerId: contract.customerId,
  customerName: contract.customerName,
  contractLabel: contract.schemeLabel,
  saleId: null,
  purpose: "reservation",
  amountCentavos: 1_000_000,
  method: "Cash",
  paidDate: date,
  referenceNo: "PAY-20261207-0001",
  evidenceFileName: null,
  submittedBy: "clerk-1",
  submitterName: "Test Clerk",
  submittedAt: date,
  status: "verified",
  verifiedBy: "finance-1",
  verifiedAt: date,
  verifiedDate: date,
  decisionReason: null,
  adjustments: [],
  history: [],
};

it.each([
  { grant: "op:vip-documents.print", shown: ["Print Agreement", "Print Grant"], hidden: ["Print Summary"] },
  { grant: "op:finance.verify", shown: ["Print Summary"], hidden: ["Print Agreement", "Print Grant"] },
])("shows only the contract print controls allowed by $grant", async ({ grant, shown, hidden }) => {
  const identity: DevIdentity = {
    id: "staff-user",
    displayName: "Test Staff",
    staffId: "staff-1",
    roles: [],
    memberId: null,
    branchId: null,
    status: "active",
    customRoles: [{ id: "a".repeat(32), status: "active", grants: ["crud:sales:view", "op:sales.viewAll", grant] }],
  };
  vi.stubGlobal("fetch", async (input: string) => {
    const { pathname } = new URL(input, "http://localhost");
    if (pathname === "/api/v1/session") return json({ identity, modules: [...getGrantedModuleIds(identity)], operations: [...getGrantedOperations(identity)] });
    if (pathname === `/api/v1/contracts/${contract.id}`) return json({ contract });
    if (pathname === "/api/v1/payments") return json({ items: [receipt, { ...receipt, id: "payment-2", purpose: "full", amountCentavos: 30_200_000, referenceNo: "PAY-20261207-0002" }], nextCursor: null });
    return json({ items: [], nextCursor: null });
  });
  render(<ApiWrapper><SalesContractDetailPage contractId={contract.id} /></ApiWrapper>);
  await screen.findByRole("group", { name: "Contract summary" });
  for (const name of shown) expect(await screen.findByRole("button", { name })).toBeInTheDocument();
  for (const name of hidden) expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
});
