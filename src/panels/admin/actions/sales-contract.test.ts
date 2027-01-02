import { describe, expect, it, vi } from "vitest";
import { Ban, Check } from "lucide-react";
import {
  buildContractMenuProps,
  buildSalesMenuProps,
  canConfirmNonStandard,
  contractMenuInputs,
  detailActionsOf,
  distinctActionButtonVariants,
  needsNonStandardApproval,
  type ContractActionAccess,
  type ContractMenuCallbacks,
  type ContractMenuContract,
  type ContractMenuPerms,
  type SaleMenuCallbacks,
  type SaleMenuPerms,
  type SaleMenuSale,
} from "./sales-contract";
import type { ContractRowFlags, ContractView } from "@/data/contracts/contract-repository";
import type { DevIdentity } from "@/modules/identity/types";

const saleCallbacks = (): SaleMenuCallbacks & { onApproveDeal: () => void; onMarkDefaulted: () => void } => ({
  onApproveDeal: vi.fn(),
  onMarkDefaulted: vi.fn(),
});

function saleFixture(overrides: Partial<SaleMenuSale> = {}): SaleMenuSale {
  return { status: "pending", approval: null, defaultEligible: false, customerName: "Rosa Cruz", ...overrides };
}

function contractFixture(overrides: Partial<ContractMenuContract> = {}): ContractMenuContract {
  return {
    status: "submitted",
    customerName: "Rosa Cruz",
    productCode: "G1",
    classification: "S",
    paymentCode: null,
    holds: [],
    sale: { id: "sale", status: "pending", confirmedDate: null },
    ...overrides,
  };
}

const allContractCallbacks = (): Required<ContractMenuCallbacks> => ({
  onEdit: vi.fn(),
  onAmendTerms: vi.fn(),
  onSubmitPayment: vi.fn(),
  onSubmitContract: vi.fn(),
  onApproveDeal: vi.fn(),
  onRecordSignedAgreement: vi.fn(),
  onFinalize: vi.fn(),
  onReturn: vi.fn(),
  onRecordPaymentCode: vi.fn(),
  onApproveArrangement: vi.fn(),
  onConfirmNonStandard: vi.fn(),
  onSendBackNonStandard: vi.fn(),
  onCancel: vi.fn(),
  onRequestCancellation: vi.fn(),
  onMarkDefaulted: vi.fn(),
  onChangeCardLevel: vi.fn(),
  onApproveTierChange: vi.fn(),
  onConfirmTierChange: vi.fn(),
});

const keysOf = (props: { extraItems: Array<{ key: string }> }): string[] => props.extraItems.map((item) => item.key);

describe("buildSalesMenuProps", () => {
  const approver: SaleMenuPerms = { canApprove: true, canApproveCustomer: true };
  const viewer: SaleMenuPerms = { canApprove: false, canApproveCustomer: false };

  it("offers Approve deal for a pending unapproved sale when the viewer may approve", () => {
    const menu = buildSalesMenuProps(saleFixture(), approver, saleCallbacks());
    expect(menu.extraItems).toMatchObject([{ key: "approve-deal", label: "Approve Deal", tone: "success" }]);
    expect(menu.itemName).toBe("sale for Rosa Cruz");
    expect("onView" in menu).toBe(false);
  });

  it("hides Approve deal when the viewer cannot also approve the customer", () => {
    expect(keysOf(buildSalesMenuProps(saleFixture(), { canApprove: true, canApproveCustomer: false }, saleCallbacks()))).toEqual([]);
  });

  it("offers Stopped Paying for an eligible sale and hides both without the permission", () => {
    const eligible = saleFixture({ status: "confirmed", approval: { approvedAt: "2026-01-01", approvedBy: "dev-admin" }, defaultEligible: true });
    expect(keysOf(buildSalesMenuProps(eligible, { ...approver, canEditSales: true }, saleCallbacks()))).toEqual(["mark-defaulted"]);
    expect(keysOf(buildSalesMenuProps(eligible, { ...viewer, canEditSales: true }, saleCallbacks()))).toEqual([]);
    expect(keysOf(buildSalesMenuProps(saleFixture(), viewer, saleCallbacks()))).toEqual([]);
  });

  it("keeps approve precedence when both sale flags are somehow set", () => {
    const both = saleFixture({ defaultEligible: true });
    expect(keysOf(buildSalesMenuProps(both, { ...approver, canEditSales: true }, saleCallbacks()))).toEqual(["approve-deal"]);
  });

  it("keeps VIP sale actions in detail order with permanent deletion last", () => {
    const menu = buildSalesMenuProps(saleFixture(), { ...approver, canOpenContract: true, canEditSales: true, canPrepare: true, canPurge: true }, {
      ...saleCallbacks(), onOpenContract: vi.fn(), onCorrectCommission: vi.fn(), onPurge: vi.fn(),
    });
    expect(menu.extraItems.map(({ label }) => label)).toEqual(["Open Contract", "Approve Deal", "Correct Commission", "Delete Forever"]);
  });

  it("exposes the identical action set on rows and on detail pages (no View entry)", () => {
    const sale = saleFixture();
    const perms = approver;
    const row = buildSalesMenuProps(sale, perms, saleCallbacks());
    const detailCallbacks = saleCallbacks();
    const detail = { ...buildSalesMenuProps(sale, perms, detailCallbacks) };
    expect(keysOf(detail)).toEqual(keysOf(row));
    expect(detail.itemName).toBe(row.itemName);
  });
});

describe("buildContractMenuProps", () => {
  const reviewerPerms: ContractMenuPerms = {
    canPrepare: false,
    canApprove: true,
    canApproveCustomer: true,
    canSubmitPayment: false,
    isSuperAdmin: true,
    hasVerifiedMoney: false,
    hasActiveMembership: false,
    hasCard: false,
  };

  it("offers no sale or contract actions on a contract replaced by a card level change", () => {
    const replaced = contractFixture({ status: "finalized", vipNumber: "26121400005G1C01S", replacedByContractId: "silver" });
    expect(keysOf(buildContractMenuProps(replaced, { ...reviewerPerms, canPrepare: true, canSubmitPayment: true, hasVerifiedMoney: true }, allContractCallbacks()))).toEqual([]);
  });

  it("lets an authorized requester change a Non-Standard card level", () => {
    expect(keysOf(buildContractMenuProps(contractFixture({ classification: "N" }), { ...reviewerPerms, canRequestNonStandardLevelChange: true }, allContractCallbacks()))).toContain("change-card-level");
  });

  it("keeps Change Terms for contract preparers; a seller's level request is Change Card", () => {
    const seller: ContractMenuPerms = { ...reviewerPerms, canApprove: false, canApproveCustomer: false, isSuperAdmin: false, canRequestNonStandardLevelChange: true };
    expect(keysOf(buildContractMenuProps(contractFixture(), seller, allContractCallbacks()))).toEqual([]);
    expect(keysOf(buildContractMenuProps(contractFixture({ classification: "N" }), seller, allContractCallbacks()))).toEqual(["change-card-level"]);
    expect(keysOf(buildContractMenuProps(contractFixture(), { ...seller, canPrepare: true }, allContractCallbacks()))).toContain("amend-terms");
  });

  it("exposes the review action set for a submitted contract", () => {
    const contract = contractFixture({ arrangement: { schemeLabel: "Move A", status: "pending", approvedBy: null, approvedAt: null, approvalReference: null } });
    const menu = buildContractMenuProps(contract, { ...reviewerPerms, saleUnapproved: true }, allContractCallbacks());
    expect(keysOf(menu)).toEqual([
      "approve-arrangement",
      "approve-deal",
      "record-payment-code",
      "return",
      "cancel-contract",
    ]);
    expect(menu.extraItems.find((item) => item.key === "approve-deal")).toMatchObject({ label: "Approve Deal", tone: "success" });
    expect(menu.itemName).toBe("contract · Rosa Cruz · G1");
  });

  it("offers recording a signed agreement only after issuance, independently of deal approval", () => {
    const keys = (overrides: Partial<ContractMenuContract>) => keysOf(buildContractMenuProps(contractFixture(overrides), reviewerPerms, { ...allContractCallbacks(), onRecordSignedAgreement: vi.fn() }));
    expect(keys({})).not.toContain("record-signed-agreement");
    expect(keys({ vipNumber: "26010100001G1T04S" })).toContain("record-signed-agreement");
    expect(keys({ vipNumber: "26010100001G1T04S" })).not.toContain("approve-deal");
    expect(keys({ vipNumber: "26010100001G1T04S", signedAgreementRecordedDate: "2026-01-02" })).not.toContain("record-signed-agreement");
  });

  it("offers Approve deal only while a deal step can still run", () => {
    const keys = (overrides: Partial<ContractMenuContract>, perms = reviewerPerms) => keysOf(buildContractMenuProps(contractFixture(overrides), perms, allContractCallbacks()));
    // VIP Number issued and only a held finalization left: nothing the button can do.
    expect(keys({ vipNumber: "26010100001G1T04S", holds: ["Non-Standard"] })).not.toContain("approve-deal");
    expect(keys({ status: "finalized", signedAgreementRecordedDate: "2026-11-23" })).not.toContain("approve-deal");
    expect(keys({ vipNumber: "26010100001G1T04S", signedAgreementRecordedDate: "2026-01-02" })).toContain("finalize-contract");
    expect(keys({ holds: ["Missing annex"] })).not.toContain("approve-deal");
    expect(keys({}, { ...reviewerPerms, saleUnapproved: true })).toContain("approve-deal");
    expect(keys({ cancellation: { status: "requested" } as ContractMenuContract["cancellation"] })).not.toContain("approve-deal");
    expect(keys({}, { ...reviewerPerms, canApproveCustomer: false })).not.toContain("approve-deal");
    expect(keys({ status: "draft" })).not.toContain("approve-deal");
  });

  it("exposes the identical action set on rows and on detail pages (no View entry)", () => {
    const contract = contractFixture({ status: "under_review", holds: ["Missing annex"] });
    const row = buildContractMenuProps(contract, reviewerPerms, allContractCallbacks());
    const detailCallbacks = allContractCallbacks();
    const detail = { ...buildContractMenuProps(contract, reviewerPerms, detailCallbacks) };
    expect(keysOf(detail)).toEqual(keysOf(row));
    expect(detail.itemName).toBe(row.itemName);
  });

  it("exposes the preparer action set for an editable draft without verified money", () => {
    const perms: ContractMenuPerms = {
      canPrepare: true,
      canApprove: false,
      canApproveCustomer: false,
      canSubmitPayment: true,
      isSuperAdmin: false,
      hasVerifiedMoney: false,
      hasActiveMembership: false,
      hasCard: false,
    };
    const menu = buildContractMenuProps(contractFixture({ status: "draft", paymentCode: "G1T04S" }), perms, allContractCallbacks());
    expect(menu.extraItems.map(({ label }) => label)).toEqual([
      "Submit Contract", "Submit Payment", "Change Card", "Edit Details", "Change Terms", "Cancel Contract",
    ]);
  });

  it("locks direct cancellation once money is verified and offers a cancellation request instead", () => {
    const perms: ContractMenuPerms = {
      canPrepare: false,
      canApprove: true,
      canApproveCustomer: true,
      canSubmitPayment: true,
      isSuperAdmin: false,
      hasVerifiedMoney: true,
      hasActiveMembership: false,
      hasCard: true,
    };
    const menu = buildContractMenuProps(
      contractFixture({ status: "finalized", paymentCode: "G1T04S", vipNumber: "26010100001G1T04S", sale: { id: "sale-1", status: "confirmed", confirmedDate: "2026-01-02" } }),
      perms,
      allContractCallbacks(),
    );
    expect(keysOf(menu)).toEqual(["record-signed-agreement", "submit-payment", "request-cancellation"]);
    expect(menu.extraItems.find((item) => item.key === "record-signed-agreement")?.label).toBe("Record Agreement");
  });

  it("offers nothing on a cancelled contract without a visible sale", () => {
    const menu = buildContractMenuProps(contractFixture({ status: "cancelled" }), reviewerPerms, allContractCallbacks());
    expect(keysOf(menu)).toEqual([]);
  });

  it("carries sale-level dispositions onto the contract menu when their gates are met", () => {
    const pending = contractFixture({ status: "finalized" });
    expect(keysOf(buildContractMenuProps(pending, { ...reviewerPerms, saleUnapproved: true }, allContractCallbacks()))).toContain("approve-deal");
    const defaultable = contractFixture({ status: "cancelled" });
    expect(keysOf(buildContractMenuProps(defaultable, { ...reviewerPerms, saleDefaultEligible: true }, allContractCallbacks()))).toEqual(["mark-defaulted"]);
  });

  it("omits every item whose handler the caller did not provide", () => {
    const menu = buildContractMenuProps(contractFixture({ status: "draft" }), { ...reviewerPerms, canPrepare: true }, {});
    expect(menu.extraItems).toEqual([]);
  });
});

describe("contractMenuInputs", () => {
  const seller = { id: "dev-seller", status: "active", roles: ["ost"], memberId: "m1" } as DevIdentity;
  const access: ContractActionAccess = { canPrepare: true, canEditSales: true, canApprove: false, canApproveCustomer: false, canSubmitPayment: true, canCancel: true, canVerify: false, isSuperAdmin: false };
  const flags: ContractRowFlags = { hasVerifiedMoney: true, membershipActive: false, hasCard: false, saleUnapproved: true, saleDefaultEligible: false };
  const contract = { ...contractFixture({ status: "submitted" }), sellerMemberId: "m1", actionFlags: flags } as unknown as ContractView;

  it("derives the same gates from a detail record's flags and from the list's rowFlags", () => {
    expect(contractMenuInputs(contract, access, seller).perms).toEqual(contractMenuInputs(contract, access, seller, flags).perms);
    expect(contractMenuInputs(contract, access, seller).perms).toMatchObject({ canPrepare: true, hasVerifiedMoney: true, saleUnapproved: true, saleDefaultEligible: false });
  });

  it("never lets a non-preparer prepare, cancel or approve from either place", () => {
    const other = { ...contract, sellerMemberId: "m2" };
    const { perms } = contractMenuInputs(other, access, seller);
    expect(perms.canPrepare).toBe(false);
    expect(perms.canCancel).toBe(false);
    expect(perms.canApprove).toBe(false);
  });
});

describe("Non-Standard approval actions (doc 05 section 10.2)", () => {
  const terms = { justification: "Long-time partner", standardPriceCentavos: 24_000_000, standardInstallments: 4, approvalReference: null, selfApproved: false, confirmedBy: null, confirmedAt: null };
  const waitingAdmin = contractFixture({ classification: "N", nonStandard: { ...terms, approvedBy: null, approvedAt: null }, holds: ["Non-Standard terms need Administrator approval."] });
  const waitingFinance = contractFixture({ classification: "N", nonStandard: { ...terms, approvedBy: "dev-admin", approvedAt: "2026-11-16T01:00:00Z", approvalReference: "MEMO-1" }, holds: ["Non-Standard terms need Finance confirmation."] });
  const financePerms: ContractMenuPerms = { canPrepare: false, canApprove: false, canApproveCustomer: false, canSubmitPayment: false, isSuperAdmin: false, hasVerifiedMoney: false, hasActiveMembership: false, hasCard: false };

  it("asks for the signed approval reference only while the Administrator step is open", () => {
    expect(needsNonStandardApproval(waitingAdmin)).toBe(true);
    expect(needsNonStandardApproval(waitingFinance)).toBe(false);
    expect(needsNonStandardApproval(contractFixture())).toBe(false);
  });

  it("shows Confirm and Send Back only to a finance.verify user on a contract waiting for Finance", () => {
    const finance = { id: "dev-finance", canVerify: true, isSuperAdmin: false };
    expect(canConfirmNonStandard(waitingFinance, finance)).toBe(true);
    expect(canConfirmNonStandard(waitingAdmin, finance)).toBe(false);
    expect(canConfirmNonStandard(waitingFinance, { ...finance, canVerify: false })).toBe(false);
    // Whoever approved step 1 may confirm only as Super Administrator.
    expect(canConfirmNonStandard(waitingFinance, { id: "dev-admin", canVerify: true, isSuperAdmin: false })).toBe(false);
    expect(canConfirmNonStandard(waitingFinance, { id: "dev-admin", canVerify: true, isSuperAdmin: true })).toBe(true);

    const keys = (contract: ContractMenuContract, allowed: boolean) => keysOf(buildContractMenuProps(contract, { ...financePerms, canConfirmNonStandard: allowed }, allContractCallbacks()));
    expect(keys(waitingFinance, true)).toEqual(["confirm-nonstandard", "send-back-nonstandard"]);
    expect(keys(waitingFinance, false)).toEqual([]);
  });

  it("keeps Approve deal open for a Non-Standard contract whose VIP Number is already issued", () => {
    const reviewer: ContractMenuPerms = { ...financePerms, canApprove: true, canApproveCustomer: true };
    expect(keysOf(buildContractMenuProps({ ...waitingAdmin, vipNumber: "26111600001S1T12N" }, reviewer, allContractCallbacks()))).toContain("approve-deal");
  });
});

describe("detailActionsOf", () => {
  it("keeps the list's labels and order for the header buttons", () => {
    const perms: ContractMenuPerms = { canPrepare: true, canApprove: false, canApproveCustomer: false, canSubmitPayment: false, isSuperAdmin: false, hasVerifiedMoney: false, hasActiveMembership: false, hasCard: false };
    const items = buildContractMenuProps(contractFixture({ status: "draft", classification: "N" }), perms, allContractCallbacks()).extraItems;
    const actions = detailActionsOf(items);
    expect(actions.map(({ key, label }) => ({ key, label }))).toEqual(items.map(({ key, label }) => ({ key, label })));
    expect(actions[0]).toMatchObject({ variant: expect.any(String) });
  });
});

describe("distinctActionButtonVariants", () => {
  const click = () => {};
  it("gives every side-by-side action its own color while keeping the first of each tone", () => {
    const items = [
      { key: "payment", label: "Submit Payment", tone: "info" as const, icon: Check, onClick: click },
      { key: "level", label: "Change Card Level", tone: "info" as const, icon: Check, onClick: click },
      { key: "cancel", label: "Request Cancellation", tone: "warning" as const, icon: Ban, onClick: click },
      { key: "amend", label: "Change Terms", tone: "warning" as const, icon: Ban, onClick: click },
    ];
    const variants = distinctActionButtonVariants(items);
    expect(new Set(variants).size).toBe(items.length);
    expect(variants[0]).toBe("info");
    expect(variants[2]).toBe("warning");
  });

  it("keeps a second destructive action in the destructive family", () => {
    const items = [
      { key: "cancel", label: "Cancel Contract", tone: "danger" as const, icon: Ban, onClick: click },
      { key: "defaulted", label: "Stopped Paying", tone: "danger" as const, icon: Ban, onClick: click },
    ];
    expect(distinctActionButtonVariants(items)).toEqual(["destructive", "burgundy"]);
  });
});
