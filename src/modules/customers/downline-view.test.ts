import { expect, it } from "vitest";
import { restrictCustomer } from "./rules";
import type { Customer } from "./types";

it("gives a leader the entry date of a downline customer but no contact, ID or address details", () => {
  const customer = {
    id: "c1", displayName: "Rosa Cruz", branchId: "branch-a", ownerMemberId: "mem-1", status: "active", vipPlan: "A3", createdAt: "2026-12-30T02:00:00.000Z",
    email: "rosa@example.test", mobileNumber: "09171234567", governmentIdNumber: "P1234567", dateOfBirth: "1990-01-01",
  } as unknown as Customer;
  expect(restrictCustomer(customer)).toEqual({
    id: "c1", displayName: "Rosa Cruz", branchId: "branch-a", ownerMemberId: "mem-1", status: "active", vipPlan: "A3", createdAt: "2026-12-30T02:00:00.000Z", restricted: true,
  });
});
