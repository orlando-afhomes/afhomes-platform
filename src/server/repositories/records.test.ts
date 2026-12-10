import { describe, expect, it } from "vitest";
import { toCommission } from "./records";

const PROOF = "data:image/png;base64,Zml4dHVyZQ==";

function row() {
  return {
    id: "commission-1", product: "VIP", role: "DSC", stage: "sale", recipientName: "Seller", recipientDesignation: "OST",
    basisCentavos: "100000", percentBp: 500, amountCentavos: "5000", releaseDate: "2026-01-01", status: "paid",
    approvedAt: "2026-01-02", holdTrigger: null, holdReason: null, releaseRestorable: null, rereleaseAfter: null,
    payoutReference: "PAY-1", payoutMethod: "Cash", payoutDate: "2026-01-03", payoutCountedDate: null,
    payoutInitiatedAt: "2026-01-03", payoutConfirmedAt: "2026-01-03", payoutEvidenceFileName: "proof.png",
    payoutEvidence: { dataUrl: PROOF },
    voidedPayouts: [{
      reference: "PAY-0", method: "Cash", payoutDate: "2026-01-01", processedBy: "user-1",
      initiatedAt: "2026-01-01", confirmedAt: "2026-01-01", evidenceFileName: "old.png", evidenceFileDataUrl: PROOF,
      voidedAt: "2026-01-02", voidedBy: "user-1", reason: "Duplicate",
    }],
    history: [],
    sale: { id: "sale-1" }, igpSale: null, contract: { id: "contract-1" },
    recipientMember: { id: "member-1" }, approvedBy: { id: "user-1" }, payoutProcessedBy: { id: "user-1" },
  };
}

describe("commission row mapping", () => {
  it("keeps proof bytes out of list rows", () => {
    const commission = toCommission(row() as never);
    expect(commission.payout?.evidenceFileDataUrl).toBeNull();
    expect(commission.previousPayouts?.[0].evidenceFileDataUrl).toBeNull();
  });

  it("keeps proof bytes for the single-record detail", () => {
    const commission = toCommission(row() as never, { fullEvidence: true });
    expect(commission.payout?.evidenceFileDataUrl).toBe(PROOF);
    expect(commission.previousPayouts?.[0].evidenceFileDataUrl).toBe(PROOF);
  });
});
