import type { DevIdentity, DevRole } from "@/modules/identity/types";
import type { AccreditationRecord } from "@/modules/accreditation/types";
import type { OrgMember } from "@/modules/organization/types";
import { buildAaNumber } from "@/modules/accreditation/issuance";
import { formatCustomerId } from "@/modules/customers/customer-number";
import { vipMonthPrefix } from "@/modules/membership/rules";
import { createSeedClock } from "./anchor";
import { buildSampleGoldDeal, buildSampleRatePeriods, fullCustomer } from "./business";
import { buildPaymentSchemes, buildProducts } from "./catalog";
import type { SeedAccount, SeedPortal } from "./dev-credentials";
import { addressAt, governmentIdAt, mobileAt } from "./people";
import { PROTECTED_SUPER_ADMIN_EMAILS, SAMPLE_EMAIL_DOMAIN, SAMPLE_PASSWORD } from "./sample-marker";

const sampleEmail = (first: string, last: string) => `${first}.${last}@${SAMPLE_EMAIL_DOMAIN}`.toLowerCase();
const team = [
  ["svd", "SVD", "Ramon", "Villareal", "Male", "1975-03-12"],
  ["ssm", "SSM", "Sofia", "Aquino", "Female", "1981-11-16"],
  ["sm", "SM", "Miguel", "Navarro", "Male", "1987-06-03"],
  ["ost", "OST", "Lucia", "Torres", "Female", "1994-08-20"],
] as const;

export const sampleStaff = [
  { identityId: "sample-super-orlando", position: "Super Administrator", departmentId: "dept-smart-system" },
  { identityId: "sample-super-claud", position: "Super Administrator", departmentId: "dept-smart-system" },
  { identityId: "sample-admin", position: "Administrator", departmentId: "dept-admin" },
  { identityId: "sample-clerk", position: "Office Clerk", departmentId: "dept-ops" },
  { identityId: "sample-gsd", position: "Guest Services Staff", departmentId: "dept-ops" },
  { identityId: "sample-finance", position: "Finance Officer", departmentId: "dept-finance" },
  { identityId: "sample-hr", position: "HR Specialist", departmentId: "dept-hr" },
];

export function buildSampleSeed(today?: string) {
  const clock = createSeedClock(today);
  const identities: DevIdentity[] = [];
  const accounts: SeedAccount[] = [];
  function account(id: string, displayName: string, email: string, role: DevRole, portal: SeedPortal, memberId: string | null = null, designation?: DevIdentity["designation"]) {
    identities.push({ id, displayName, roles: [role], status: "active", memberId, branchId: memberId ? "branch-a" : null, designation });
    accounts.push({ identityId: id, email, portal, password: SAMPLE_PASSWORD });
  }
  account("sample-super-orlando", "Orlando Dela Cruz", PROTECTED_SUPER_ADMIN_EMAILS[0], "super_admin", "admin");
  account("sample-super-claud", "Claud Mars Jimenez", PROTECTED_SUPER_ADMIN_EMAILS[1], "super_admin", "admin");
  for (const [role, first, last] of [
    ["admin", "Antonio", "Reyes"], ["clerk", "Beatriz", "Lopez"], ["gsd", "Carlos", "Mendoza"],
    ["finance", "Diana", "Cruz"], ["hr", "Elena", "Garcia"],
  ] as const) account(`sample-${role}`, `${first} Sample ${last}`, sampleEmail(first, last), role, role === "admin" ? "admin" : "staff");

  const effectiveDate = clock.ago(180);
  const expiryDate = clock.addYears(effectiveDate, 1);
  const accreditations: AccreditationRecord[] = [];
  let aaSequence = 0;
  const members: OrgMember[] = team.map(([role, designation, firstName, lastName, gender, dateOfBirth], index) => {
    const id = `mem-sample-${role}`;
    const displayName = `${firstName} Sample ${lastName}`;
    const email = sampleEmail(firstName, lastName);
    // One monthly AA sequence is shared by AAI and AAO (doc 03 section 7).
    aaSequence += 1;
    const aaNumber = buildAaNumber(role === "ost" ? "AAO" : "AAI", vipMonthPrefix(effectiveDate), aaSequence);
    const classification = role === "ost" ? "OST" : "IST";
    accreditations.push({ id: `acc-sample-${role}`, classification, memberId: id, aaNumber, adminStatus: "active", originalAccreditationDate: effectiveDate, effectiveDate, expiryDate, endDate: null, history: [{ operation: "created", newValue: aaNumber, actorId: "sample-admin", changedAt: clock.at(effectiveDate, "09:30") }] });
    account(`sample-${role}`, displayName, email, role, "sales", id, designation);
    const governmentIdType = "Passport";
    return {
      id, displayName, designation, branchId: "branch-a", parentId: index ? `mem-sample-${team[index - 1][0]}` : null,
      status: "active", teamName: "Sample Team", referralCode: `SAMPLE-${designation}`, aaNumber,
      sellerProfile: {
        firstName, middleName: "Sample", lastName, suffix: null, email, gender, dateOfBirth, civilStatus: "Single",
        mobileNumber: mobileAt(index + 200), profilePhotoName: null, address: addressAt(index + 40), governmentIdType,
        governmentIdNumber: governmentIdAt(governmentIdType, index + 200), cardApplicationDate: clock.addDays(effectiveDate, -12),
        programCategory: "vip_privilege_card_holder", vipCardLevel: "G1", telephone: null, facebook: null, tin: null,
        businessEmployer: null, businessAddress: null, jobPosition: null, sellerSource: "manual-admin", originalAccreditationDate: effectiveDate, expiryDate,
      },
    };
  });

  const sellerMemberId = "mem-sample-ost";
  const createdAt = clock.ago(168);
  const sampleActor = (id: string) => id === "dev-sample-ost" ? "sample-ost" : id.replace(/^dev-/, "sample-");
  const history = <T extends { actorId: string }>(events: readonly T[]) => events.map((event) => ({ ...event, actorId: sampleActor(event.actorId) }));
  const customer = fullCustomer({ id: "cust-sample-1", person: { firstName: "Patricia", middleName: "Sample", lastName: "Bautista", gender: "Female" }, index: 4,
    branchId: "branch-a", owner: sellerMemberId, status: "active_member", tier: "G1", schemeId: "scheme-spot-cash", channel: "Corporate", createdAt, clock });
  customer.displayName = "Patricia Sample Bautista";
  customer.email = sampleEmail("Patricia", "Bautista");
  customer.customerNumber = formatCustomerId(createdAt.slice(0, 4), 1);
  customer.customerIdMode = "auto";
  customer.statusHistory = history(customer.statusHistory ?? []);
  const deal = buildSampleGoldDeal(clock, members, buildProducts(), buildPaymentSchemes(), customer, sellerMemberId);
  const contract = { ...deal.contract, preparedBy: "sample-ost", reviewedBy: "sample-admin", history: history(deal.contract.history) };
  const sale = { ...deal.sale, approval: deal.sale.approval && { ...deal.sale.approval, approvedBy: "sample-admin" }, adjustments: history(deal.sale.adjustments).map((row, index) => ({ ...row, id: `adj-sample-${index + 1}` })) };
  const payments = deal.payments.map((row, index) => ({ ...row, id: `pay-sample-${index + 1}`, submittedBy: "sample-clerk", verifiedBy: "sample-finance", history: history(row.history) }));
  if (!deal.membership) throw new Error("Sample Gold deal did not create a membership.");
  const membership = { ...deal.membership, id: "memb-sample-1", history: history(deal.membership.history) };
  // Dated schedule for both products plus one seller override (VIP DSC) to exercise the exception.
  const ratePeriods = buildSampleRatePeriods(clock.ago(400));
  const commissionRateSettings = [{ memberId: "mem-sample-svd", product: "VIP" as const, role: "DSC" as const, rateBp: 700 }];
  return { identities, accounts, members, accreditations, customers: [customer], contracts: [contract], sales: [sale], payments, memberships: [membership], staff: sampleStaff, ratePeriods, commissionRateSettings };
}
