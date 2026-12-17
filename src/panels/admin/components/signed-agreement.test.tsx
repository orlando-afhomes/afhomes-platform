import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ContractView } from "@/data/contracts/contract-repository";
import { SignedAgreementDialog, SignedAgreementPanel } from "./signed-agreement";

const mocks = vi.hoisted(() => ({
  record: vi.fn(),
  attach: vi.fn(),
  replace: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("@/data/business-queries", () => ({
  useRecordSignedAgreement: () => ({ mutateAsync: mocks.record, isPending: false }),
  useAttachSignedAgreement: () => ({ mutateAsync: mocks.attach, isPending: false }),
  useReplaceSignedAgreement: () => ({ mutateAsync: mocks.replace, isPending: false }),
}));
vi.mock("sonner", () => ({ toast: { success: mocks.toast, error: vi.fn() } }));

const storedFile = {
  fileId: "f2", fileName: "signed-v2.pdf", size: 1200, contentType: "application/pdf",
  uploadedAt: "2026-12-07T02:00:00.000Z", uploadedByName: "Admin User", version: 2, reason: null,
  url: "/api/v1/contracts/contract-1/signed-agreement/f2",
};
const previousFile = {
  ...storedFile, fileId: "f1", fileName: "signed-v1.pdf", version: 1, reason: "Corrected page 2",
  url: "/api/v1/contracts/contract-1/signed-agreement/f1",
};

function contract(overrides: Partial<ContractView> = {}): ContractView {
  return {
    id: "contract-1", customerName: "Ana Santos", signedAgreementRecordedDate: undefined,
    signedAgreementFiles: [], status: "submitted", ...overrides,
  } as unknown as ContractView;
}

beforeEach(() => {
  mocks.record.mockResolvedValue(undefined);
  mocks.attach.mockResolvedValue(undefined);
  mocks.replace.mockResolvedValue(undefined);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("SignedAgreementDialog", () => {
  it("records the required signed PDF with short copy and validates the chosen file", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<SignedAgreementDialog contract={contract()} mode="record" onClose={onClose} />);
    expect(screen.getByText("Upload the signed PDF. It will be stored privately.")).toBeVisible();
    expect(screen.getByText("PDF only · Up to 10 MB · Stored privately")).toBeVisible();
    expect(screen.getByText("No File Selected")).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Record Agreement" }));
    expect(await screen.findByText("Choose the signed agreement PDF.")).toBeVisible();
    expect(mocks.record).not.toHaveBeenCalled();

    const file = new File(["%PDF-1.4"], "signed.pdf", { type: "application/pdf" });
    const input = screen.getByLabelText("Signed Agreement PDF (Required)", { selector: "input" });
    await user.upload(input, file);
    expect(screen.getByText("signed.pdf")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Record Agreement" }));
    await waitFor(() => expect(mocks.record).toHaveBeenCalledWith({ id: "contract-1", file }));
    expect(mocks.toast).toHaveBeenCalledWith("Signed agreement recorded.");
    expect(onClose).toHaveBeenCalled();
  });

  it("rejects a file that is not a PDF", async () => {
    render(<SignedAgreementDialog contract={contract()} mode="record" onClose={() => undefined} />);
    const input = screen.getByLabelText("Signed Agreement PDF (Required)", { selector: "input" });
    fireEvent.change(input, { target: { files: [new File(["not a pdf"], "notes.txt", { type: "text/plain" })] } });
    expect(await screen.findByText("Choose a PDF file.")).toBeVisible();
    expect(mocks.record).not.toHaveBeenCalled();
  });

  it("requires a reason before replacing the signed PDF", async () => {
    const user = userEvent.setup();
    render(<SignedAgreementDialog contract={contract({ signedAgreementRecordedDate: "2026-12-07", signedAgreementFiles: [previousFile, storedFile] })} mode="replace" onClose={() => undefined} />);
    expect(screen.getByText("Current PDF:")).toBeVisible();
    const input = screen.getByLabelText("Signed Agreement PDF (Required)", { selector: "input" });
    const file = new File(["%PDF-2.0"], "signed-v3.pdf", { type: "application/pdf" });
    await user.upload(input, file);
    await user.click(screen.getByRole("button", { name: "Replace PDF" }));
    expect(await screen.findByText("Provide a reason for replacing the signed agreement PDF.")).toBeVisible();
    expect(mocks.replace).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText(/Replacement reason/i), "Corrected page 2");
    await user.click(screen.getByRole("button", { name: "Replace PDF" }));
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith({ id: "contract-1", file, reason: "Corrected page 2" }));
  });

  it("attaches a missing legacy PDF without changing the recorded date", async () => {
    const user = userEvent.setup();
    render(<SignedAgreementDialog contract={contract({ signedAgreementRecordedDate: "2026-11-15" })} mode="attach" onClose={() => undefined} />);
    expect(screen.getByText(/The recorded date stays Nov 15, 2026/)).toBeVisible();
    const file = new File(["%PDF-1.4"], "signed.pdf", { type: "application/pdf" });
    await user.upload(screen.getByLabelText("Signed Agreement PDF (Required)", { selector: "input" }), file);
    await user.click(screen.getByRole("button", { name: "Upload Signed PDF" }));
    await waitFor(() => expect(mocks.attach).toHaveBeenCalledWith({ id: "contract-1", file }));
  });
});

describe("SignedAgreementPanel", () => {
  it("shows the current PDF, earlier versions and replacement action", () => {
    render(<SignedAgreementPanel contract={contract({ signedAgreementRecordedDate: "2026-12-07", signedAgreementFiles: [previousFile, storedFile] })} canApprove />);
    expect(screen.getByText("Current PDF · Version 2")).toBeVisible();
    expect(screen.getByText("signed-v2.pdf")).toBeVisible();
    expect(screen.getAllByRole("link", { name: /View PDF/ })[0].getAttribute("href")).toBe(storedFile.url);
    expect(screen.getByRole("button", { name: "Replace PDF" })).toBeVisible();
    expect(screen.getByText("Previous Versions")).toBeVisible();
    expect(screen.getByText("signed-v1.pdf")).toBeVisible();
    expect(screen.getByText("Reason: Corrected page 2")).toBeVisible();
  });

  it("flags a recorded legacy agreement with no stored PDF and hides upload actions from viewers", () => {
    const legacy = contract({ signedAgreementRecordedDate: "2026-11-15" });
    const { rerender } = render(<SignedAgreementPanel contract={legacy} canApprove />);
    expect(screen.getByText("Signed PDF Missing")).toBeVisible();
    expect(screen.getByRole("button", { name: "Upload Signed PDF" })).toBeVisible();
    rerender(<SignedAgreementPanel contract={legacy} canApprove={false} />);
    expect(screen.getByText("Signed PDF Missing")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Upload Signed PDF" })).not.toBeInTheDocument();
  });
});
