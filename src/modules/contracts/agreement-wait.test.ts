import { expect, it } from "vitest";
import { endsWithin } from "@/modules/membership/rules";
import { agreementWaitingSince } from "./rules";

const contract = { status: "finalized", vipNumber: "x", vipNumberIssuedDate: "2026-12-20", signedAgreementRecordedDate: null, replacedByContractId: null, cancellation: null } as unknown as Parameters<typeof agreementWaitingSince>[0];

it("waits for the signed agreement from the day the VIP Number was issued", () => {
  expect(agreementWaitingSince(contract, "confirmed")).toBe("2026-12-20");
  expect(agreementWaitingSince({ ...contract, status: "under_review" }, "pending")).toBe("2026-12-20");
  for (const change of [{ signedAgreementRecordedDate: "2026-12-21" }, { vipNumber: null }, { status: "cancelled" }, { status: "draft" }, { replacedByContractId: "other" }, { cancellation: { status: "requested" } }]) {
    expect(agreementWaitingSince({ ...contract, ...change } as typeof contract, "confirmed")).toBeNull();
  }
  expect(agreementWaitingSince(contract, "cancelled")).toBeNull();
  expect(agreementWaitingSince(contract, null)).toBeNull();
});

it("finds active cards that end from today through day 60", () => {
  const ends = (validityEndDate: string | null, status = "active") => endsWithin({ status, validityEndDate }, "2026-12-01", 60);
  expect([ends("2026-11-30"), ends("2026-12-01"), ends("2027-01-30"), ends("2027-01-31"), ends(null), ends("2026-12-15", "expired")]).toEqual([false, true, true, false, false, false]);
});
