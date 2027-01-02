// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { attachCustomerIdentityImage, attachPaymentEvidence, attachStaffAvatar, deleteCustomerIdentityFile, deletePaymentEvidenceFile, deleteStaffAvatar, downloadCustomerIdentityImage, downloadPaymentEvidence, downloadStaffAvatar, mergeStaffProfile } from "./storage";
import { ApiError } from "@/server/api/errors";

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

const as = (role: string, memberId: string | null = null) => ({
  userId: "test-user", identity: { id: "test-user", displayName: "Test", status: "active", roles: [role], memberId },
}) as unknown as Parameters<typeof attachPaymentEvidence>[0];
const actor = as("clerk");
const contract = { id: "test-contract", collectionVersion: 3, sellerMember: { id: "seller-1" } };
const pdf = Buffer.from("%PDF-1.7");
const old = { fileId: "old", storagePath: "payments/test-payment/old.pdf", contentType: "application/pdf" };
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=", "base64");

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("FIREBASE_PROJECT_ID", "afhomes-platform");
  vi.stubEnv("FIREBASE_AUTH_EMULATOR_HOST", undefined);
  vi.stubEnv("DATA_CONNECT_EMULATOR_HOST", undefined);
  vi.stubEnv("FIREBASE_STORAGE_EMULATOR_HOST", undefined);
  mocks.read.mockResolvedValue({ payment: { status: "submitted", details: {}, contract } });
});

afterEach(() => vi.unstubAllEnvs());

describe("private receipt storage", () => {
  it("writes to the private bucket, keeps the path server-side, and downloads the stored bytes", async () => {
    const save = vi.fn();
    mocks.firebaseFile.mockReturnValue({ save, download: async () => [pdf] });
    const uploaded = await attachPaymentEvidence(actor, "test-payment", pdf, "receipt.pdf");
    const path = `payments/test-payment/${uploaded.fileId}.pdf`;
    expect(mocks.firebaseFile).toHaveBeenCalledWith(path);
    expect(save).toHaveBeenCalledWith(pdf, expect.objectContaining({ contentType: "application/pdf" }));
    const details = mocks.transact.mock.calls[0][1].variables.details;
    expect(details.evidence).toMatchObject({ storagePath: path });
    expect(uploaded).not.toHaveProperty("storagePath");
    mocks.read.mockResolvedValue({ payment: { details } });
    expect((await downloadPaymentEvidence("test-payment", uploaded.fileId)).bytes).toEqual(pdf);
  });

  it("keeps every replaced file, notes it in the receipt history, and removes them all on a permanent delete", async () => {
    const remove = vi.fn();
    mocks.read.mockResolvedValue({ payment: { status: "returned", details: { history: [{ event: "first" }], evidence: old }, contract } });
    mocks.firebaseFile.mockReturnValue({ save: vi.fn(), delete: remove });
    const second = await attachPaymentEvidence(actor, "test-payment", pdf, "second.pdf");
    const afterSecond = mocks.transact.mock.calls[0][1].variables.details;
    mocks.read.mockResolvedValue({ payment: { status: "submitted", details: afterSecond, contract } });
    await attachPaymentEvidence(actor, "test-payment", png, "third.png");
    const details = mocks.transact.mock.calls[1][1].variables.details;
    expect(details.evidence.earlier.map((file: { fileId: string }) => file.fileId)).toEqual([old.fileId, second.fileId]);
    expect(details.evidence.earlier[1]).not.toHaveProperty("earlier");
    expect(details.history).toEqual([{ event: "first" }, ...Array(2).fill(expect.objectContaining({ event: "PAYMENT_EVIDENCE_UPLOADED", actorId: "test-user" }))]);
    expect(remove).not.toHaveBeenCalled();

    mocks.firebaseFile.mockClear();
    await expect(deletePaymentEvidenceFile(details)).resolves.toBe(true);
    expect(mocks.firebaseFile.mock.calls.flat().sort()).toEqual([details.evidence, ...details.evidence.earlier].map((file) => file.storagePath).sort());
    remove.mockRejectedValue(new Error("storage is down"));
    await expect(deletePaymentEvidenceFile(details)).resolves.toBe(false);
  });

  it("accepts a file only from people who enter receipts and from the closing seller", async () => {
    mocks.firebaseFile.mockReturnValue({ save: vi.fn() });
    for (const allowed of [as("clerk"), as("admin"), as("super_admin"), as("ost", "seller-1")]) {
      await expect(attachPaymentEvidence(allowed, "test-payment", pdf, null)).resolves.toBeTruthy();
    }
    mocks.firebaseFile.mockClear();
    for (const refused of [as("sm", "manager-1"), as("svd", "director-1"), as("ost"), as("finance")]) {
      await expect(attachPaymentEvidence(refused, "test-payment", pdf, null)).rejects.toMatchObject({ status: 403 });
    }
    expect(mocks.firebaseFile).not.toHaveBeenCalled();
  });

  it("refuses a file for everyone once the receipt is decided", async () => {
    for (const status of ["verified", "rejected"]) {
      mocks.read.mockResolvedValue({ payment: { status, details: { evidence: old }, contract } });
      for (const person of [as("super_admin"), as("ost", "seller-1")]) {
        await expect(attachPaymentEvidence(person, "test-payment", pdf, null)).rejects.toMatchObject({ status: 409, code: "proof_locked" });
      }
    }
    expect(mocks.firebaseFile).not.toHaveBeenCalled();
  });

  it("reads the receipt again when another change is saved at the same moment", async () => {
    const remove = vi.fn();
    mocks.firebaseFile.mockReturnValue({ save: vi.fn(), delete: remove });
    const stale = new ApiError(409, "retry", "stale");
    const other = { ...old, fileId: "other", storagePath: "payments/test-payment/other.pdf" };
    mocks.transact.mockRejectedValueOnce(stale);
    mocks.read.mockResolvedValueOnce({ payment: { status: "submitted", details: {}, contract } })
      .mockResolvedValueOnce({ payment: { status: "submitted", details: { evidence: other }, contract: { ...contract, collectionVersion: 4 } } });
    await attachPaymentEvidence(actor, "test-payment", pdf, null);
    expect(mocks.transact.mock.calls[1][1].variables).toMatchObject({ version: 4, details: { evidence: { earlier: [other] } } });

    // Finance approved it in between: the new file is refused and cleaned up.
    mocks.transact.mockRejectedValueOnce(stale);
    mocks.read.mockResolvedValueOnce({ payment: { status: "submitted", details: {}, contract } })
      .mockResolvedValueOnce({ payment: { status: "verified", details: {}, contract } });
    await expect(attachPaymentEvidence(actor, "test-payment", pdf, null)).rejects.toMatchObject({ code: "proof_locked" });
    expect(remove).toHaveBeenCalledOnce();
  });

  it("cleans the new upload after a failed database save without deleting the previous file", async () => {
    const save = vi.fn();
    const remove = vi.fn();
    mocks.read.mockResolvedValue({ payment: { status: "submitted", details: { evidence: old }, contract } });
    mocks.firebaseFile.mockReturnValue({ save, delete: remove });
    mocks.transact.mockRejectedValue(new Error("database write failed"));
    await expect(attachPaymentEvidence(actor, "test-payment", pdf, null)).rejects.toThrow("database write failed");
    expect(remove).toHaveBeenCalledOnce();
    expect(mocks.firebaseFile).not.toHaveBeenCalledWith(old.storagePath);
  });

  it("rejects unsupported and oversized files before touching storage", async () => {
    await expect(attachPaymentEvidence(actor, "test-payment", Buffer.from("not a receipt"), null)).rejects.toMatchObject({ status: 422 });
    await expect(attachPaymentEvidence(actor, "test-payment", Buffer.alloc(10 * 1024 * 1024 + 1), null)).rejects.toMatchObject({ status: 413 });
    expect(mocks.firebaseFile).not.toHaveBeenCalled();
  });

  it("does not retrieve an old file after its reference has been replaced", async () => {
    mocks.read.mockResolvedValue({ payment: { details: { evidence: { ...old, fileId: "current" } } } });
    await expect(downloadPaymentEvidence("test-payment", old.fileId)).rejects.toMatchObject({ status: 404 });
    expect(mocks.firebaseFile).not.toHaveBeenCalled();
  });
});

describe("private staff avatar storage", () => {
  it("accepts an avatar at the 10 MB limit and rejects one byte more", async () => {
    const save = vi.fn();
    mocks.read.mockResolvedValue({ staffMember: { profile: null } });
    mocks.firebaseFile.mockReturnValue({ save });
    const atLimit = Buffer.concat([png, Buffer.alloc(10 * 1024 * 1024 - png.length)]);
    await expect(attachStaffAvatar(actor, "s1", null, atLimit, "photo.png")).resolves.toMatchObject({ avatarUrl: expect.stringContaining("/api/v1/staff/s1/avatar/") });
    await expect(attachStaffAvatar(actor, "s1", null, Buffer.alloc(10 * 1024 * 1024 + 1), "photo.png")).rejects.toMatchObject({ status: 413 });
    expect(save).toHaveBeenCalledOnce();
  });

  it("stores an avatar in the private bucket and keeps it readable and removable after saving name fields", async () => {
    const save = vi.fn();
    const remove = vi.fn().mockResolvedValue(undefined);
    mocks.read.mockResolvedValue({ staffMember: { profile: { firstName: "Ana" } } });
    mocks.firebaseFile.mockReturnValue({ save, download: async () => [png], delete: remove });
    const uploaded = await attachStaffAvatar(actor, "s1", null, png, "photo.png");
    const fileId = uploaded.avatarUrl.split("/").at(-1)!;
    const path = `staff/s1/avatar/${fileId}.png`;
    expect(mocks.firebaseFile).toHaveBeenCalledWith(path);
    expect(uploaded).toEqual({ avatarUrl: `/api/v1/staff/s1/avatar/${fileId}` });
    const stored = mocks.transact.mock.calls[0][1].variables.profile;
    const updated = mergeStaffProfile(stored, { middleName: "Santos", suffix: "Jr." }, uploaded.avatarUrl);
    expect(updated).toMatchObject({ middleName: "Santos", suffix: "Jr.", avatarFile: { storagePath: path } });
    expect((await downloadStaffAvatar("s1", updated, fileId)).bytes).toEqual(png);
    await deleteStaffAvatar(updated);
    expect(remove).toHaveBeenCalledOnce();
  });

  it("reports a missing avatar object as not found", async () => {
    const profile = { avatarFile: { fileId: "missing", storagePath: "staff/s1/avatar/missing.png" } };
    mocks.firebaseFile.mockReturnValue({ download: async () => { throw Object.assign(new Error("No such object"), { code: 404 }); } });
    await expect(downloadStaffAvatar("s1", profile, "missing")).rejects.toMatchObject({ status: 404 });
  });
});

describe("private customer identity storage", () => {
  it("stores an ID image in the private bucket and keeps it readable and removable", async () => {
    const save = vi.fn();
    const remove = vi.fn().mockResolvedValue(undefined);
    mocks.firebaseFile.mockReturnValue({ save, download: async () => [png], delete: remove });
    const uploaded = await attachCustomerIdentityImage(actor, "c1", null, png, "id.png");
    const path = `customers/c1/identity/${uploaded.fileId}.png`;
    expect(mocks.firebaseFile).toHaveBeenCalledWith(path);
    expect(save).toHaveBeenCalledWith(png, expect.objectContaining({ contentType: "image/png" }));
    const profile = mocks.transact.mock.calls[0][1].variables.profile;
    expect(profile.identityFile).toMatchObject({ storagePath: path });
    expect(uploaded).not.toHaveProperty("storagePath");
    expect((await downloadCustomerIdentityImage("c1", profile, uploaded.fileId)).bytes).toEqual(png);
    await deleteCustomerIdentityFile(profile);
    expect(remove).toHaveBeenCalledOnce();
  });

  it("reports a missing ID image object as not found", async () => {
    const profile = { identityFile: { fileId: "missing", storagePath: "customers/c1/identity/missing.png" } };
    mocks.firebaseFile.mockReturnValue({ download: async () => { throw Object.assign(new Error("No such object"), { code: 404 }); } });
    await expect(downloadCustomerIdentityImage("c1", profile, "missing")).rejects.toMatchObject({ status: 404 });
  });
});
