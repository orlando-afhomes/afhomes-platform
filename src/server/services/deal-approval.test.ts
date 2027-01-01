// @vitest-environment node
// Approve Deal is refused while the contract and the corrected customer record name a different card, plan, type or closing seller.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { configureEmulatorEnv, emulatorsUp, sessionCookieFor } from "@/server/testing/emulator";

import { testCustomers } from "@/server/testing/sample-customers";

configureEmulatorEnv();
const up = await emulatorsUp();
const { account } = await import("@/server/testing/sample-accounts");

describe.skipIf(!up)("approve deal against the customer record (emulators)", () => {
  const buyers = testCustomers();
  let contracts: typeof import("@/server/services/contracts");
  let deals: typeof import("@/server/services/deal-approval");
  let records: typeof import("@/server/repositories/records");
  let db: typeof import("@/server/db");
  let admin: Awaited<ReturnType<typeof import("@/server/auth/actor").requireActor>>;
  let clerk: typeof admin;
  let finance: typeof admin;
  const suffix = Date.now();
  const contractIds: string[] = [];
  const memberIds: string[] = [];

  beforeAll(async () => {
    contracts = await import("@/server/services/contracts");
    deals = await import("@/server/services/deal-approval");
    records = await import("@/server/repositories/records");
    db = await import("@/server/db");
    const auth = await import("@/server/auth/actor");
    const session = await import("@/app/api/v1/session/route");
    const cookie = async (identityId: string) => (await auth.resolveActorFromSessionCookie(await sessionCookieFor(session.POST, account(identityId).email, account(identityId).password)))!;
    admin = await cookie("sample-admin");
    clerk = await cookie("sample-clerk");
    finance = await cookie("sample-finance");
    for (const name of ["Old", "New"]) {
      await db.dbWrite(`mutation($d: Member_Data!) { member_insert(data: $d) }`, { d: { displayName: `${name} Seller ${suffix}`, designation: "OST", branchId: "branch-a", status: "active" } });
    }
    const members = await records.loadMembersFull();
    memberIds.push(...["Old", "New"].map((name) => members.find((member) => member.displayName === `${name} Seller ${suffix}`)!.id));
    for (const memberId of memberIds) {
      await db.dbWrite(`mutation($d: CommissionRateSetting_Data!) { commissionRateSetting_insert(data: $d) }`, { d: { memberId, product: "VIP", role: "DSC", rateBp: 500 } });
    }
  }, 90_000);

  afterAll(async () => {
    for (const id of contractIds) {
      await db.dbWrite(`mutation($id: UUID!) { sale_deleteMany(where: { contract: { id: { eq: $id } } }) }`, { id }).catch(() => undefined);
      await db.dbWrite(`mutation($id: UUID!) { contract_delete(id: $id) }`, { id }).catch(() => undefined);
    }
    await buyers.remove();
    for (const id of memberIds) {
      await db.dbWrite(`mutation($id: UUID!) { commissionRateSetting_deleteMany(where: { member: { id: { eq: $id } } }) }`, { id }).catch(() => undefined);
      await db.dbWrite(`mutation($id: UUID!) { member_delete(id: $id) }`, { id }).catch(() => undefined);
    }
  });

  /** The stored customer as a registration leaves it, last submitted now. */
  const record = (id: string, status: "submitted" | "approved", terms: { vipPlan: string; paymentSchemeId: string; contractClassification: string; ownerMemberId: string }) => {
    const { ownerMemberId, ...profile } = terms;
    return db.dbWrite(`mutation($id: UUID!, $d: Customer_Data!) { customer_update(id: $id, data: $d) }`, {
      id, d: { status, ownerMemberId, profile: { ...profile, statusHistory: [{ status: "submitted", at: new Date().toISOString(), actorId: clerk.userId }] } },
    });
  };
  const open = async (customerId: string, extra: Record<string, unknown> = {}) => {
    const contract = await contracts.prepareContract(clerk, { customerId, schemeId: "scheme-installment-4m", productCode: "B1", classification: "S", sellerMemberId: memberIds[0], customerAccepted: true, ...extra } as never);
    contractIds.push(contract.id);
    await contracts.submitContract(clerk, contract.id);
    return contract.id;
  };
  const registered = () => ({ vipPlan: "B1", paymentSchemeId: "scheme-installment-4m", contractClassification: "S", ownerMemberId: memberIds[0] });

  it("names every difference, writes nothing, and says how to go on", async () => {
    const { id } = await buyers.create({ ownerMemberId: memberIds[0] });
    const contractId = await open(id);
    await record(id, "submitted", { vipPlan: "S1", paymentSchemeId: "scheme-spot-cash", contractClassification: "N", ownerMemberId: memberIds[1] });
    const refusal = await deals.approveDealOnServer(admin, contractId).catch((error: unknown) => error);
    expect(refusal).toMatchObject({ status: 409, code: "contract_mismatch" });
    const { message } = refusal as Error;
    for (const text of ["Card: ", "Payment plan: ", "Contract type: Non-Standard on the customer, Standard on the contract.", `Closing seller: New Seller ${suffix} on the customer, Old Seller ${suffix} on the contract.`, "cancel this contract and prepare a new one"]) expect(message).toContain(text);
    expect((await records.loadCustomer(id))!.status).toBe("submitted");
    expect((await records.loadSaleForContract(contractId))!.sale.approval).toBeNull();

    // The contract was the right one: once the customer record says the same, the deal goes through, whatever the letter case.
    await record(id, "approved", { ...registered(), vipPlan: " b1 " });
    expect((await deals.approveDealOnServer(admin, contractId)).saleApproved).toBe(true);
  }, 60_000);

  it("refuses an old card after a separate customer approval, until the Clerk changes the contract", async () => {
    const { id } = await buyers.create({ ownerMemberId: memberIds[0] });
    const contractId = await open(id);
    await record(id, "approved", { ...registered(), vipPlan: "S1" });
    await expect(deals.approveDealOnServer(admin, contractId)).rejects.toThrow(/Request Fix.*Change Card or Change Terms/);

    await contracts.returnContractForCorrection(admin, contractId, "The card must be Silver.");
    const silver = (await import("@/server/repositories/catalog")).loadProducts().then((products) => products.find((item) => item.code === "S1")!);
    const scheme = (await (await import("@/server/repositories/catalog")).loadPaymentSchemes()).find((item) => item.id === "scheme-installment-4m")!;
    const { schemePriceCentavos } = await import("@/modules/vip/rules");
    await contracts.proposeTermsAmendment(clerk, contractId, { productCode: "S1", schemeId: scheme.id, priceCentavos: schemePriceCentavos(await silver, scheme)!, reason: "The customer chose Silver." });
    await contracts.approveTermsAmendment(admin, contractId);
    await contracts.confirmTermsAmendment(finance, contractId);
    await contracts.submitContract(clerk, contractId);
    const outcome = await deals.approveDealOnServer(admin, contractId);
    expect(outcome.contract.productCode).toBe("S1");
    expect(outcome.saleApproved).toBe(true);
  }, 60_000);

  it("accepts a card change Finance confirmed after the customer was submitted", async () => {
    const { id } = await buyers.create({ ownerMemberId: memberIds[0] });
    await record(id, "approved", registered());
    const contractId = await open(id);
    await contracts.proposeTermsAmendment(clerk, contractId, { schemeId: "scheme-spot-cash", priceCentavos: 5_400_000, reason: "The customer pays in cash." });
    await contracts.approveTermsAmendment(admin, contractId);
    await contracts.confirmTermsAmendment(finance, contractId);
    expect((await deals.approveDealOnServer(admin, contractId)).saleApproved).toBe(true);
  }, 60_000);

  it("leaves a second purchase with its own card and seller alone", async () => {
    const { id } = await buyers.create({ ownerMemberId: memberIds[0] });
    await record(id, "approved", registered());
    await deals.approveDealOnServer(admin, await open(id));
    const second = await open(id, { newPurchaseRequestId: crypto.randomUUID(), productCode: "S1", schemeId: "scheme-spot-cash", sellerMemberId: memberIds[1] });
    expect((await deals.approveDealOnServer(admin, second)).saleApproved).toBe(true);
  }, 60_000);
});
