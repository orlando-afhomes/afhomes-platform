// @vitest-environment node
// QA-018: the direct sale approval and contract finalization routes must not bypass the Approve Deal rate gate.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { call, configureEmulatorEnv, emulatorsUp, sessionCookieFor } from "@/server/testing/emulator";

import { testCustomers } from "@/server/testing/sample-customers";

configureEmulatorEnv();
const up = await emulatorsUp();
const { account } = await import("@/server/testing/sample-accounts");

describe.skipIf(!up)("deal approval rate gate (emulators)", () => {
  const buyers = testCustomers();
  let contracts: typeof import("@/server/services/contracts");
  let salesRoutes: typeof import("@/app/api/v1/sales/[id]/approve/route");
  let finalizeRoutes: typeof import("@/app/api/v1/contracts/[id]/finalize/route");
  let db: typeof import("@/server/db");
  let records: typeof import("@/server/repositories/records");
  let adminCookie = "";
  let clerkCookie = "";
  const suffix = Date.now();
  let memberId = "";
  let contractId = "";
  let saleId = "";
  let removedPeriods: Array<{ id: string; product: string; designation: string; role: string; rateBp: number; effectiveFrom: string; effectiveUntil: string | null; version: number; sample: boolean }> = [];

  beforeAll(async () => {
    contracts = await import("@/server/services/contracts");
    salesRoutes = await import("@/app/api/v1/sales/[id]/approve/route");
    finalizeRoutes = await import("@/app/api/v1/contracts/[id]/finalize/route");
    db = await import("@/server/db");
    records = await import("@/server/repositories/records");
    const auth = await import("@/server/auth/actor");
    const session = await import("@/app/api/v1/session/route");
    const cookie = async (identityId: string) => (await auth.resolveActorFromSessionCookie(await sessionCookieFor(session.POST, account(identityId).email, account(identityId).password)))!;
    const admin = await cookie("sample-admin");
    adminCookie = await sessionCookieFor(session.POST, account("sample-admin").email, account("sample-admin").password);
    clerkCookie = await sessionCookieFor(session.POST, account("sample-clerk").email, account("sample-clerk").password);

    const displayName = `QA018 No Rate ${suffix}`;
    await db.dbWrite(`mutation($d: Member_Data!) { member_insert(data: $d) }`, {
      d: { displayName, designation: "OST", branchId: "branch-a", status: "active" },
    });
    const inserted = await db.dbRead<{ members: Array<{ id: string }> }>(
      `query($name: String!) { members(where: { displayName: { eq: $name } }) { id } }`,
      { name: displayName },
    );
    memberId = inserted.members[0]?.id ?? "";
    if (!memberId) throw new Error("Could not read the test seller after insert.");

    // Remove the sample OST VIP DSC period so this seller has no override or covering period.
    const periods = await db.dbRead<{ commissionRatePeriods: typeof removedPeriods }>(
      `query($p: String!, $d: String!, $r: String!) { commissionRatePeriods(where: { product: { eq: $p }, designation: { eq: $d }, role: { eq: $r } }) { id product designation role rateBp effectiveFrom effectiveUntil version sample } }`,
      { p: "VIP", d: "OST", r: "DSC" },
    );
    removedPeriods = periods.commissionRatePeriods;
    await db.dbWrite(`mutation { commissionRatePeriod_deleteMany(where: { product: { eq: "VIP" }, designation: { eq: "OST" }, role: { eq: "DSC" } }) }`);

    const { id: customerId } = await buyers.create();

    const contract = await contracts.prepareContract(admin, {
      customerId,
      schemeId: "scheme-spot-cash",
      productCode: "B1",
      classification: "S",
      sellerMemberId: memberId,
      customerAccepted: true,
    });
    contractId = contract.id;
    const submitted = await contracts.submitContract(admin, contract.id);
    saleId = submitted.sale!.id;
  }, 90_000);

  afterAll(async () => {
    for (const period of removedPeriods) {
      await db.dbWrite(`mutation($d: CommissionRatePeriod_Data!) { commissionRatePeriod_insert(data: $d) }`, {
        d: { id: period.id, product: period.product, designation: period.designation, role: period.role, rateBp: period.rateBp, effectiveFrom: period.effectiveFrom, effectiveUntil: period.effectiveUntil, version: period.version, sample: period.sample },
      }).catch(() => undefined);
    }
    if (saleId) await db.dbWrite(`mutation($id: UUID!) { sale_delete(id: $id) }`, { id: saleId }).catch(() => undefined);
    if (contractId) await db.dbWrite(`mutation($id: UUID!) { contract_delete(id: $id) }`, { id: contractId }).catch(() => undefined);
    if (memberId) await db.dbWrite(`mutation($id: UUID!) { member_delete(id: $id) }`, { id: memberId }).catch(() => undefined);
    await buyers.remove();
  });

  it("refuses a direct sale approval while the closing seller has no DSC rate", async () => {
    const response = await call(salesRoutes.POST as never, {
      path: `/api/v1/sales/${saleId}/approve`,
      method: "POST",
      params: { id: saleId },
      cookie: adminCookie,
    });
    expect(response.status).toBe(409);
    expect((response.body as { error?: { code?: string } }).error?.code).toBe("rate_missing");
    expect((await records.loadSale(saleId))?.approval).toBeNull();
  });

  it("refuses direct contract finalization while the closing seller has no DSC rate", async () => {
    const response = await call(finalizeRoutes.POST as never, {
      path: `/api/v1/contracts/${contractId}/finalize`,
      method: "POST",
      params: { id: contractId },
      cookie: adminCookie,
    });
    expect(response.status).toBe(409);
    expect((response.body as { error?: { code?: string } }).error?.code).toBe("rate_missing");
    expect((await records.loadContract(contractId))?.contract.status).not.toBe("finalized");
  });

  it("checks the approval permission before the rate gate", async () => {
    const saleResponse = await call(salesRoutes.POST as never, {
      path: `/api/v1/sales/${saleId}/approve`,
      method: "POST",
      params: { id: saleId },
      cookie: clerkCookie,
    });
    expect(saleResponse.status).toBe(403);
    expect((saleResponse.body as { error?: { code?: string } }).error?.code).toBe("forbidden");

    const finalizeResponse = await call(finalizeRoutes.POST as never, {
      path: `/api/v1/contracts/${contractId}/finalize`,
      method: "POST",
      params: { id: contractId },
      cookie: clerkCookie,
    });
    expect(finalizeResponse.status).toBe(403);
    expect((finalizeResponse.body as { error?: { code?: string } }).error?.code).toBe("forbidden");
  });
});
