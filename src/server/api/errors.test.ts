// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { errorResponse } from "./errors";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("errorResponse", () => {
  it("reports an exhausted SQL Connect day as a clear 503 instead of a generic 500", async () => {
    const quota = Object.assign(new Error("Quota exceeded for quota metric 'Daily Free Data Requests plus Connection Minutes'"), {
      httpResponse: { status: 429 },
    });
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const response = errorResponse(quota);
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.error.code).toBe("service_busy");
    expect(body.error.message).toBe("The service reached its daily limit. Try again later.");
    expect(body.error.correlationId).toEqual(expect.any(String));
    expect(log).toHaveBeenCalledWith(expect.stringContaining("daily quota exceeded"), expect.stringContaining("Quota exceeded"));
  });

  it("recognizes the same quota status when the Admin SDK nests it under the cause", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const quota = Object.assign(new Error("Quota exceeded"), { cause: { response: { status: 429 } } });

    const response = errorResponse(quota);

    expect(response.status).toBe(503);
    expect((await response.json()).error.code).toBe("service_busy");
  });

  it("keeps an unknown failure as a safe 500 without exposing its internal message", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const response = errorResponse(new Error("database host and credentials detail"));
    const body = await response.json();

    expect(response.status).toBe(500);
    expect(body.error.code).toBe("internal_error");
    expect(body.error.message).toBe("Something went wrong. Try again.");
    expect(JSON.stringify(body)).not.toContain("credentials");
    expect(log).toHaveBeenCalledWith(expect.stringContaining("[api "), "Error", "database host and credentials detail");
  });
});
