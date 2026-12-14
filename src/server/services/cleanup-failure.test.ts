// @vitest-environment node
// A receipt purge must keep its recovery job when the audit lookup fails after the reversal.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { configureEmulatorEnv, emulatorsUp, sessionCookieFor } from "@/server/testing/emulator";

const state = vi.hoisted(() => ({ auditCalls: 0, failAt: 0 }));
vi.mock("@/server/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/db")>();
  return {
    ...actual,
    listAll: async (...args: Parameters<typeof actual.listAll>) => {
      if (args[0] === "auditEvents") {
        state.auditCalls += 1;
        if (state.auditCalls === state.failAt) throw new Error("audit read failed");
      }
      return actual.listAll(...args);
    },
  };
});

configureEmulatorEnv();
const up = await emulatorsUp();
const { account } = await import("@/server/testing/sample-accounts");

describe.skipIf(!up)("receipt purge failure recovery (emulators)", () => {
  let cleanup: typeof import("@/server/services/data-cleanup");
  let auth: typeof import("@/server/auth/actor");
  let db: typeof import("@/server/db");
  let newId: typeof import("@/server/services/common").newId;
  let superAdmin: Awaited<ReturnType<typeof import("@/server/auth/actor").requireActor>>;
  const suffix = Date.now();

  beforeAll(async () => {
    cleanup = await import("@/server/services/data-cleanup");
    auth = await import("@/server/auth/actor");
    db = await import("@/server/db");
    newId = (await import("@/server/services/common")).newId;
    const session = await import("@/app/api/v1/session/route");
    const cookie = await sessionCookieFor(session.POST, account("sample-super-orlando").email, account("sample-super-orlando").password);
    superAdmin = (await auth.resolveActorFromSessionCookie(cookie))!;
  }, 60_000);

  afterAll(async () => {
    await cleanup.setTestingMode(superAdmin, false);
    await db.dbWrite(`mutation { auditEvent_deleteMany(where: { action: { in: ["DATA_CLEANUP_PURGED", "CLOSED_MONTH_CHANGED_AFTER_CLOSE"] } }) }`).catch(() => undefined);
  });

  it("keeps the job and resumes after the audit lookup fails", async () => {
    const customerId = newId();
    const contractId = newId();
    const saleId = newId();
    const paymentId = newId();
    const now = new Date().toISOString();
    const displayName = `Receipt Failure ${suffix}`;
    await db.dbWrite(`mutation($d: Customer_Data!) { customer_insert(data: $d) }`, { d: { id: customerId, displayName, status: "draft" } });
    await db.dbWrite(`mutation($d: Contract_Data!) { contract_insert(data: $d) }`, {
      d: { id: contractId, customerId, productCode: "B1", priceCentavos: "100000", classification: "S", status: "finalized", createdAt: now, details: { schedule: [] } },
    });
    await db.dbWrite(`mutation($d: Sale_Data!) { sale_insert(data: $d) }`, {
      d: { id: saleId, contractId, customerId, productCode: "B1", branchId: "branch-test", valueCentavos: "100000", recordedDate: "2026-12-01", status: "confirmed", confirmedDate: "2026-12-02", details: { team: [] } },
    });
    await db.dbWrite(`mutation($d: Payment_Data!) { payment_insert(data: $d) }`, {
      d: { id: paymentId, contractId, customerId, purpose: "full", amountCentavos: "100000", method: "Cash", paidDate: "2026-12-01", countedDate: "2026-12-01", status: "verified", submittedAt: now, verifiedAt: now, verifiedDate: "2026-12-02" },
    });

    await cleanup.setTestingMode(superAdmin, true);
    state.failAt = 3;
    await expect(cleanup.purgeReceipt(superAdmin, { paymentId, confirmation: paymentId, reason: "Failure test" })).rejects.toMatchObject({ status: 409, code: "cleanup_pending" });
    state.failAt = 0;

    const payment = await db.dbRead<{ payment: { id: string } | null }>(`query($id: UUID!) { payment(id: $id) { id } }`, { id: paymentId });
    expect(payment.payment?.id).toBe(paymentId);
    const jobs = await db.dbRead<{ purgeJobs: Array<{ key: string; recordIds: string[] | null }> }>(`query { purgeJobs { key recordIds } }`);
    const job = jobs.purgeJobs.find((row) => (row.recordIds ?? []).includes(paymentId));
    expect(job).toBeTruthy();
    await db.dbWrite(`mutation($key: String!, $old: Timestamp!) { purgeJob_updateMany(where: { key: { eq: $key } }, data: { createdAt: $old }) }`, {
      key: job!.key,
      old: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
    });

    await cleanup.setTestingMode(superAdmin, false);
    await expect(cleanup.resumePendingPurgeJobs(superAdmin)).resolves.toBe(0);
    await cleanup.setTestingMode(superAdmin, true);
    await cleanup.purgeReceipt(superAdmin, { paymentId, confirmation: paymentId, reason: "Retry" });
    await cleanup.resumePendingPurgeJobs(superAdmin);
    const after = await db.dbRead<{ payment: { id: string } | null }>(`query($id: UUID!) { payment(id: $id) { id } }`, { id: paymentId });
    expect(after.payment).toBeNull();
    const notes = await cleanup.listPurgeRecords(superAdmin);
    expect(notes.filter((row) => row.recordIds.includes(paymentId))).toHaveLength(1);
    await cleanup.purgeCustomer(superAdmin, { customerId, confirmation: displayName, reason: "Receipt failure cleanup" });
  }, 60_000);
});
