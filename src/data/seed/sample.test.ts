import { expect, test } from "vitest";
import { appCodeProblem } from "@/modules/customer-portal/access";
import { buildVipNumber } from "@/modules/membership/rules";
import { manilaToday } from "@/shared/lib/dates";
import { buildSampleSeed } from "./sample";
import { isProtectedEmail, isSampleEmail, SAMPLE_PASSWORD } from "./sample-marker";

test("builds one complete sample team and fully paid Gold membership", () => {
  const seed = buildSampleSeed();
  expect(seed.accounts).toHaveLength(11);
  expect(seed.accounts.filter(({ email }) => isProtectedEmail(email))).toHaveLength(2);
  expect(seed.accounts.every(({ email, password }) => (isSampleEmail(email) || isProtectedEmail(email)) && password === SAMPLE_PASSWORD)).toBe(true);
  expect(seed.identities.flatMap(({ roles }) => roles).sort()).toEqual(["admin", "clerk", "finance", "gsd", "hr", "ost", "sm", "ssm", "super_admin", "super_admin", "svd"]);
  expect(seed.members.map(({ designation }) => designation)).toEqual(["SVD", "SSM", "SM", "OST"]);
  for (const [index, member] of seed.members.entries()) {
    expect(member.parentId).toBe(seed.members[index - 1]?.id ?? null);
  }
  expect(seed.customers).toMatchObject([{ status: "active_member", displayName: "Patricia Sample Bautista", ownerMemberId: "mem-sample-ost" }]);
  expect(seed.contracts).toMatchObject([{ productCode: "G1", schemeId: "scheme-spot-cash" }]);
  const [contract] = seed.contracts;
  expect(contract.vipNumber).toBe(buildVipNumber(contract.signedAgreementRecordedDate!, 1, "G1", "C01", "S"));
  expect(seed.sales).toMatchObject([{ contractId: contract.id, sellerMemberId: "mem-sample-ost", referrerMemberId: null }]);
  expect(seed.payments.every(({ status, contractId }) => status === "verified" && contractId === contract.id)).toBe(true);
  expect(seed.payments.reduce((total, payment) => total + payment.amountCentavos, 0)).toBe(contract.priceCentavos);
  expect(seed.memberships).toMatchObject([{ status: "active", contractId: contract.id, cardId: contract.vipNumber }]);
  // Staff can try the member app with the sample member.
  expect(appCodeProblem({ ...seed.memberships[0], replaced: false }, manilaToday())).toBeNull();
  expect(seed.ratePeriods).toHaveLength(16);
  expect(seed.ratePeriods.every((period) => period.effectiveUntil === null)).toBe(true);
  expect(seed.commissionRateSettings).toEqual([{ memberId: "mem-sample-svd", product: "VIP", role: "DSC", rateBp: 700 }]);
});
