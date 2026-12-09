// @vitest-environment node
// QA-018: the direct sale approval and contract finalization routes must not bypass the Approve Deal rate gate.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { call, configureEmulatorEnv, emulatorsUp, sessionCookieFor } from "@/server/testing/emulator";

configureEmulatorEnv();
const up = await emulatorsUp();
const { SEED_ACCOUNTS } = await import("@/data/seed/dev-credentials");
const account = (identityId: string) => SEED_ACCOUNTS.find((row) => row.identityId === identityId)!;

describe.skipIf(!up)("deal approval rate gate (emulators)", () => {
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

  beforeAll(async () => {
    contracts = await import("@/server/services/contracts");
    salesRoutes = await import("@/app/api/v1/sales/[id]/approve/route");
    finalizeRoutes = await import("@/app/api/v1/contracts/[id]/finalize/route");
    db = await import("@/server/db");
    records = await import("@/server/repositories/records");
    const auth = await import("@/server/auth/actor");
    const session = await import("@/app/api/v1/session/route");
    const cookie = async (identityId: string) => (await auth.resolveActorFromSessionCookie(await sessionCookieFor(session.POST, account(identityId).email, account(identityId).password)))!;
    const admin = await cookie("dev-admin");
    adminCookie = await sessionCookieFor(session.POST, account("dev-admin").email, account("dev-admin").password);
    clerkCookie = await sessionCookieFor(session.POST, account("dev-clerk").email, account("dev-clerk").password);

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

    const [customerRows, contractRows] = await Promise.all([
      db.dbRead<{ customers: Array<{ id: string }> }>(`query { customers(where: { status: { eq: "approved" } }, limit: 100) { id } }`),
      db.dbRead<{ contracts: Array<{ customer: { id: string } | null }> }>(`query { contracts(limit: 1000) { customer { id } } }`),
    ]);
    const used = new Set(contractRows.contracts.map((row) => row.customer?.id));
    const customerId = customerRows.customers.find((row) => !used.has(row.id))?.id;
    if (!customerId) throw new Error("Run npm run db:seed:test: no unused approved fixture customer is available.");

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
    if (saleId) await db.dbWrite(`mutation($id: UUID!) { sale_delete(id: $id) }`, { id: saleId }).catch(() => undefined);
    if (contractId) await db.dbWrite(`mutation($id: UUID!) { contract_delete(id: $id) }`, { id: contractId }).catch(() => undefined);
    if (memberId) await db.dbWrite(`mutation($id: UUID!) { member_delete(id: $id) }`, { id: memberId }).catch(() => undefined);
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
