import { describe, expect, it } from "vitest";
import { buildVipNumber, nextVipSequence, vipNumberIssueDate } from "@/modules/membership/rules";

const issue = (date: string, issued: string[]) => {
  const number = buildVipNumber(date, nextVipSequence(issued, date), "B1", "C01", "S");
  issued.push(number);
  return number;
};

describe("VIP Number monthly sequence (doc 06 section 6.1)", () => {
  it("starts at 00001 in a month with no numbers", () => {
    expect(nextVipSequence([], "2026-12-01")).toBe(1);
  });

  it("continues across two days of the same Manila month", () => {
    const issued: string[] = [];
    expect(issue("2026-12-01", issued)).toBe("26120100001B1C01S");
    expect(issue("2026-12-01", issued)).toBe("26120100002B1C01S");
    expect(issue("2026-12-02", issued)).toBe("26120200003B1C01S");
    expect(issue("2026-12-15", issued)).toBe("26121500004B1C01S");
  });

  it("restarts at 00001 only when the next month starts", () => {
    const issued: string[] = [];
    issue("2026-12-30", issued);
    issue("2026-12-31", issued);
    expect(issue("2027-01-01", issued)).toBe("27010100001B1C01S");
    expect(issue("2027-01-02", issued)).toBe("27010200002B1C01S");
  });

  it("ignores numbers from other months and the same sequence from another year", () => {
    expect(nextVipSequence(["26110100009B1C01S", "25120100050B1C01S"], "2026-12-05")).toBe(1);
  });

  it("decodes the issuance date from a valid VIP Number", () => {
    expect(vipNumberIssueDate("26120100001B1C01S")).toBe("2026-12-01");
    expect(vipNumberIssueDate("26123000001G1T04N")).toBe("2026-12-30");
    expect(vipNumberIssueDate("not-a-vip-number")).toBeNull();
    expect(vipNumberIssueDate("26130100001B1C01S")).toBeNull();
    expect(vipNumberIssueDate(null)).toBeNull();
  });
});
