// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { attachCustomerIdentityImage, attachPaymentEvidence, attachStaffAvatar, deleteCustomerIdentityFile, deleteStaffAvatar, downloadCustomerIdentityImage, downloadPaymentEvidence, downloadStaffAvatar, mergeStaffProfile } from "./storage";

const mocks = vi.hoisted(() => ({ read: vi.fn(), transact: vi.fn(), firebaseFile: vi.fn() }));
vi.mock("@/server/db", () => ({ dbRead: mocks.read }));
vi.mock("@/server/services/common", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/server/services/common")>(),
  transact: mocks.transact,
}));
vi.mock("firebase-admin/storage", () => ({
  getStorage: () => ({ bucket: () => ({ file: mocks.firebaseFile }) }),
}));
vi.mock("@/server/firebase-admin", () => ({ getAdminApp: () => ({}) }));

const actor = { userId: "test-user" } as Parameters<typeof attachPaymentEvidence>[0];
const pdf = Buffer.from("%PDF-1.7");
const storage = "https://test-project.supabase.co/storage/v1/object";
const bucket = "afhomes-staging-receipts";
const old = { fileId: "old", storagePath: "payments/test-payment/old.pdf", contentType: "application/pdf" };
const fetchStorage = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("AFHOMES_RECEIPT_STORAGE", "supabase");
  vi.stubEnv("FIREBASE_PROJECT_ID", "afhomes-staging");
  vi.stubEnv("FIREBASE_AUTH_EMULATOR_HOST", undefined);
  vi.stubEnv("DATA_CONNECT_EMULATOR_HOST", undefined);
  vi.stubEnv("FIREBASE_STORAGE_EMULATOR_HOST", undefined);
  vi.stubEnv("SUPABASE_URL", "https://test-project.supabase.co");
  vi.stubEnv("SUPABASE_RECEIPT_BUCKET", bucket);
  vi.stubEnv("SUPABASE_SECRET_KEY", "sb_secret_test");
  vi.stubGlobal("fetch", fetchStorage);
  mocks.read.mockResolvedValue({ payment: { details: {}, contract: null } });
  fetchStorage.mockImplementation(async () => new Response(pdf));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("private receipt storage", () => {
  it("uploads through Supabase, records the provider privately, and downloads the stored bytes", async () => {
    const uploaded = await attachPaymentEvidence(actor, "test-payment", pdf, "receipt.pdf");
    const path = `payments/test-payment/${uploaded.fileId}.pdf`;
    expect(fetchStorage).toHaveBeenCalledWith(`${storage}/${bucket}/${path}`, expect.objectContaining({
      method: "POST",
    }));
    const headers = new Headers(fetchStorage.mock.calls[0][1]?.headers);
    expect(headers.get("apikey")).toBe("sb_secret_test");
    expect(headers.get("content-type")).toBe("application/pdf");
    expect(headers.has("authorization")).toBe(false);
    const details = mocks.transact.mock.calls[0][1].variables.details;
    expect(details.evidence).toMatchObject({ storageProvider: "supabase", storagePath: path });
    expect(uploaded).not.toHaveProperty("storageProvider");
    expect(uploaded).not.toHaveProperty("storagePath");
    mocks.read.mockResolvedValue({ payment: { details } });
    expect((await downloadPaymentEvidence("test-payment", uploaded.fileId)).bytes).toEqual(pdf);
    expect(fetchStorage).toHaveBeenLastCalledWith(`${storage}/authenticated/${bucket}/${path}`, expect.objectContaining({ method: "GET" }));
    expect(mocks.firebaseFile).not.toHaveBeenCalled();
  });

  it("keeps an existing Firebase receipt readable with Supabase enabled", async () => {
    mocks.read.mockResolvedValue({ payment: { details: { evidence: old } } });
    mocks.firebaseFile.mockReturnValue({ download: async () => [pdf] });
    expect((await downloadPaymentEvidence("test-payment", old.fileId)).bytes).toEqual(pdf);
    expect(fetchStorage).not.toHaveBeenCalled();
  });

  it("continues to write and replace receipts in Firebase when the pilot is off", async () => {
    vi.stubEnv("AFHOMES_RECEIPT_STORAGE", undefined);
    const save = vi.fn();
    const remove = vi.fn();
    mocks.read.mockResolvedValue({ payment: { details: { evidence: old } } });
    mocks.firebaseFile.mockReturnValue({ save, delete: remove });
    await attachPaymentEvidence(actor, "test-payment", pdf, "receipt.pdf");
    expect(save).toHaveBeenCalledWith(pdf, expect.objectContaining({ contentType: "application/pdf" }));
    expect(mocks.transact.mock.calls[0][1].variables.details.evidence).not.toHaveProperty("storageProvider");
    expect(mocks.firebaseFile).toHaveBeenLastCalledWith(old.storagePath);
    expect(remove).toHaveBeenCalledOnce();
    expect(fetchStorage).not.toHaveBeenCalled();
  });

  it("cleans the new upload after a failed database save without deleting the previous file", async () => {
    mocks.read.mockResolvedValue({ payment: { details: { evidence: { ...old, storageProvider: "supabase" } } } });
    mocks.transact.mockRejectedValue(new Error("database write failed"));
    await expect(attachPaymentEvidence(actor, "test-payment", pdf, null)).rejects.toThrow("database write failed");
    const deleteCall = fetchStorage.mock.calls[1];
    expect(deleteCall[0]).toBe(`${storage}/${bucket}`);
    expect(deleteCall[1]?.method).toBe("DELETE");
    expect(JSON.parse(String(deleteCall[1]?.body)).prefixes).not.toContain(old.storagePath);
  });

  it("deletes the previous object only after the replacement is saved", async () => {
    mocks.read.mockResolvedValue({ payment: { details: { evidence: { ...old, storageProvider: "supabase" } } } });
    await attachPaymentEvidence(actor, "test-payment", pdf, null);
    expect(fetchStorage.mock.calls[1][1]?.method).toBe("DELETE");
    expect(JSON.parse(String(fetchStorage.mock.calls[1][1]?.body))).toEqual({ prefixes: [old.storagePath] });
    expect(mocks.transact.mock.invocationCallOrder[0]).toBeLessThan(fetchStorage.mock.invocationCallOrder[1]);
  });

  it("does not save metadata if Supabase rejects the upload", async () => {
    fetchStorage.mockResolvedValue(new Response("upstream response", { status: 403 }));
    await expect(attachPaymentEvidence(actor, "test-payment", pdf, null)).rejects.toMatchObject({ code: "receipt_storage_unavailable" });
    expect(mocks.transact).not.toHaveBeenCalled();
  });

  it("rejects unsupported and oversized files before contacting Supabase", async () => {
    await expect(attachPaymentEvidence(actor, "test-payment", Buffer.from("not a receipt"), null)).rejects.toMatchObject({ status: 422 });
    await expect(attachPaymentEvidence(actor, "test-payment", Buffer.alloc(10 * 1024 * 1024 + 1), null)).rejects.toMatchObject({ status: 413 });
    expect(fetchStorage).not.toHaveBeenCalled();
  });

  it("does not retrieve an old file after its reference has been replaced", async () => {
    mocks.read.mockResolvedValue({ payment: { details: { evidence: { ...old, fileId: "current", storageProvider: "supabase" } } } });
    await expect(downloadPaymentEvidence("test-payment", old.fileId)).rejects.toMatchObject({ status: 404 });
    expect(fetchStorage).not.toHaveBeenCalled();
  });

  it("refuses to use Supabase outside the hosted staging project", async () => {
    vi.stubEnv("FIREBASE_PROJECT_ID", "demo-afhomes");
    await expect(attachPaymentEvidence(actor, "test-payment", pdf, null)).rejects.toMatchObject({ code: "receipt_storage_unavailable" });
    expect(fetchStorage).not.toHaveBeenCalled();
    expect(mocks.firebaseFile).not.toHaveBeenCalled();
  });
});

describe("private staff avatar storage", () => {
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=", "base64");
  const avatarBucket = "afhomes-staging-avatars";

  it("accepts an avatar at the 10 MB limit and rejects one byte more", async () => {
    mocks.read.mockResolvedValue({ staffMember: { profile: null } });
    fetchStorage.mockImplementation(async () => new Response(png));
    const atLimit = Buffer.concat([png, Buffer.alloc(10 * 1024 * 1024 - png.length)]);
    await expect(attachStaffAvatar(actor, "s1", null, atLimit, "photo.png")).resolves.toMatchObject({ avatarUrl: expect.stringContaining("/api/v1/staff/s1/avatar/") });
    await expect(attachStaffAvatar(actor, "s1", null, Buffer.alloc(10 * 1024 * 1024 + 1), "photo.png")).rejects.toMatchObject({ status: 413 });
    expect(fetchStorage).toHaveBeenCalledOnce();
  });

  it("stores a staging avatar separately from receipts and keeps it readable and removable after saving name fields", async () => {
    mocks.read.mockResolvedValue({ staffMember: { profile: { firstName: "Ana" } } });
    fetchStorage.mockImplementation(async () => new Response(png));
    const uploaded = await attachStaffAvatar(actor, "s1", null, png, "photo.png");
    const fileId = uploaded.avatarUrl.split("/").at(-1)!;
    const path = `staff/s1/avatar/${fileId}.png`;
    expect(fetchStorage).toHaveBeenCalledWith(`${storage}/${avatarBucket}/${path}`, expect.objectContaining({ method: "POST" }));
    expect(uploaded).toEqual({ avatarUrl: `/api/v1/staff/s1/avatar/${fileId}` });
    const stored = mocks.transact.mock.calls[0][1].variables.profile;
    const updated = mergeStaffProfile(stored, { middleName: "Santos", suffix: "Jr." }, uploaded.avatarUrl);
    expect(updated).toMatchObject({ middleName: "Santos", suffix: "Jr.", avatarFile: { storageProvider: "supabase", storagePath: path } });
    expect((await downloadStaffAvatar("s1", updated, fileId)).bytes).toEqual(png);
    expect(fetchStorage).toHaveBeenLastCalledWith(`${storage}/authenticated/${avatarBucket}/${path}`, expect.objectContaining({ method: "GET" }));
    await deleteStaffAvatar(updated);
    expect(fetchStorage).toHaveBeenLastCalledWith(`${storage}/${avatarBucket}`, expect.objectContaining({ method: "DELETE", body: JSON.stringify({ prefixes: [path] }) }));
    expect(mocks.firebaseFile).not.toHaveBeenCalled();
  });

  it("still reads and removes older Firebase avatars in staging", async () => {
    const path = "staff/s1/avatar/legacy.png";
    const profile = { avatarFile: { fileId: "legacy", storagePath: path } };
    const remove = vi.fn().mockResolvedValue(undefined);
    mocks.firebaseFile.mockReturnValue({ download: async () => [png], delete: remove });
    expect((await downloadStaffAvatar("s1", profile, "legacy")).bytes).toEqual(png);
    await deleteStaffAvatar(profile);
    expect(mocks.firebaseFile).toHaveBeenCalledWith(path);
    expect(remove).toHaveBeenCalledOnce();
    expect(fetchStorage).not.toHaveBeenCalled();
  });

  it("reports a missing Supabase avatar as not found", async () => {
    const profile = { avatarFile: { fileId: "missing", storagePath: "staff/s1/avatar/missing.png", storageProvider: "supabase" } };
    fetchStorage.mockResolvedValue(Response.json({ statusCode: "404", error: "not_found" }, { status: 400 }));
    await expect(downloadStaffAvatar("s1", profile, "missing")).rejects.toMatchObject({ status: 404 });
  });
});

describe("private customer identity storage", () => {
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=", "base64");
  const identityBucket = "afhomes-staging-customer-ids";

  it("stores a staging ID image in its own private bucket and keeps it readable and removable", async () => {
    fetchStorage.mockImplementation(async () => new Response(png));
    const uploaded = await attachCustomerIdentityImage(actor, "c1", null, png, "id.png");
    const path = `customers/c1/identity/${uploaded.fileId}.png`;
    expect(fetchStorage).toHaveBeenCalledWith(`${storage}/${identityBucket}/${path}`, expect.objectContaining({ method: "POST" }));
    const headers = new Headers(fetchStorage.mock.calls[0][1]?.headers);
    expect(headers.get("apikey")).toBe("sb_secret_test");
    expect(headers.get("content-type")).toBe("image/png");
    const profile = mocks.transact.mock.calls[0][1].variables.profile;
    expect(profile.identityFile).toMatchObject({ storageProvider: "supabase", storagePath: path });
    expect(uploaded).not.toHaveProperty("storageProvider");
    expect(uploaded).not.toHaveProperty("storagePath");
    expect((await downloadCustomerIdentityImage("c1", profile, uploaded.fileId)).bytes).toEqual(png);
    expect(fetchStorage).toHaveBeenLastCalledWith(`${storage}/authenticated/${identityBucket}/${path}`, expect.objectContaining({ method: "GET" }));
    await deleteCustomerIdentityFile(profile);
    expect(fetchStorage).toHaveBeenLastCalledWith(`${storage}/${identityBucket}`, expect.objectContaining({
      method: "DELETE",
      body: JSON.stringify({ prefixes: [path] }),
    }));
    expect(mocks.firebaseFile).not.toHaveBeenCalled();
  });

  it("still reads and removes an older Firebase ID image in staging", async () => {
    const path = "customers/c1/identity/legacy.png";
    const profile = { identityFile: { fileId: "legacy", storagePath: path } };
    const remove = vi.fn().mockResolvedValue(undefined);
    mocks.firebaseFile.mockReturnValue({ download: async () => [png], delete: remove });
    expect((await downloadCustomerIdentityImage("c1", profile, "legacy")).bytes).toEqual(png);
    await deleteCustomerIdentityFile(profile);
    expect(mocks.firebaseFile).toHaveBeenCalledWith(path);
    expect(remove).toHaveBeenCalledOnce();
    expect(fetchStorage).not.toHaveBeenCalled();
  });

  it("continues to write to Firebase outside staging", async () => {
    vi.stubEnv("FIREBASE_PROJECT_ID", "afhomes-production");
    const save = vi.fn();
    mocks.firebaseFile.mockReturnValue({ save });
    await attachCustomerIdentityImage(actor, "c1", null, png, "id.png");
    expect(save).toHaveBeenCalledWith(png, expect.objectContaining({ contentType: "image/png" }));
    expect(mocks.transact.mock.calls[0][1].variables.profile.identityFile).not.toHaveProperty("storageProvider");
    expect(fetchStorage).not.toHaveBeenCalled();
  });

  it("refuses to save metadata when Supabase rejects the ID image", async () => {
    fetchStorage.mockResolvedValue(new Response("denied", { status: 403 }));
    await expect(attachCustomerIdentityImage(actor, "c1", null, png, "id.png")).rejects.toMatchObject({ code: "identity_storage_unavailable" });
    expect(mocks.transact).not.toHaveBeenCalled();
  });

  it("reports a missing Supabase ID image as not found", async () => {
    const profile = { identityFile: { fileId: "missing", storagePath: "customers/c1/identity/missing.png", storageProvider: "supabase" } };
    fetchStorage.mockResolvedValue(Response.json({ statusCode: "404", error: "not_found" }, { status: 400 }));
    await expect(downloadCustomerIdentityImage("c1", profile, "missing")).rejects.toMatchObject({ status: 404 });
  });
});
