// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/server/api/errors";
import type { Actor } from "@/server/auth/actor";

const scan = vi.fn();
const shutdown = vi.fn();
const requireOperation = vi.fn();
const requireModuleAction = vi.fn();

vi.mock("@/server/ocr", async () => {
  class ImageError extends Error {
    constructor(readonly code: string) { super(code); }
  }
  return { scan: (...args: unknown[]) => scan(...args), shutdown: () => shutdown(), ImageError, LIMIT: 10 * 1024 * 1024 };
});
vi.mock("@/server/auth/authorize", () => ({
  requireOperation: (...args: unknown[]) => requireOperation(...args),
  requireModuleAction: (...args: unknown[]) => requireModuleAction(...args),
}));

const { scanIdPhoto, scanDiagnostics, OCR_PROFILES, OCR_MAX_CONCURRENT, OCR_TIME_LIMIT_MS } = await import("./ocr");
const { ImageError } = await import("@/server/ocr");

const actor = (userId = "user-1") => ({ userId }) as unknown as Actor;
const photo = new Uint8Array([0xff, 0xd8, 0xff]);
const result = { fields: {}, verification: "not_performed", quality: [] };

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
    return "resolved";
  } catch (error) {
    return error instanceof ApiError ? `${error.status} ${error.code}` : String(error);
  }
}

beforeEach(() => {
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  scan.mockReset().mockResolvedValue(result);
  requireOperation.mockReset();
  requireModuleAction.mockReset();
});

describe("scanIdPhoto", () => {
  it("needs the same permission as starting a customer draft", async () => {
    await scanIdPhoto(actor(), photo, "image/jpeg");
    expect(requireOperation).toHaveBeenCalledWith(expect.anything(), "customers.draft");
    expect(requireModuleAction).toHaveBeenCalledWith(expect.anything(), "customers", "create");
  });

  it("reads nothing for a person without that permission", async () => {
    requireOperation.mockImplementation(() => { throw new ApiError(403, "forbidden", "No."); });
    expect(await code(scanIdPhoto(actor(), photo, "image/jpeg"))).toBe("403 forbidden");
    expect(scan).not.toHaveBeenCalled();
  });

  it("reads with all three card profiles and returns the engine result", async () => {
    await expect(scanIdPhoto(actor(), photo, "image/png")).resolves.toBe(result);
    expect(scan).toHaveBeenCalledWith(photo, "image/png", { enabled: OCR_PROFILES });
    expect([...OCR_PROFILES].sort()).toEqual(["ph.drivers_license.front", "ph.national_id.front", "ph.passport"]);
  });

  it("accepts only JPEG and PNG, like the form", async () => {
    expect(await code(scanIdPhoto(actor(), photo, "image/webp"))).toBe("415 unsupported_image");
    expect(await code(scanIdPhoto(actor(), photo, "application/pdf"))).toBe("415 unsupported_image");
    expect(scan).not.toHaveBeenCalled();
  });

  it("refuses an empty or oversized photo", async () => {
    expect(await code(scanIdPhoto(actor(), new Uint8Array(), "image/jpeg"))).toBe("413 image_too_large");
    expect(await code(scanIdPhoto(actor(), new Uint8Array(10 * 1024 * 1024 + 1), "image/jpeg"))).toBe("413 image_too_large");
  });

  it("turns an undecodable photo into a clear 422", async () => {
    scan.mockRejectedValue(new ImageError("image"));
    expect(await code(scanIdPhoto(actor(), photo, "image/jpeg"))).toBe("422 unreadable_image");
  });

  it("gives up on a read that never ends, restarts the reader and lets the person try again", async () => {
    vi.useFakeTimers();
    try {
      shutdown.mockReset().mockResolvedValue(undefined);
      scan.mockImplementationOnce(() => new Promise(() => undefined));
      const stuck = code(scanIdPhoto(actor("stuck"), photo, "image/jpeg"));
      await vi.advanceTimersByTimeAsync(OCR_TIME_LIMIT_MS);
      expect(await stuck).toBe("504 scan_timeout");
      expect(shutdown).toHaveBeenCalledTimes(1);
      await expect(scanIdPhoto(actor("stuck"), photo, "image/jpeg")).resolves.toBe(result);
    } finally {
      vi.useRealTimers();
    }
  });

  it("lets each person read one photo at a time and caps scans across people", async () => {
    const pending: Array<() => void> = [];
    scan.mockImplementation(() => new Promise((resolve) => { pending.push(() => resolve(result)); }));
    const first = scanIdPhoto(actor("a"), photo, "image/jpeg");
    expect(await code(scanIdPhoto(actor("a"), photo, "image/jpeg"))).toBe("429 scan_in_progress");
    const others = Array.from({ length: OCR_MAX_CONCURRENT - 1 }, (_, i) => scanIdPhoto(actor(`b${i}`), photo, "image/jpeg"));
    expect(await code(scanIdPhoto(actor("z"), photo, "image/jpeg"))).toBe("429 scanner_busy");
    pending.forEach((resolve) => resolve());
    await expect(first).resolves.toBe(result);
    await Promise.all(others);
    scan.mockResolvedValue(result);
    await expect(scanIdPhoto(actor("z"), photo, "image/jpeg")).resolves.toBe(result);
  });

  it("frees the person's slot after a failed read", async () => {
    scan.mockRejectedValueOnce(new Error("engine stopped"));
    expect(await code(scanIdPhoto(actor(), photo, "image/jpeg"))).toBe("Error: engine stopped");
    await expect(scanIdPhoto(actor(), photo, "image/jpeg")).resolves.toBe(result);
  });

  it("passes a camera frame's quick probe read through to the reader", async () => {
    await expect(scanIdPhoto(actor(), photo, "image/jpeg", { probe: true })).resolves.toBe(result);
    expect(scan).toHaveBeenCalledWith(photo, "image/jpeg", { enabled: OCR_PROFILES, probe: true });
  });

  it("keeps the full read when no probe is asked for", async () => {
    await scanIdPhoto(actor(), photo, "image/jpeg", {});
    await scanIdPhoto(actor(), photo, "image/jpeg", { probe: false });
    expect(scan).toHaveBeenCalledTimes(2);
    for (const call of scan.mock.calls) expect(call[2]).toStrictEqual({ enabled: OCR_PROFILES });
  });

  it("applies the same permission, photo checks and limits to a probe read", async () => {
    requireOperation.mockImplementationOnce(() => { throw new ApiError(403, "forbidden", "No."); });
    expect(await code(scanIdPhoto(actor(), photo, "image/jpeg", { probe: true }))).toBe("403 forbidden");
    expect(await code(scanIdPhoto(actor(), photo, "image/webp", { probe: true }))).toBe("415 unsupported_image");
    expect(await code(scanIdPhoto(actor(), new Uint8Array(), "image/jpeg", { probe: true }))).toBe("413 image_too_large");
    expect(scan).not.toHaveBeenCalled();

    const pending: Array<() => void> = [];
    scan.mockImplementation(() => new Promise((resolve) => { pending.push(() => resolve(result)); }));
    const first = scanIdPhoto(actor("p"), photo, "image/jpeg", { probe: true });
    expect(await code(scanIdPhoto(actor("p"), photo, "image/jpeg", { probe: true }))).toBe("429 scan_in_progress");
    expect(await code(scanIdPhoto(actor("p"), photo, "image/jpeg"))).toBe("429 scan_in_progress");
    const others = Array.from({ length: OCR_MAX_CONCURRENT - 1 }, (_, i) => scanIdPhoto(actor(`q${i}`), photo, "image/jpeg", { probe: true }));
    expect(await code(scanIdPhoto(actor("z"), photo, "image/jpeg", { probe: true }))).toBe("429 scanner_busy");
    pending.forEach((resolve) => resolve());
    await expect(first).resolves.toBe(result);
    await Promise.all(others);
  });
});

describe("scanDiagnostics", () => {
  it("logs how the read was judged but never a value read from the card", async () => {
    const read = {
      verification: "not_performed", quality: ["blur"], readability: { level: "partial", reasons: ["blur"] }, mode: "labels",
      profile: { id: "ph.lto.drivers_license.front", revision: "1", detected: "partial", enabled: true },
      fields: {
        surname: { value: "SAMPLE", state: "review", reason: "low_confidence" },
        birth_date: { value: "1990-01-02", state: "prefill" },
        id_number: { value: "N01-23-456789", state: "review", reason: "id_number_check" },
      },
    };
    scan.mockResolvedValue(read);
    await scanIdPhoto(actor("logger"), photo, "image/jpeg");
    const line = String(vi.mocked(console.info).mock.calls.at(-1)?.[0]);
    expect(JSON.parse(line)).toMatchObject({ event: "ocr_scan", quality: ["blur"], fields: { surname: "review:low_confidence", birth_date: "prefill" } });
    expect(line).not.toMatch(/SAMPLE|1990|456789/);
    expect(JSON.stringify(scanDiagnostics(read as never, 3, 1))).not.toMatch(/SAMPLE|1990|456789/);
  });

  it("records whether the read was a camera frame's quick probe", async () => {
    await scanIdPhoto(actor(), photo, "image/jpeg", { probe: true });
    expect(JSON.parse(String(vi.mocked(console.info).mock.calls.at(-1)?.[0]))).toMatchObject({ event: "ocr_scan", probe: true });
    await scanIdPhoto(actor(), photo, "image/jpeg");
    expect(JSON.parse(String(vi.mocked(console.info).mock.calls.at(-1)?.[0]))).toMatchObject({ event: "ocr_scan", probe: false });
    expect(scanDiagnostics(result as never, 3, 1)).toMatchObject({ probe: false });
    expect(scanDiagnostics(result as never, 3, 1, true)).toMatchObject({ probe: true });
  });
});
