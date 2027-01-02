import { describe, expect, it } from "vitest";
import { duplicateText, findDuplicates, type DuplicateFields } from "./duplicates";
import type { Customer } from "./types";

const saved = (id: string, fields: DuplicateFields, status: Customer["status"] = "approved") => ({ id, displayName: `Customer ${id}`, status, ...fields }) as Customer;
const reasons = (typed: DuplicateFields, other: DuplicateFields) => findDuplicates(typed, [saved("a", other)]).items[0]?.reasons;

describe("possible duplicate customers", () => {
  it("names each matching detail, however it was typed", () => {
    expect(reasons({ mobileNumber: "+63 917 123 4567" }, { mobileNumber: "09171234567" })).toEqual(["same mobile number"]);
    expect(reasons({ email: " Ana@Mail.com " }, { email: "ana@mail.com" })).toEqual(["same email"]);
    expect(reasons({ governmentIdType: "Passport", governmentIdNumber: "p-1234 a" }, { governmentIdType: "Passport", governmentIdNumber: "P1234A" })).toEqual(["same government ID"]);
    expect(reasons({ firstName: "José", lastName: "Peña", dateOfBirth: "1980-01-02" }, { firstName: "jose", lastName: "PENA", dateOfBirth: "1980-01-02" })).toEqual(["same name and birth date"]);
  });
  it("never matches on a name alone, on blanks or on another kind of ID", () => {
    expect(reasons({ firstName: "Ana", lastName: "Cruz" }, { firstName: "Ana", lastName: "Cruz" })).toBeUndefined();
    expect(reasons({ mobileNumber: "", email: null }, { mobileNumber: "", email: null })).toBeUndefined();
    expect(reasons({ governmentIdType: "Passport", governmentIdNumber: "123" }, { governmentIdType: "TIN ID", governmentIdNumber: "123" })).toBeUndefined();
  });
  it("leaves out drafts and the customer itself, and keeps rejected ones", () => {
    const email = { email: "a@b.co" };
    const list = [saved("self", email), saved("draft", email, "draft"), saved("old", email, "rejected")];
    expect(findDuplicates(email, list, "self").items.map((item) => item.id)).toEqual(["old"]);
  });
  it("puts the closest first and stops at ten", () => {
    const list = [...Array.from({ length: 11 }, (_, i) => saved(String(i), { email: "a@b.co" })), saved("z", { email: "a@b.co", mobileNumber: "09171234567" })];
    const result = findDuplicates({ email: "a@b.co", mobileNumber: "09171234567" }, list);
    expect(result.items[0].id).toBe("z");
    expect([result.items.length, result.more]).toEqual([10, 2]);
    expect(duplicateText(result)).toContain("9 more.");
    expect(duplicateText({ items: [], more: 0 })).toBeUndefined();
  });
});
