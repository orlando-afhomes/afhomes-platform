import { describe, expect, it } from "vitest";
import { withFaultCheck } from "@/server/services/common";

describe("staging fault check placement", () => {
  it("joins the existing query block so the mutation has only one", () => {
    const fields = 'payment: payment_updateMany(where: { id: { eq: $id } }, data: { status: "verified" })\nquery @redact { p: payment(id: $id) @check(expr: "response.payment == 1", message: "X") { id } }';
    const result = withFaultCheck(fields);
    expect(result.match(/query @redact/g)).toHaveLength(1);
    expect(result).toContain('message: "STAGING_FAULT"');
    expect(result.indexOf("payment_updateMany")).toBeLessThan(result.indexOf("STAGING_FAULT"));
    expect(result).toContain('message: "X"');
  });

  it("opens its own query block when the mutation has none", () => {
    const result = withFaultCheck("a: thing_insert(data: $d)");
    expect(result.match(/query @redact/g)).toHaveLength(1);
    expect(result.startsWith("a: thing_insert")).toBe(true);
    expect(result).toContain("STAGING_FAULT");
  });
});
