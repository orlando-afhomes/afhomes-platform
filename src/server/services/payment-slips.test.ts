// @vitest-environment node
// Payment slips a seller sends as proof. Runs against the LOCAL Auth, SQL Connect and Storage emulators.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { configureEmulatorEnv, emulatorsUp, sessionCookieFor, storageEmulatorUp, ORIGIN } from "@/server/testing/emulator";

configureEmulatorEnv();
const ready = (await emulatorsUp()) && (await storageEmulatorUp());
const { account } = await import("@/server/testing/sample-accounts");

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=", "base64");
const PDF = Buffer.from("%PDF-1.7\n%test\n", "latin1");
type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

describe.skipIf(!ready)("payment slips of a customer (emulators)", () => {
  let session: typeof import("@/app/api/v1/session/route");
  let slips: typeof import("@/app/api/v1/customers/[id]/payment-slips/route");
  let slipFile: typeof import("@/app/api/v1/customers/[id]/payment-slips/[slipId]/route");
  let db: typeof import("@/server/db");
  let storage: typeof import("@/server/storage");
  let customers: typeof import("./customers");
  let actorOf: (username: string) => Promise<import("@/server/auth/actor").Actor>;
  const cookies: Record<string, string> = {};
  const created: string[] = [];

  const headersOf = (who: string | null, key?: string): Record<string, string> => ({ origin: ORIGIN, ...(who ? { cookie: `afhomes_session=${cookies[who]}` } : {}), ...(key ? { "idempotency-key": key } : {}) });
  const list = async (who: string | null, id: string) => {
    const response = await slips.GET(new NextRequest(`${ORIGIN}/api/v1/customers/${id}/payment-slips`, { headers: headersOf(who) }), { params: Promise.resolve({ id }) });
    return { status: response.status, body: (await response.json()) as Json };
  };
  const send = async (who: string | null, id: string, bytes: Buffer, name = "slip.png", key = crypto.randomUUID()) => {
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(bytes)], { type: "image/png" }), name);
    const response = await slips.POST(new NextRequest(`${ORIGIN}/api/v1/customers/${id}/payment-slips`, { method: "POST", headers: headersOf(who, key), body: form }), { params: Promise.resolve({ id }) });
    return { status: response.status, body: (await response.json()) as Json };
  };
  const open = async (who: string | null, id: string, slipId: string) => {
    const response = await slipFile.GET(new NextRequest(`${ORIGIN}/api/v1/customers/${id}/payment-slips/${slipId}`, { headers: headersOf(who) }), { params: Promise.resolve({ id, slipId }) });
    return { status: response.status, type: response.headers.get("content-type"), bytes: Buffer.from(await response.arrayBuffer()) };
  };
  const profileOf = async (id: string) => (await db.dbRead<{ customer: { profile: Json } }>(`query($id: UUID!) { customer(id: $id) { profile } }`, { id })).customer.profile;
  /** A draft of the OST's own customer, made the way the seller makes it. */
  const ownCustomer = async () => {
    const draft = await customers.createCustomerDraft(await actorOf("sample-ost"), { displayName: "Slip Buyer", firstName: "Slip", lastName: `Buyer ${crypto.randomUUID().slice(0, 6)}` } as never);
    created.push(draft.id);
    return draft.id;
  };

  beforeAll(async () => {
    session = await import("@/app/api/v1/session/route");
    slips = await import("@/app/api/v1/customers/[id]/payment-slips/route");
    slipFile = await import("@/app/api/v1/customers/[id]/payment-slips/[slipId]/route");
    db = await import("@/server/db");
    storage = await import("@/server/storage");
    customers = await import("./customers");
    const { resolveActorFromSessionCookie } = await import("@/server/auth/actor");
    for (const who of ["sample-ost", "sample-sm", "sample-clerk", "sample-finance", "sample-super-orlando"]) cookies[who] = await sessionCookieFor(session.POST, account(who).email, account(who).password);
    actorOf = async (who) => (await resolveActorFromSessionCookie(cookies[who]))!;
  }, 60_000);
  afterAll(async () => {
    for (const id of created) {
      const row = await db.dbRead<{ customer: { profile: Json } | null }>(`query($id: UUID!) { customer(id: $id) { profile } }`, { id });
      if (!row.customer) continue;
      await storage.deleteCustomerIdentityFiles(row.customer.profile, id);
      await db.dbWrite(`mutation($id: UUID!) { customer_delete(id: $id) }`, { id });
    }
  });

  it("lets the customer's own seller add a slip that the clerk sees and opens, and nobody else", async () => {
    const id = await ownCustomer();
    const before = await profileOf(id);
    const key = crypto.randomUUID();
    const sent = await send("sample-ost", id, PNG, "gcash.png", key);
    expect(sent.status).toBe(201);
    expect((await send("sample-ost", id, PNG, "gcash.png", key)).body).toEqual(sent.body);
    expect((await send("sample-clerk", id, PDF, "deposit.pdf")).body).toMatchObject({ fileName: "deposit.pdf", contentType: "application/pdf" });

    const seen = await list("sample-clerk", id);
    expect(seen.body.canAdd).toBe(true);
    expect(seen.body.items.map((item: Json) => item.fileName)).toEqual(["deposit.pdf", "gcash.png"]);
    expect(JSON.stringify(seen.body)).not.toMatch(/uploaderId|payment-slips\/"|customers\/[^"]*\/payment-slips\/"/);
    expect(await open("sample-clerk", id, sent.body.slipId)).toEqual({ status: 200, type: "image/png", bytes: PNG });
    expect((await open("sample-ost", id, sent.body.slipId)).status).toBe(200);
    expect((await open("sample-clerk", id, crypto.randomUUID())).status).toBe(404);

    // A leader may open the customer page but not the slip; the others may not open the page at all.
    expect((await list("sample-sm", id)).body).toEqual({ items: [], canAdd: false });
    expect((await open("sample-sm", id, sent.body.slipId)).status).toBe(404);
    expect((await send("sample-sm", id, PNG)).status).toBe(403);
    expect((await send("sample-finance", id, PNG)).status).toBe(403);
    expect((await open("sample-finance", id, sent.body.slipId)).status).toBe(403);
    expect((await send(null, id, PNG)).status).toBe(401);
    expect((await open(null, id, sent.body.slipId)).status).toBe(401);

    // The customer is as it was, and each slip has its audit entry without the file's own name, which can hold a name or an amount.
    expect(await profileOf(id)).toEqual(before);
    const audit = await db.dbRead<{ auditEvents: { details: Json }[] }>(`query($id: String!) { auditEvents(where: { entityId: { eq: $id }, action: { eq: "PAYMENT_EVIDENCE_UPLOADED" } }) { details } }`, { id });
    expect(audit.auditEvents.map(({ details }) => details.newValue).sort()).toEqual(["application/pdf", "image/png"]);
  });

  it("refuses a seller on another team's customer and a file that is not a picture or PDF", async () => {
    const draft = await customers.createCustomerDraft(await actorOf("sample-clerk"), { displayName: "Office Buyer", firstName: "Office", lastName: `Buyer ${crypto.randomUUID().slice(0, 6)}` } as never);
    created.push(draft.id);
    expect((await send("sample-ost", draft.id, PNG)).status).toBe(404);
    expect((await list("sample-ost", draft.id)).status).toBe(404);
    expect((await send("sample-clerk", draft.id, Buffer.from("<html>"), "slip.png")).status).toBe(422);
    expect((await list("sample-clerk", draft.id)).body.items).toEqual([]);
  });

  it("takes two slips at the same moment", async () => {
    const id = await ownCustomer();
    expect((await Promise.all([send("sample-ost", id, PNG), send("sample-clerk", id, PDF)])).map((result) => result.status)).toEqual([201, 201]);
  });

  it("stops at ten waiting slips and says what to do next", async () => {
    const id = await ownCustomer();
    for (let index = 0; index < 10; index += 1) expect((await send("sample-ost", id, PNG, `slip-${index}.png`)).status).toBe(201);
    const refused = await send("sample-ost", id, PNG);
    expect(refused.status).toBe(409);
    expect(refused.body.error).toMatchObject({ code: "too_many_slips", message: expect.stringContaining("Ask the Clerk") });
  });

  it("removes the slips when the draft is discarded and when the customer is permanently deleted", async () => {
    const id = await ownCustomer();
    expect((await send("sample-ost", id, PNG)).status).toBe(201);
    await customers.discardCustomerDraft(await actorOf("sample-ost"), id);
    expect(await storage.listPaymentSlips(id)).toEqual([]);

    const purged = await ownCustomer();
    expect((await send("sample-ost", purged, PNG)).status).toBe(201);
    await customers.updateCustomerDraft(await actorOf("sample-ost"), purged, { displayName: "Slip Buyer", firstName: "Changed", lastName: "Buyer" } as never);
    const cleanup = await import("./data-cleanup");
    const superAdmin = await actorOf("sample-super-orlando");
    await cleanup.setTestingMode(superAdmin, true);
    try {
      const { recordLabel } = await cleanup.previewCustomer(superAdmin, purged);
      expect(await cleanup.purgeCustomer(superAdmin, { customerId: purged, confirmation: recordLabel, reason: "Payment slip test" })).toMatchObject({ filesRemoved: 1, failures: [] });
    } finally {
      await cleanup.setTestingMode(superAdmin, false);
    }
    expect(await storage.listPaymentSlips(purged)).toEqual([]);
  }, 30_000);
});
