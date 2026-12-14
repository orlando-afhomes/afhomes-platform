// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/server/auth/actor";
import type { DevIdentity, DevRole } from "@/modules/identity/types";
import { assertPayrollEvidence, uploadPayrollEvidence } from "./payroll-evidence";

const mocks = vi.hoisted(() => ({
  save: vi.fn(),
  stat: vi.fn(),
  download: vi.fn(),
  remove: vi.fn(),
  recordAudit: vi.fn(),
}));
vi.mock("@/server/storage", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/server/storage")>(),
  savePayrollEvidence: mocks.save,
  statPayrollEvidence: mocks.stat,
  downloadPayrollEvidence: mocks.download,
  deletePayrollEvidence: mocks.remove,
}));
vi.mock("@/server/audit", () => ({ recordAudit: mocks.recordAudit }));

const identity = (roles: DevRole[]): DevIdentity => ({
  id: "u-staff", displayName: "Staff", roles, memberId: null, branchId: null, status: "active", departmentRoleModuleIds: [],
});
const actorWith = (roles: DevRole[]) => ({ userId: "u-staff", identity: identity(roles) }) as unknown as Actor;

const MONTH = "2026-11";
const MEMBER = "a".repeat(32);
const PROOF = "11111111-2222-4333-8444-555555555555";
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=", "base64");
const meta = { proofId: PROOF, month: MONTH, memberId: MEMBER, uploaderId: "u-staff", fileName: "proof.png", size: png.length, contentType: "image/png", uploadedAt: "2026-12-13T00:00:00.000Z" };

beforeEach(() => {
  vi.resetAllMocks();
  mocks.save.mockResolvedValue(meta);
  mocks.recordAudit.mockResolvedValue(undefined);
});

describe("payroll proof permissions", () => {
  it("lets Finance and the Administrator read proofs, and refuses other roles", async () => {
    mocks.stat.mockResolvedValue(meta);
    await expect(assertPayrollEvidence(actorWith(["finance"]), MONTH, MEMBER, PROOF)).resolves.toMatchObject({ proofId: PROOF });
    await expect(assertPayrollEvidence(actorWith(["admin"]), MONTH, MEMBER, PROOF)).resolves.toMatchObject({ proofId: PROOF });
    for (const role of ["clerk", "sm", "ost", "hr"] as const) {
      await expect(assertPayrollEvidence(actorWith([role]), MONTH, MEMBER, PROOF)).rejects.toMatchObject({ status: 403 });
    }
    expect(mocks.stat).toHaveBeenCalledTimes(2);
  });

  it("refuses to upload for a Finance actor who lacks the payout operation, before touching storage", async () => {
    await expect(uploadPayrollEvidence(actorWith(["clerk"]), MONTH, MEMBER, png, "p.png")).rejects.toMatchObject({ status: 403 });
    expect(mocks.save).not.toHaveBeenCalled();
  });
});

describe("payroll proof binding", () => {
  it("reports a proof as not found when the month, leader or proof id does not match", async () => {
    mocks.stat.mockResolvedValue(null);
    await expect(assertPayrollEvidence(actorWith(["finance"]), "2026-10", MEMBER, PROOF)).rejects.toMatchObject({ status: 404 });
  });

  it("rejects a malformed proof id, month or leader id with a validation error", async () => {
    const finance = actorWith(["finance"]);
    await expect(assertPayrollEvidence(finance, MONTH, MEMBER, "not-a-uuid")).rejects.toMatchObject({ status: 422 });
    await expect(assertPayrollEvidence(finance, "2026-13", MEMBER, PROOF)).rejects.toMatchObject({ status: 422 });
    await expect(assertPayrollEvidence(finance, MONTH, "nope", PROOF)).rejects.toMatchObject({ status: 422 });
    expect(mocks.stat).not.toHaveBeenCalled();
  });

  it("accepts a hyphenated leader id and stores the normalized form", async () => {
    mocks.stat.mockResolvedValue(meta);
    const hyphenated = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    await assertPayrollEvidence(actorWith(["finance"]), MONTH, hyphenated, PROOF);
    expect(mocks.stat).toHaveBeenCalledWith(MONTH, "a".repeat(32), PROOF);
  });
});

describe("payroll proof upload", () => {
  it("stores a new UUID-named proof bound to month, leader and uploader, and audits the upload", async () => {
    const result = await uploadPayrollEvidence(actorWith(["finance"]), MONTH, MEMBER, png, "proof.png");
    const [, , , proofId] = mocks.save.mock.calls[0];
    expect(mocks.save.mock.calls[0].slice(0, 3)).toEqual([expect.objectContaining({ userId: "u-staff" }), MONTH, MEMBER]);
    expect(proofId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(result).not.toHaveProperty("uploaderId");
    expect(result).not.toHaveProperty("memberId");
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "PAYROLL_EVIDENCE_UPLOADED", actorUserId: "u-staff", entityId: MONTH }));
    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it("removes the stored proof when the audit entry cannot be saved", async () => {
    mocks.recordAudit.mockRejectedValue(new Error("audit write failed"));
    await expect(uploadPayrollEvidence(actorWith(["finance"]), MONTH, MEMBER, png, "proof.png")).rejects.toThrow("audit write failed");
    const [, , , proofId] = mocks.save.mock.calls[0];
    expect(mocks.remove).toHaveBeenCalledWith(MONTH, MEMBER, proofId);
  });
});
