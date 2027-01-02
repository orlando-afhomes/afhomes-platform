// @vitest-environment node
// Receipt evidence upload and private download. Runs against the LOCAL Auth, SQL Connect and Storage emulators.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { testCustomers } from "@/server/testing/sample-customers";
import { manilaToday } from "@/shared/lib/dates";
import { call, configureEmulatorEnv, emulatorsUp, sessionCookieFor, storageEmulatorUp, ORIGIN } from "@/server/testing/emulator";

configureEmulatorEnv();
const up = await emulatorsUp();
const storageUp = await storageEmulatorUp();
const { account, addTestAccount } = await import("@/server/testing/sample-accounts");

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=", "base64");
const PDF = Buffer.from("%PDF-1.7\n%test\n", "latin1");
type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

describe.skipIf(!up || !storageUp)("receipt evidence (emulators)", () => {
  let session: typeof import("@/app/api/v1/session/route");
  let contracts: typeof import("@/app/api/v1/contracts/route");
  let contractSubmit: typeof import("@/app/api/v1/contracts/[id]/submit/route");
  let contractFinalize: typeof import("@/app/api/v1/contracts/[id]/finalize/route");
  let saleApprove: typeof import("@/app/api/v1/sales/[id]/approve/route");
  let payments: typeof import("@/app/api/v1/payments/route");
  let payment: typeof import("@/app/api/v1/payments/[id]/route");
  let evidence: typeof import("@/app/api/v1/payments/[id]/evidence/route");
  let fileRoute: typeof import("@/app/api/v1/payments/[id]/evidence/[fileId]/route");
  let verify: typeof import("@/app/api/v1/payments/[id]/verify/route");
  let db: typeof import("@/server/db");
  const cookies: Record<string, string> = {};
  const buyers = testCustomers();
  const contractIds: string[] = [];
  let target: { id: string };

  const auditCount = async (paymentId: string) =>
    (await db.dbRead<{ auditEvents: Array<{ action: string }> }>(`query($id: String!) { auditEvents(where: { entityId: { eq: $id } }) { action } }`, { id: paymentId })).auditEvents
      .filter((row) => row.action === "PAYMENT_EVIDENCE_UPLOADED").length;

  const upload = async (cookie: string | null, id: string, bytes: Buffer, key: string | null, name = "receipt.png") => {
    const form = new FormData();
    const copy = new Uint8Array(bytes.length);
    copy.set(bytes);
    form.append("file", new Blob([copy], { type: "image/png" }), name);
    const headers: Record<string, string> = { origin: ORIGIN };
    if (cookie) headers.cookie = `afhomes_session=${cookie}`;
    if (key) headers["idempotency-key"] = key;
    const response = await evidence.POST(new NextRequest(`${ORIGIN}/api/v1/payments/${id}/evidence`, { method: "POST", headers, body: form }), { params: Promise.resolve({ id }) });
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : null, headers: response.headers };
  };

  const fetchFile = async (cookie: string | null, id: string, fileId: string) => {
    const headers: Record<string, string> = {};
    if (cookie) headers.cookie = `afhomes_session=${cookie}`;
    const response = await fileRoute.GET(new NextRequest(`${ORIGIN}/api/v1/payments/${id}/evidence/${fileId}`, { headers }), { params: Promise.resolve({ id, fileId }) });
    return { status: response.status, type: response.headers.get("content-type"), bytes: Buffer.from(await response.arrayBuffer()) };
  };

  let removeOutsider: (() => Promise<void>) | undefined;
  afterAll(async () => {
    if (contractIds.length) {
      const { deletePaymentEvidenceFile } = await import("@/server/storage");
      const { payments } = await db.dbRead<{ payments: { details: Record<string, unknown> | null }[] }>(
        `query($ids: [UUID!]!) { payments(where: { contract: { id: { in: $ids } } }) { details } }`, { ids: contractIds });
      for (const row of payments) expect(await deletePaymentEvidenceFile(row.details)).toBe(true);
      await db.dbWrite(`mutation($ids: [UUID!]!) @transaction {
        payment_deleteMany(where: { contract: { id: { in: $ids } } })
        saleAdjustment_deleteMany(where: { sale: { contract: { id: { in: $ids } } } })
        sale_deleteMany(where: { contract: { id: { in: $ids } } })
        contract_deleteMany(where: { id: { in: $ids } })
      }`, { ids: contractIds });
    }
    await buyers.remove();
    await removeOutsider?.();
  });
  beforeAll(async () => {
    removeOutsider = await addTestAccount("outsider");
    session = await import("@/app/api/v1/session/route");
    contracts = await import("@/app/api/v1/contracts/route");
    contractSubmit = await import("@/app/api/v1/contracts/[id]/submit/route");
    contractFinalize = await import("@/app/api/v1/contracts/[id]/finalize/route");
    saleApprove = await import("@/app/api/v1/sales/[id]/approve/route");
    payments = await import("@/app/api/v1/payments/route");
    payment = await import("@/app/api/v1/payments/[id]/route");
    evidence = await import("@/app/api/v1/payments/[id]/evidence/route");
    fileRoute = await import("@/app/api/v1/payments/[id]/evidence/[fileId]/route");
    verify = await import("@/app/api/v1/payments/[id]/verify/route");
    db = await import("@/server/db");
    for (const identity of ["sample-admin", "sample-sm", "sample-ost", "test-outsider"]) {
      cookies[identity] = await sessionCookieFor(session.POST, account(identity).email, account(identity).password);
    }
    target = { id: await createReceipt() };
  }, 60_000);

  it("stores a receipt privately, records one audit entry and serves it only to someone who may see the payment", async () => {
    const before = await auditCount(target.id as string);
    const saved = await upload(cookies["sample-admin"], target.id as string, PNG, `evidence-${Date.now()}`);
    expect(saved.status).toBe(201);
    const fileId = (saved.body as { fileId: string }).fileId;
    expect(fileId).toBeTruthy();

    const file = await fetchFile(cookies["sample-admin"], target.id as string, fileId);
    expect(file.status).toBe(200);
    expect(file.type).toBe("image/png");
    expect(file.bytes.equals(PNG)).toBe(true);

    const detail = await call(payment.GET as never, { path: `/api/v1/payments/${target.id}`, params: { id: target.id as string }, cookie: cookies["sample-admin"] });
    expect((detail.body.payment as Json).evidenceFileDataUrl).toBe(`/api/v1/payments/${target.id}/evidence/${fileId}`);
    expect(await auditCount(target.id as string)).toBe(before + 1);

    // A seller outside the team sees neither the receipt nor its file.
    expect((await fetchFile(cookies["test-outsider"], target.id as string, fileId)).status).toBe(404);
    expect((await fetchFile(null, target.id as string, fileId)).status).toBe(401);
    expect((await upload(cookies["test-outsider"], target.id as string, PNG, `denied-${Date.now()}`)).status).toBe(404);

    const text = await upload(cookies["sample-admin"], target.id as string, Buffer.from("not a receipt"), `text-${Date.now()}`, "receipt.txt");
    expect(text.status).toBe(422);
    expect((await upload(cookies["sample-admin"], target.id as string, PNG, null)).status).toBe(400);
  }, 60_000);

  async function createReceipt() {
    const { id: customerId } = await buyers.create();
    const admin = { cookie: cookies["sample-admin"] };
    const prepared = await call(contracts.POST as never, { path: "/api/v1/contracts", method: "POST", ...admin, body: { customerId, productCode: "B1", schemeId: "scheme-spot-cash", customerAccepted: true } });
    expect(prepared.status).toBe(201);
    const contractId = (prepared.body.contract as Json).id as string;
    contractIds.push(contractId);
    const contractSubmitted = await call(contractSubmit.POST as never, { path: "x", method: "POST", params: { id: contractId }, ...admin });
    expect(contractSubmitted.status).toBe(200);
    const saleId = (contractSubmitted.body.sale as Json).id as string;
    expect((await call(contractFinalize.POST as never, { path: "x", method: "POST", params: { id: contractId }, ...admin })).status).toBe(200);
    expect((await call(saleApprove.POST as never, { path: "x", method: "POST", params: { id: saleId }, ...admin })).status).toBe(200);

    const receipt = await call(payments.POST as never, { path: "/api/v1/payments", method: "POST", ...admin, body: { contractId, purpose: "reservation", amountCentavos: 1_000_000, method: "Cash", paidDate: manilaToday(), evidenceFileName: "receipt.png" } });
    expect(receipt.status, JSON.stringify(receipt.body)).toBe(201);
    const paymentId = (receipt.body.payment as Json).id as string;
    return paymentId;
  }

  it("keeps the receipt file when Finance verifies the payment", async () => {
    const paymentId = await createReceipt();
    const admin = { cookie: cookies["sample-admin"] };
    const saved = await upload(cookies["sample-admin"], paymentId, PNG, `verify-${Date.now()}`);
    expect(saved.status).toBe(201);
    const fileId = (saved.body as { fileId: string }).fileId;

    const decision = await call(verify.POST as never, { method: "POST", path: `/api/v1/payments/${paymentId}/verify`, params: { id: paymentId }, ...admin, body: {} });
    expect(decision.status, JSON.stringify(decision.body)).toBe(200);
    const detail = await call(payment.GET as never, { path: `/api/v1/payments/${paymentId}`, params: { id: paymentId }, ...admin });
    expect((detail.body.payment as Json).status).toBe("verified");
    expect((detail.body.payment as Json).evidenceFileDataUrl).toBe(`/api/v1/payments/${paymentId}/evidence/${fileId}`);
    expect((await fetchFile(cookies["sample-admin"], paymentId, fileId)).status).toBe(200);
  }, 90_000);

  it("lets only the office or the closing seller change an undecided receipt's proof and keeps each earlier file private", async () => {
    const paymentId = await createReceipt();
    const first = (await upload(cookies["sample-admin"], paymentId, PNG, `first-${Date.now()}`)).body as { fileId: string };
    // The manager above the closing seller sees the receipt but may not touch its proof.
    const admin = { cookie: cookies["sample-admin"] };
    const view = (cookie: string) => call(payment.GET as never, { path: `/api/v1/payments/${paymentId}`, params: { id: paymentId }, cookie });
    expect((await view(cookies["sample-sm"])).status).toBe(200);
    expect((await upload(cookies["sample-sm"], paymentId, PDF, `manager-${Date.now()}`, "swap.pdf")).status).toBe(403);
    expect((await upload(cookies["sample-ost"], paymentId, PDF, `seller-${Date.now()}`, "slip.pdf")).status).toBe(201);

    const { payments: [row] } = await db.dbRead<{ payments: { details: Json }[] }>(`query($id: UUID!) { payments(where: { id: { eq: $id } }) { details } }`, { id: paymentId });
    expect(row.details.evidence.earlier.map((file: Json) => file.fileId)).toEqual([first.fileId]);
    const { getStorage } = await import("firebase-admin/storage");
    const { getAdminApp } = await import("@/server/firebase-admin");
    const kept = getStorage(getAdminApp()).bucket(process.env.FIREBASE_STORAGE_BUCKET ?? "demo-afhomes.appspot.com").file(row.details.evidence.earlier[0].storagePath);
    expect((await kept.exists())[0]).toBe(true);
    const shown = await view(cookies["sample-ost"]);
    expect(JSON.stringify(shown.body)).not.toMatch(/storagePath|"earlier"|payments\/[^"]+\.png/);

    expect((await call(verify.POST as never, { method: "POST", path: `/api/v1/payments/${paymentId}/verify`, params: { id: paymentId }, ...admin, body: {} })).status).toBe(200);
    for (const person of ["sample-admin", "sample-ost"]) {
      const late = await upload(cookies[person], paymentId, PNG, `late-${person}-${Date.now()}`);
      expect(late.status).toBe(409);
      expect((late.body as Json).error.code).toBe("proof_locked");
    }
  }, 90_000);

  it("takes new payment slips again once the clerk has entered a receipt", async () => {
    const { uploadPaymentSlip } = await import("@/server/services/payment-slips");
    const { resolveActorFromSessionCookie } = await import("@/server/auth/actor");
    const admin = (await resolveActorFromSessionCookie(cookies["sample-admin"]))!;
    await createReceipt();
    const contractId = contractIds[contractIds.length - 1];
    const { contract } = await db.dbRead<{ contract: { customer: { id: string } } }>(`query($id: UUID!) { contract(id: $id) { customer { id } } }`, { id: contractId });
    const customerId = contract.customer.id;
    try {
      for (let index = 0; index < 10; index += 1) await uploadPaymentSlip(admin, customerId, PNG, "slip.png");
      await expect(uploadPaymentSlip(admin, customerId, PNG, "slip.png")).rejects.toMatchObject({ code: "too_many_slips" });
      const entered = await call(payments.POST as never, { path: "/api/v1/payments", method: "POST", cookie: cookies["sample-admin"], body: { contractId, purpose: "installment", amountCentavos: 500_000, method: "Cash", paidDate: manilaToday() } });
      expect(entered.status, JSON.stringify(entered.body)).toBe(201);
      await expect(uploadPaymentSlip(admin, customerId, PNG, "slip.png")).resolves.toMatchObject({ fileName: "slip.png" });
    } finally {
      const { deleteCustomerIdentityFiles } = await import("@/server/storage");
      expect(await deleteCustomerIdentityFiles(null, customerId)).toMatchObject({ failures: [] });
    }
  }, 90_000);

  it("replays the same key once and refuses the same key with a different file", async () => {
    const id = target.id as string;
    const key = `replay-${Date.now()}`;
    const before = await auditCount(id);
    expect((await upload(cookies["sample-admin"], id, PNG, key)).status).toBe(201);
    const replay = await upload(cookies["sample-admin"], id, PNG, key);
    expect(replay.status).toBe(201);
    expect(replay.headers.get("idempotent-replay")).toBe("true");
    expect(await auditCount(id)).toBe(before + 1);

    const different = await upload(cookies["sample-admin"], id, PDF, key, "receipt.pdf");
    expect(different.status).toBe(409);
    expect((different.body as { error: { code: string } }).error.code).toBe("idempotency_key_reused");
  }, 60_000);
});
