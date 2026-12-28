import { describe, expect, it } from "vitest";
import { appAccessState, appCodeProblem, hasPortalAccess, normalizeCode, normalizeVipNumber, pinProblem, portalNotice } from "./access";

const VIP = "26121200001B1C01S";

describe("what a member types", () => {
  it("accepts a VIP Number in lower case, with spaces and with dashes", () => {
    for (const typed of [VIP, VIP.toLowerCase(), " 261212 00001 b1 c01 s ", "261212-00001-B1–C01—S"]) expect(normalizeVipNumber(typed)).toBe(VIP);
  });
  it("refuses anything that cannot be a VIP Number", () => {
    for (const typed of ["", "123", `${VIP}1`, "26121200001B1X01S", "26121200001B1C02S", "' OR 1=1"]) expect(normalizeVipNumber(typed)).toBeNull();
  });
  it("reads the 8 digits of a code", () => {
    expect(normalizeCode(" 1234 5678 ")).toBe("12345678");
    expect(normalizeCode("1234-5678")).toBe("12345678");
    for (const typed of ["1234567", "123456789", "1234567a", ""]) expect(normalizeCode(typed)).toBeNull();
  });
});

describe("pinProblem", () => {
  it("needs exactly 6 digits", () => {
    for (const pin of ["", "12345", "1234567", "12a456", " 40718"]) expect(pinProblem(pin)).toBe("format");
  });
  it("refuses repeated digits and runs both ways", () => {
    for (const pin of ["111111", "000000", "123456", "654321", "012345", "567890", "098765"]) expect(pinProblem(pin)).toBe("simple");
  });
  it("refuses the birth date in the three usual orders", () => {
    for (const pin of ["041758", "170458", "580417"]) expect(pinProblem(pin, "1958-04-17")).toBe("birthday");
    expect(pinProblem("041758", "1960-01-02")).toBeNull();
    expect(pinProblem("041758", null)).toBeNull();
    expect(pinProblem("041758")).toBeNull();
  });
  it("refuses the PINs people choose most", () => {
    for (const pin of ["112233", "121212", "123123", "123321", "696969", "159753"]) expect(pinProblem(pin)).toBe("simple");
  });
  it("accepts an ordinary PIN", () => {
    for (const pin of ["407182", "482913", "135790"]) expect(pinProblem(pin, "1958-04-17")).toBeNull();
  });
});

const card = { status: "active" as const, financialHold: false, validityEndDate: "2027-06-30", cardId: VIP, cardClaimDate: "2026-01-01" };

describe("card states", () => {
  it("is expired on the validity end date itself, not the day before", () => {
    expect(portalNotice(card, "2027-06-30")).toBeNull();
    expect(portalNotice(card, "2027-07-01")).toBe("expired");
    expect(portalNotice({ ...card, financialHold: true }, "2027-07-01")).toBe("expired");
  });
  it("names a hold and a suspension", () => {
    expect(portalNotice({ ...card, financialHold: true }, "2027-01-01")).toBe("hold");
    expect(portalNotice({ ...card, status: "suspended" }, "2027-01-01")).toBe("suspended");
    expect(portalNotice({ ...card, status: "expired" }, "2027-01-01")).toBe("expired");
  });
  it("gives no access to a pending or cancelled card", () => {
    expect((["pending", "active", "expired", "cancelled", "suspended"] as const).filter(hasPortalAccess)).toEqual(["active", "expired", "suspended"]);
  });
});

describe("appCodeProblem", () => {
  const day = "2027-01-01";
  it("allows an active, claimed, valid card with no hold", () => expect(appCodeProblem(card, day)).toBeNull());
  it.each([
    ["pending", { status: "pending" as const }], ["cancelled", { status: "cancelled" as const }], ["suspended", { status: "suspended" as const }],
    ["no VIP Number", { cardId: null }], ["not picked up", { cardClaimDate: null }], ["no end date", { validityEndDate: null }],
    ["past its last date", { validityEndDate: "2026-12-31" }], ["on hold", { financialHold: true }], ["replaced", { replaced: true }],
  ])("refuses a card that is %s", (_name, change) => {
    expect(appCodeProblem({ ...card, ...change }, day)).toEqual(expect.any(String));
  });
});

describe("what staff see of the app access", () => {
  const now = Date.parse("2026-12-27T00:00:00.000Z");
  const later = "2026-12-28T00:00:00.000Z";
  const given = { hasCode: true, codeExpiresAt: later, codeUsedAt: null, codeAttempts: 0, hasPin: false, failedAttempts: 0, openedAt: null };
  const open = { ...given, hasCode: false, codeUsedAt: "2026-12-26T00:00:00.000Z", hasPin: true, openedAt: "2026-12-26T00:00:00.000Z" };

  it("names every state", () => {
    expect(appAccessState(null, now).state).toBe("none");
    expect(appAccessState({ ...given, hasCode: false, codeExpiresAt: null }, now).state).toBe("none");
    expect(appAccessState(given, now)).toEqual({ state: "code_given", codeExpiresAt: later, openedAt: null });
    expect(appAccessState({ ...given, codeExpiresAt: "2026-12-27T00:00:00.000Z" }, now).state).toBe("code_expired");
    expect(appAccessState({ ...given, codeAttempts: 5 }, now).state).toBe("locked");
    expect(appAccessState({ ...open, failedAttempts: 4 }, now)).toEqual({ state: "open", codeExpiresAt: null, openedAt: open.openedAt });
    expect(appAccessState({ ...open, failedAttempts: 5 }, now).state).toBe("locked");
  });
});
