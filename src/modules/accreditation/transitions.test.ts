import { describe, expect, it } from "vitest";
import { canRunAccreditationLifecycle } from "./transitions";

describe("accreditation rights lifecycle (owner decisions, 2026-12-08)", () => {
  it("suspends only an accredited record", () => {
    expect(canRunAccreditationLifecycle("active", "suspend")).toEqual({ ok: true });
    expect(canRunAccreditationLifecycle("pending", "suspend").ok).toBe(false);
    expect(canRunAccreditationLifecycle("cancelled", "suspend").ok).toBe(false);
    expect(canRunAccreditationLifecycle("revoked", "suspend").ok).toBe(false);
  });

  it("lifts only a suspended record", () => {
    expect(canRunAccreditationLifecycle("suspended", "lift_suspension")).toEqual({ ok: true });
    expect(canRunAccreditationLifecycle("active", "lift_suspension").ok).toBe(false);
    expect(canRunAccreditationLifecycle("pending", "lift_suspension").ok).toBe(false);
  });

  it("ends only an accredited or suspended record", () => {
    expect(canRunAccreditationLifecycle("active", "end")).toEqual({ ok: true });
    expect(canRunAccreditationLifecycle("suspended", "end")).toEqual({ ok: true });
    expect(canRunAccreditationLifecycle("pending", "end").ok).toBe(false);
    expect(canRunAccreditationLifecycle("cancelled", "end").ok).toBe(false);
    expect(canRunAccreditationLifecycle("revoked", "end").ok).toBe(false);
  });
});
