import { describe, expect, it } from "vitest";
import { shortHistoryNote, selfApprovalNote } from "./self-approval";

describe("self-approval note", () => {
  it("flags the same person who entered the record", () => {
    expect(selfApprovalNote("user-1", "user-1", "submitted this registration")).toBe("Self-approved: the approver also submitted this registration.");
  });

  it("stays empty when a different person approves or the enterer is unknown", () => {
    expect(selfApprovalNote("user-1", "user-2", "submitted this registration")).toBeUndefined();
    expect(selfApprovalNote(null, "user-2", "submitted this registration")).toBeUndefined();
  });
});

describe("history note on screen", () => {
  it("shortens a self-approval note and keeps any other note", () => {
    expect(shortHistoryNote("Self-approved: the approver also submitted or corrected this receipt.")).toBe("Self-approved");
    expect(shortHistoryNote("Wrong amount.")).toBe("Wrong amount.");
  });
});
