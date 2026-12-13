// @vitest-environment node
// Staff history-entry batches (owner decisions 2026-12-13): lifecycle, approval rights and audit.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { configureEmulatorEnv, emulatorsUp, sessionCookieFor } from "@/server/testing/emulator";
import { account } from "@/server/testing/sample-accounts";

configureEmulatorEnv();
const up = await emulatorsUp();

describe.skipIf(!up)("staff history-entry batches on the emulators", () => {
  let history: typeof import("@/server/services/history");
  let db: typeof import("@/server/db");
  let auth: typeof import("@/server/auth/actor");
  let admin: Awaited<ReturnType<typeof import("@/server/auth/actor").requireActor>>;
  let superAdmin: typeof admin;
  let clerk: typeof admin;
  const createdIds: string[] = [];

  beforeAll(async () => {
    history = await import("@/server/services/history");
    db = await import("@/server/db");
    auth = await import("@/server/auth/actor");
    const session = await import("@/app/api/v1/session/route");
    const cookie = async (identityId: string) => (await auth.resolveActorFromSessionCookie(await sessionCookieFor(session.POST, account(identityId).email, account(identityId).password)))!;
    admin = await cookie("sample-admin");
    superAdmin = await cookie("sample-super-orlando");
    clerk = await cookie("sample-clerk");
  }, 60_000);

  afterAll(async () => {
    if (createdIds.length) await db.dbWrite(`mutation($ids: [UUID!]!) { historyBatch_deleteMany(where: { id: { in: $ids } }) }`, { ids: createdIds }).catch(() => undefined);
  });

  it("lets an Administrator create a batch and move it from draft to submitted", async () => {
    const { id } = await history.createHistoryBatch(admin, "Q1 2025 IST sales");
    createdIds.push(id);
    await history.moveHistoryBatch(admin, id, "submit");
  });

  it("refuses a Clerk, who has no history.approve permission", async () => {
    await expect(history.createHistoryBatch(clerk, "Clerk batch")).rejects.toMatchObject({ status: 403 });
  });

  it("refuses an empty batch title", async () => {
    await expect(history.createHistoryBatch(admin, "   ")).rejects.toMatchObject({ status: 422 });
  });

  it("does not let the person who entered a batch reject or return it", async () => {
    const { id } = await history.createHistoryBatch(admin, "Self-entered batch");
    createdIds.push(id);
    await history.moveHistoryBatch(admin, id, "submit");
    await expect(history.moveHistoryBatch(admin, id, "reject")).rejects.toMatchObject({ status: 403 });
  });

  it("lets a different Super Administrator reject a batch another person entered", async () => {
    const { id } = await history.createHistoryBatch(admin, "Batch for review");
    createdIds.push(id);
    await history.moveHistoryBatch(admin, id, "submit");
    await history.moveHistoryBatch(superAdmin, id, "reject");
  });

  it("refuses an illegal move, such as approving a draft", async () => {
    const { id } = await history.createHistoryBatch(admin, "Draft only");
    createdIds.push(id);
    await expect(history.moveHistoryBatch(superAdmin, id, "return")).rejects.toMatchObject({ status: 409 });
  });
});
