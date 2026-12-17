// @vitest-environment node
// Signed Reservation Agreement PDF upload, version history, legacy backfill and private download.
// Runs against the LOCAL Auth, SQL Connect and Storage emulators.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { testCustomers } from "@/server/testing/sample-customers";
import { call, configureEmulatorEnv, emulatorsUp, sessionCookieFor, storageEmulatorUp, ORIGIN } from "@/server/testing/emulator";

configureEmulatorEnv();
const up = await emulatorsUp();
const storageUp = await storageEmulatorUp();
const { account, addTestAccount } = await import("@/server/testing/sample-accounts");

const PDF_ONE = Buffer.from("%PDF-1.7\n%signed agreement one\n", "latin1");
const PDF_TWO = Buffer.from("%PDF-1.7\n%signed agreement two\n", "latin1");
const PDF_THREE = Buffer.from("%PDF-1.7\n%signed agreement three\n", "latin1");
type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

describe.skipIf(!up || !storageUp)("signed agreement PDFs (emulators)", () => {
  let session: typeof import("@/app/api/v1/session/route");
  let contractsRoute: typeof import("@/app/api/v1/contracts/route");
  let contractSubmit: typeof import("@/app/api/v1/contracts/[id]/submit/route");
  let contractFinalize: typeof import("@/app/api/v1/contracts/[id]/finalize/route");
  let contractDetail: typeof import("@/app/api/v1/contracts/[id]/route");
  let saleApprove: typeof import("@/app/api/v1/sales/[id]/approve/route");
  let recordRoute: typeof import("@/app/api/v1/contracts/[id]/signed-agreement/route");
  let attachRoute: typeof import("@/app/api/v1/contracts/[id]/signed-agreement/attach/route");
  let replaceRoute: typeof import("@/app/api/v1/contracts/[id]/signed-agreement/replace/route");
  let fileRoute: typeof import("@/app/api/v1/contracts/[id]/signed-agreement/[fileId]/route");
  let db: typeof import("@/server/db");
  const cookies: Record<string, string> = {};
  const buyers = testCustomers();
  const contractIds: string[] = [];
  let outsiderCleanup: (() => Promise<void>) | undefined;
  let vipCounter = Math.floor(Math.random() * 90_000) + 10_000;

  const nextVip = () => `991231${String(vipCounter++).padStart(5, "0")}B1C01S`;

  beforeAll(async () => {
    outsiderCleanup = await addTestAccount("outsider");
    session = await import("@/app/api/v1/session/route");
    contractsRoute = await import("@/app/api/v1/contracts/route");
    contractSubmit = await import("@/app/api/v1/contracts/[id]/submit/route");
    contractFinalize = await import("@/app/api/v1/contracts/[id]/finalize/route");
    contractDetail = await import("@/app/api/v1/contracts/[id]/route");
    saleApprove = await import("@/app/api/v1/sales/[id]/approve/route");
    recordRoute = await import("@/app/api/v1/contracts/[id]/signed-agreement/route");
    attachRoute = await import("@/app/api/v1/contracts/[id]/signed-agreement/attach/route");
    replaceRoute = await import("@/app/api/v1/contracts/[id]/signed-agreement/replace/route");
    fileRoute = await import("@/app/api/v1/contracts/[id]/signed-agreement/[fileId]/route");
    db = await import("@/server/db");
    for (const identity of ["sample-admin", "sample-clerk", "test-outsider"]) {
      cookies[identity] = await sessionCookieFor(session.POST, account(identity).email, account(identity).password);
    }
  }, 60_000);

  afterAll(async () => {
    if (contractIds.length) {
      const { deleteSignedAgreementFiles } = await import("@/server/storage");
      const rows = await db.dbRead<{ contracts: Array<{ details: Record<string, unknown> | null }> }>(
        `query($ids: [UUID!]!) { contracts(where: { id: { in: $ids } }) { details } }`, { ids: contractIds });
      for (const row of rows.contracts) await deleteSignedAgreementFiles(row.details);
      await db.dbWrite(`mutation($ids: [UUID!]!) @transaction {
        sale_deleteMany(where: { contract: { id: { in: $ids } } })
        contract_deleteMany(where: { id: { in: $ids } })
      }`, { ids: contractIds });
    }
    await buyers.remove();
    await outsiderCleanup?.();
  });

  async function createApprovedSale() {
    const customer = await buyers.create();
    const admin = { cookie: cookies["sample-admin"] };
    const prepared = await call(contractsRoute.POST as never, {
      path: "/api/v1/contracts", method: "POST", ...admin,
      body: { customerId: customer.id, productCode: "B1", schemeId: "scheme-spot-cash", customerAccepted: true },
    });
    expect(prepared.status, JSON.stringify(prepared.body)).toBe(201);
    const contractId = (prepared.body.contract as Json).id as string;
    contractIds.push(contractId);
    const submitted = await call(contractSubmit.POST as never, { path: "x", method: "POST", params: { id: contractId }, ...admin });
    expect(submitted.status, JSON.stringify(submitted.body)).toBe(200);
    const saleId = (submitted.body.sale as Json).id as string;
    expect((await call(saleApprove.POST as never, { path: "x", method: "POST", params: { id: saleId }, ...admin })).status).toBe(200);
    await db.dbWrite(`mutation($id: UUID!, $vip: String!) { contract_updateMany(where: { id: { eq: $id } }, data: { vipNumber: $vip }) }`, { id: contractId, vip: nextVip() });
    return contractId;
  }

  async function upload(mode: "record" | "attach" | "replace", id: string, options: { cookie?: string | null; bytes?: Buffer; key?: string | null; name?: string; reason?: string } = {}) {
    const bytes = options.bytes ?? PDF_ONE;
    const form = new FormData();
    const copy = new Uint8Array(bytes.length);
    copy.set(bytes);
    form.append("file", new Blob([copy], { type: "application/pdf" }), options.name ?? "signed-ra.pdf");
    if (options.reason !== undefined) form.append("reason", options.reason);
    const headers: Record<string, string> = { origin: ORIGIN };
    if (options.cookie !== null) headers.cookie = `afhomes_session=${options.cookie ?? cookies["sample-admin"]}`;
    if (options.key !== null) headers["idempotency-key"] = options.key ?? `signed-${mode}-${Date.now()}-${Math.random()}`;
    const route = mode === "record" ? recordRoute : mode === "attach" ? attachRoute : replaceRoute;
    const response = await route.POST(new NextRequest(`${ORIGIN}/api/v1/contracts/${id}/signed-agreement${mode === "record" ? "" : `/${mode}`}`, { method: "POST", headers, body: form }), { params: Promise.resolve({ id }) });
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) as Json : null };
  }

  async function fetchFile(cookie: string | null, id: string, fileId: string) {
    const headers: Record<string, string> = {};
    if (cookie) headers.cookie = `afhomes_session=${cookie}`;
    const response = await fileRoute.GET(new NextRequest(`${ORIGIN}/api/v1/contracts/${id}/signed-agreement/${fileId}`, { headers }), { params: Promise.resolve({ id, fileId }) });
    return { status: response.status, type: response.headers.get("content-type"), bytes: Buffer.from(await response.arrayBuffer()) };
  }

  async function detail(id: string) {
    const response = await call(contractDetail.GET as never, { path: `/api/v1/contracts/${id}`, params: { id }, cookie: cookies["sample-admin"] });
    return { status: response.status, contract: response.body.contract as Json };
  }

  it("records the signed agreement with its PDF, serves it privately, and keeps it after finalization", async () => {
    const id = await createApprovedSale();

    const wrongType = await upload("record", id, { bytes: Buffer.from("not a pdf"), name: "notes.pdf" });
    expect(wrongType.status).toBe(422);
    expect(wrongType.body?.error.code).toBe("validation_failed");
    const empty = await upload("record", id, { bytes: Buffer.alloc(0) });
    expect(empty.status).toBe(422);

    const saved = await upload("record", id, { bytes: PDF_ONE, name: "signed-ra.pdf" });
    expect(saved.status, JSON.stringify(saved.body)).toBe(201);
    expect(JSON.stringify(saved.body)).not.toContain("storagePath");
    expect(saved.body?.contract.signedAgreementRecordedDate).toBeTruthy();

    const read = await detail(id);
    expect(read.status).toBe(200);
    const files = read.contract.signedAgreementFiles as Json[];
    expect(files).toHaveLength(1);
    expect(files[0]).toMatchObject({ fileName: "signed-ra.pdf", version: 1, reason: null, contentType: "application/pdf", uploadedByName: "Antonio Sample Reyes" });
    expect(files[0].storagePath).toBeUndefined();
    expect(files[0].url).toBe(`/api/v1/contracts/${id}/signed-agreement/${files[0].fileId}`);

    const myFile = await fetchFile(cookies["sample-admin"], id, files[0].fileId as string);
    expect(myFile.status).toBe(200);
    expect(myFile.type).toBe("application/pdf");
    expect(myFile.bytes.equals(PDF_ONE)).toBe(true);

    expect((await fetchFile(cookies["test-outsider"], id, files[0].fileId as string)).status).toBe(404);
    expect((await fetchFile(null, id, files[0].fileId as string)).status).toBe(401);

    const denied = await upload("replace", id, { cookie: cookies["sample-clerk"], bytes: PDF_TWO, reason: "No approval right" });
    expect(denied.status).toBe(403);

    const finalized = await call(contractFinalize.POST as never, { path: "x", method: "POST", params: { id }, cookie: cookies["sample-admin"] });
    expect(finalized.status, JSON.stringify(finalized.body)).toBe(200);
    const afterFinalize = await detail(id);
    expect(afterFinalize.contract.signedAgreementFiles).toHaveLength(1);
    expect(afterFinalize.contract.signedAgreementFiles[0].fileId).toBe(files[0].fileId);
    expect((await fetchFile(cookies["sample-admin"], id, files[0].fileId as string)).status).toBe(200);
  }, 60_000);

  it("replaces the signed PDF with a reason, keeps earlier versions and audits both uploads", async () => {
    const id = await createApprovedSale();
    const first = await upload("record", id, { bytes: PDF_ONE });
    expect(first.status).toBe(201);
    const firstFile = ((await detail(id)).contract.signedAgreementFiles as Json[])[0];

    const noReason = await upload("replace", id, { bytes: PDF_TWO });
    expect(noReason.status).toBe(422);

    const replaced = await upload("replace", id, { bytes: PDF_TWO, name: "signed-ra-v2.pdf", reason: "Corrected customer middle name" });
    expect(replaced.status, JSON.stringify(replaced.body)).toBe(201);
    const files = (await detail(id)).contract.signedAgreementFiles as Json[];
    expect(files).toHaveLength(2);
    expect(files.map((file) => file.version)).toEqual([1, 2]);
    expect(files[1]).toMatchObject({ fileName: "signed-ra-v2.pdf", reason: "Corrected customer middle name" });
    expect(files[1].fileId).not.toBe(firstFile.fileId);

    expect((await fetchFile(cookies["sample-admin"], id, firstFile.fileId as string)).bytes.equals(PDF_ONE)).toBe(true);
    expect((await fetchFile(cookies["sample-admin"], id, files[1].fileId as string)).bytes.equals(PDF_TWO)).toBe(true);

    const attachAgain = await upload("attach", id, { bytes: PDF_THREE });
    expect(attachAgain.status).toBe(409);
    expect(attachAgain.body?.error.code).toBe("agreement_file_exists");

    const audits = await db.dbRead<{ auditEvents: Array<{ action: string }> }>(
      `query($id: String!) { auditEvents(where: { entityId: { eq: $id } }) { action } }`, { id });
    const actions = audits.auditEvents.map((event) => event.action);
    expect(actions).toContain("CONTRACT_RA_RECORDED");
    expect(actions).toContain("CONTRACT_RA_FILE_REPLACED");
  }, 60_000);

  it("backfills a legacy recorded contract without changing its recorded date", async () => {
    const id = await createApprovedSale();
    await db.dbWrite(`mutation($id: UUID!, $date: Date!) { contract_updateMany(where: { id: { eq: $id } }, data: { signedAgreementRecordedDate: $date }) }`, { id, date: "2026-11-15" });

    const recordAgain = await upload("record", id, { bytes: PDF_ONE });
    expect(recordAgain.status).toBe(409);
    expect(recordAgain.body?.error.code).toBe("agreement_file_missing");

    const attached = await upload("attach", id, { bytes: PDF_ONE, name: "legacy-signed.pdf" });
    expect(attached.status, JSON.stringify(attached.body)).toBe(201);
    const read = await detail(id);
    expect(read.contract.signedAgreementRecordedDate).toBe("2026-11-15");
    expect(read.contract.signedAgreementFiles).toHaveLength(1);
    expect(read.contract.signedAgreementFiles[0]).toMatchObject({ fileName: "legacy-signed.pdf", version: 1 });

    // Older uploads stored a hyphenated UUID fileId in metadata; downloads must still resolve and stream them.
    const stored = await db.dbRead<{ contract: { details: Json | null } | null }>(`query($id: UUID!) { contract(id: $id) { details } }`, { id });
    const legacyFiles = stored.contract?.details?.signedAgreementFiles as Json[];
    const bareId = legacyFiles[0].fileId as string;
    const hyphenatedId = `${bareId.slice(0, 8)}-${bareId.slice(8, 12)}-${bareId.slice(12, 16)}-${bareId.slice(16, 20)}-${bareId.slice(20)}`;
    legacyFiles[0].fileId = hyphenatedId;
    await db.dbWrite(`mutation($id: UUID!, $details: Any!) { contract_updateMany(where: { id: { eq: $id } }, data: { details: $details }) }`, { id, details: stored.contract?.details });
    const legacyRead = await detail(id);
    expect(legacyRead.contract.signedAgreementFiles[0].fileId).toBe(hyphenatedId);
    const legacyFile = await fetchFile(cookies["sample-admin"], id, hyphenatedId);
    expect(legacyFile.status).toBe(200);
    expect(legacyFile.bytes.equals(PDF_ONE)).toBe(true);

    const secondAttach = await upload("attach", id, { bytes: PDF_TWO });
    expect(secondAttach.status).toBe(409);
    expect(secondAttach.body?.error.code).toBe("agreement_file_exists");

    const replaced = await upload("replace", id, { bytes: PDF_TWO, reason: "Clearer scan" });
    expect(replaced.status).toBe(201);
    const afterReplace = await detail(id);
    expect(afterReplace.contract.signedAgreementRecordedDate).toBe("2026-11-15");
    expect((afterReplace.contract.signedAgreementFiles as Json[]).map((file) => file.version)).toEqual([1, 2]);
  }, 60_000);
});
