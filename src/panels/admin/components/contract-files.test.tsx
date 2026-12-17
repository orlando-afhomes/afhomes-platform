import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ContractView } from "@/data/contracts/contract-repository";
import type { PaymentView } from "@/data/contracts/payment-repository";
import type { ContractRecord } from "./contract-sections";
import { ContractFilesSection, CustomerFilesSection } from "./contract-files";

const mocks = vi.hoisted(() => ({ customer: { data: undefined as unknown, isLoading: false, isError: false } }));
vi.mock("@/data/queries", () => ({ useCustomer: () => mocks.customer }));

afterEach(() => {
  cleanup();
  mocks.customer = { data: undefined, isLoading: false, isError: false };
});

function record(overrides: { contract?: Partial<ContractView>; payments?: Partial<PaymentView>[] } = {}): ContractRecord {
  const contract = {
    id: "contract-1",
    customerId: "customer-1",
    customerName: "Ana Santos",
    signedAgreementFiles: [],
    ...overrides.contract,
  } as unknown as ContractView;
  const payments = (overrides.payments ?? []).map((payment) => ({
    id: "payment-1",
    purpose: "reservation",
    status: "verified",
    paidDate: "2026-12-15",
    evidenceFileName: null,
    evidenceFileDataUrl: null,
    adjustments: [],
    ...payment,
  })) as unknown as PaymentView[];
  return { contract, payments } as unknown as ContractRecord;
}

describe("ContractFilesSection", () => {
  it("lists signed agreements, payment proofs and customer IDs with dates", () => {
    mocks.customer = {
      data: {
        id: "customer-1",
        displayName: "Ana Santos",
        restricted: false,
        governmentIdImage: {
          fileName: "primary-id.jpg",
          dataUrl: "/api/v1/customers/customer-1/id-image/id-1",
          uploadedAt: "2026-12-14T04:00:00.000Z",
        },
      },
      isLoading: false,
      isError: false,
    };
    render(
      <ContractFilesSection
        record={record({
          contract: {
            signedAgreementFiles: [
              {
                fileId: "file-1", fileName: "signed-ra-v1.pdf", size: 100, contentType: "application/pdf",
                uploadedAt: "2026-12-16T02:00:00.000Z", uploadedByName: "Admin User", version: 1, reason: null,
                url: "/api/v1/contracts/contract-1/signed-agreement/file-1",
              },
              {
                fileId: "file-2", fileName: "signed-ra-v2.pdf", size: 100, contentType: "application/pdf",
                uploadedAt: "2026-12-17T02:00:00.000Z", uploadedByName: "Admin User", version: 2, reason: "Corrected name",
                url: "/api/v1/contracts/contract-1/signed-agreement/file-2",
              },
            ],
          },
          payments: [{
            id: "payment-1",
            evidenceFileName: "receipt.png",
            evidenceFileDataUrl: "/api/v1/payments/payment-1/evidence/ev-1",
            evidenceUploadedAt: "2026-12-15T03:00:00.000Z",
          }],
        })}
      />,
    );
    expect(screen.getByRole("heading", { name: "Files" })).toBeVisible();
    expect(screen.getByText("4 Files")).toBeVisible();
    for (const name of ["signed-ra-v2.pdf", "signed-ra-v1.pdf", "receipt.png", "primary-id.jpg"]) {
      expect(screen.getByText(name)).toBeVisible();
    }
    expect(screen.getAllByText("Signed Agreement")).toHaveLength(2);
    expect(screen.getByText("Payment")).toBeVisible();
    expect(screen.getByText("ID")).toBeVisible();
    expect(screen.getByText(/Dec 17, 2026/)).toBeVisible();
    expect(screen.getByText(/Dec 16, 2026/)).toBeVisible();
    expect(screen.getByText(/Dec 15, 2026/)).toBeVisible();
    expect(screen.getByText(/Dec 14, 2026/)).toBeVisible();
    expect(screen.getByText(/Version 2/)).toBeVisible();
    expect(screen.getByText(/Reason: Corrected name/)).toBeVisible();
    const rows = screen.getAllByRole("listitem");
    expect(rows[0]).toHaveTextContent("signed-ra-v2.pdf");
    expect(rows[3]).toHaveTextContent("primary-id.jpg");
    expect(screen.getAllByRole("link", { name: "View" })[0].getAttribute("href")).toBe("/api/v1/contracts/contract-1/signed-agreement/file-2");
    const download = screen.getAllByRole("link", { name: "Download" })[0];
    expect(download.getAttribute("href")).toBe("/api/v1/contracts/contract-1/signed-agreement/file-2");
    expect(download.getAttribute("download")).toBe("signed-ra-v2.pdf");
  });

  it("shows an empty state when no files are stored and hides restricted customer files", () => {
    mocks.customer = { data: { id: "customer-1", restricted: true }, isLoading: false, isError: false };
    render(<ContractFilesSection record={record()} />);
    expect(screen.getByText("No Files Yet.")).toBeVisible();
    expect(screen.queryByText(/^\d+ Files?$/)).not.toBeInTheDocument();
  });

  it("lists every file for a customer across purchases", () => {
    render(
      <CustomerFilesSection
        customer={{
          id: "customer-1",
          displayName: "Ana Santos",
          status: "submitted",
          branchId: null,
          ownerMemberId: null,
          profilePhoto: { fileName: "ana.jpg", dataUrl: "/api/v1/customers/customer-1/photo", uploadedAt: "2026-12-13T04:00:00.000Z" },
        }}
        contracts={[{
          id: "contract-1",
          customerId: "customer-1",
          signedAgreementFiles: [{
            fileId: "file-1", fileName: "signed-ra.pdf", size: 100, contentType: "application/pdf",
            uploadedAt: "2026-12-16T02:00:00.000Z", uploadedByName: "Admin User", version: 1, reason: null,
            url: "/api/v1/contracts/contract-1/signed-agreement/file-1",
          }],
        } as unknown as ContractView]}
        payments={[{
          id: "payment-1",
          customerId: "customer-1",
          contractId: "contract-1",
          purpose: "reservation",
          paidDate: "2026-12-15",
          evidenceFileName: "receipt.png",
          evidenceFileDataUrl: "/api/v1/payments/payment-1/evidence/ev-1",
          evidenceUploadedAt: "2026-12-15T03:00:00.000Z",
          adjustments: [],
        } as unknown as PaymentView]}
      />,
    );
    expect(screen.getByRole("heading", { name: "Files" })).toBeVisible();
    expect(screen.getByText("All files related to this customer.")).toBeVisible();
    expect(screen.getByText("3 Files")).toBeVisible();
    for (const name of ["signed-ra.pdf", "receipt.png", "ana.jpg"]) expect(screen.getByText(name)).toBeVisible();
  });
});
