// @vitest-environment node
// F7: membership lifecycle, card claim and the Annual Welcome Gift Stay Points (doc 09).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { configureEmulatorEnv, emulatorsUp, sessionCookieFor } from "@/server/testing/emulator";
import { addDaysToDate, addYearsToDate, manilaToday } from "@/shared/lib/dates";

configureEmulatorEnv();
const up = await emulatorsUp();
const { account } = await import("@/server/testing/sample-accounts");

describe.skipIf(!up)("membership and Stay Points end to end (emulators)", () => {
  let contracts: typeof import("@/server/services/contracts");
  let sales: typeof import("@/server/services/sales");
  let payments: typeof import("@/server/services/payments");
  let membership: typeof import("@/server/services/membership");
  let stayPoints: typeof import("@/server/services/stay-points");
  let latePayment: typeof import("@/server/services/late-payment");
  let cards: typeof import("@/server/services/card-service");
  let changes: typeof import("@/server/services/vip-requests");
  let pos: typeof import("@/server/services/pos-upload");
  let work: typeof import("@/server/services/vip-work/dispatch");
  let messages: typeof import("@/server/services/vip-work/messages");
  let customers: typeof import("@/server/services/customers");
  let catalogAdmin: typeof import("@/server/services/catalog-admin");
  let catalog: typeof import("@/server/repositories/catalog");
  let records: typeof import("@/server/repositories/records");
  let db: typeof import("@/server/db");
  let superAdmin: Awaited<ReturnType<typeof import("@/server/auth/actor").requireActor>>;
  let admin: typeof superAdmin;
  let clerk: typeof superAdmin;
  let finance: typeof superAdmin;

  const suffix = Date.now();
  const productCode = "Z6";
  const createdContractIds: string[] = [];
  const createdSaleIds: string[] = [];
  const createdMemberIds: string[] = [];
  const createdCustomerIds: string[] = [];
  const createdMembershipIds: string[] = [];
  let createdProduct = false;
  let createdSchemeKey: string | null = null;
  let levelId: string | null = null;
  let sellerMemberId = "";

  const deleteRows = async (table: string, ids: readonly string[]) => {
    for (const id of ids) await db.dbWrite(`mutation($id: UUID!) { ${table}_delete(id: $id) }`, { id }).catch(() => undefined);
  };

  beforeAll(async () => {
    contracts = await import("@/server/services/contracts");
    sales = await import("@/server/services/sales");
    payments = await import("@/server/services/payments");
    membership = await import("@/server/services/membership");
    stayPoints = await import("@/server/services/stay-points");
    latePayment = await import("@/server/services/late-payment");
    cards = await import("@/server/services/card-service");
    changes = await import("@/server/services/vip-requests");
    pos = await import("@/server/services/pos-upload");
    work = await import("@/server/services/vip-work/dispatch");
    messages = await import("@/server/services/vip-work/messages");
    customers = await import("@/server/services/customers");
    catalogAdmin = await import("@/server/services/catalog-admin");
    catalog = await import("@/server/repositories/catalog");
    records = await import("@/server/repositories/records");
    db = await import("@/server/db");
    const auth = await import("@/server/auth/actor");
    const session = await import("@/app/api/v1/session/route");
    const cookie = async (identityId: string) => (await auth.resolveActorFromSessionCookie(await sessionCookieFor(session.POST, account(identityId).email, account(identityId).password)))!;
    superAdmin = await cookie("sample-super-orlando");
    admin = await cookie("sample-admin");
    clerk = await cookie("sample-clerk");
    finance = await cookie("sample-finance");
  }, 60_000);

  afterAll(async () => {
    await db.dbWrite(`mutation { vipRecord_deleteMany(all: true) }`).catch(() => undefined);
    // Own records only, foreign keys first: waivers/spends â†’ memberships â†’ payments â†’ sales â†’ contracts â†’ rates â†’ members.
    for (const membershipId of createdMembershipIds) {
      await db.dbWrite(`mutation($m: UUID!) { stayPointsWaiver_deleteMany(where: { membership: { id: { eq: $m } } }) }`, { m: membershipId }).catch(() => undefined);
      await db.dbWrite(`mutation($m: UUID!) { resortSpend_deleteMany(where: { membership: { id: { eq: $m } } }) }`, { m: membershipId }).catch(() => undefined);
      await db.dbWrite(`mutation($id: UUID!) { membership_delete(id: $id) }`, { id: membershipId }).catch(() => undefined);
    }
    for (const contractId of createdContractIds) {
      await db.dbWrite(`mutation($c: UUID!) { vipServiceRequest_deleteMany(where: { contract: { id: { eq: $c } } }) }`, { c: contractId }).catch(() => undefined);
      const paymentRows = await db.dbRead<{ payments: Array<{ id: string }> }>(`query($c: UUID!) { payments(where: { contract: { id: { eq: $c } } }) { id } }`, { c: contractId }).catch(() => ({ payments: [] }));
      await deleteRows("payment", paymentRows.payments.map((row) => row.id));
    }
    for (const saleId of createdSaleIds) await db.dbWrite(`mutation($id: UUID!) { sale_delete(id: $id) }`, { id: saleId }).catch(() => undefined);
    for (const contractId of createdContractIds) await db.dbWrite(`mutation($id: UUID!) { contract_delete(id: $id) }`, { id: contractId }).catch(() => undefined);
    for (const customerId of createdCustomerIds) await db.dbWrite(`mutation($id: UUID!) { customer_delete(id: $id) }`, { id: customerId }).catch(() => undefined);
    for (const memberId of createdMemberIds) {
      await db.dbWrite(`mutation($m: UUID!) { commissionRateSetting_deleteMany(where: { member: { id: { eq: $m } } }) }`, { m: memberId }).catch(() => undefined);
      await db.dbWrite(`mutation($id: UUID!) { member_delete(id: $id) }`, { id: memberId }).catch(() => undefined);
    }
    if (createdSchemeKey) await db.dbWrite(`mutation($k: String!) { paymentScheme_deleteMany(where: { key: { eq: $k } }) }`, { k: createdSchemeKey }).catch(() => undefined);
    if (createdProduct) await db.dbWrite(`mutation($c: String!) { product_deleteMany(where: { code: { eq: $c } }) }`, { c: productCode }).catch(() => undefined);
    if (levelId) await db.dbWrite(`mutation($k: String!) { tierLevel_deleteMany(where: { key: { eq: $k } }) }`, { k: levelId }).catch(() => undefined);
  }, 60_000);

  /** Catalog with the Bronze-like Grant benefits, one test seller with an approved VIP rate and a fresh customer. */
  async function setupFixtures() {
    const level = await catalogAdmin.createTierLevel(superAdmin, { name: `F7 Level ${suffix}`, colorKey: "neutral" });
    levelId = level.id;
    await catalogAdmin.createProduct(superAdmin, {
      code: productCode, name: `F7 Product ${suffix}`, tierLevelId: level.id, priceCentavos: 10_000_000,
      validityYears: 7, earningCycles: 5, vipDiscountPercent: 15, lifetimePoints: 50_000, pointsPerCycle: 10_000,
      weekdayPointsPerCycle: 7_000, weekendPointsPerCycle: 3_000, minSpendPerCycleCentavos: 1_000_000, supplementaryHolders: 0,
      benefitsSummary: "F7 test benefits", description: "F7 test product",
    }, "F7 test creation");
    createdProduct = true;
    await catalogAdmin.createScheme(superAdmin, {
      label: `F7 Plan ${suffix}`, paymentCode: "C01", applicableTiers: [productCode],
      priceCentavosByTier: { [productCode]: 10_000_000 }, reservationCentavos: 1_000_000, availability: "available",
    });
    await catalogAdmin.approveProduct(superAdmin, productCode, "F7 test approval");
    createdSchemeKey = (await catalog.loadPaymentSchemes()).find((item) => item.label === `F7 Plan ${suffix}`)!.id;

    await db.dbWrite(`mutation($d: Member_Data!) { member_insert(data: $d) }`, {
      d: { displayName: `F7 Seller ${suffix}`, designation: "OST", branchId: "branch-a", status: "active" },
    });
    sellerMemberId = (await records.loadMembersFull()).find((member) => member.displayName === `F7 Seller ${suffix}`)!.id;
    createdMemberIds.push(sellerMemberId);
    await db.dbWrite(`mutation($d: CommissionRateSetting_Data!) { commissionRateSetting_insert(data: $d) }`, {
      d: { memberId: sellerMemberId, product: "VIP", role: "DSC", rateBp: 500 },
    });
    return { schemeId: createdSchemeKey!, customerId: await ownCustomer("buyer") };
  }

  /** A test-owned customer, so activation and card servicing never mutate seeded records. */
  async function ownCustomer(tag: string): Promise<string> {
    const displayName = `F7 Customer ${tag} ${suffix}`;
    await db.dbWrite(`mutation($d: Customer_Data!) { customer_insert(data: $d) }`, {
      d: { displayName, branchId: "branch-a", status: "approved", profile: {} },
    });
    const id = (await records.loadCustomers()).find((customer) => customer.displayName === displayName)!.id;
    createdCustomerIds.push(id);
    return id;
  }

  /** Contract â†’ sale â†’ signed agreement â†’ full verified settlement (the membership is created by that receipt). */
  async function settleContract(fixtures: { schemeId: string; customerId: string }) {
    const contract = await contracts.prepareContract(clerk, {
      customerId: fixtures.customerId, schemeId: fixtures.schemeId, productCode, classification: "S", customerAccepted: true, sellerMemberId,
    });
    createdContractIds.push(contract.id);
    const submitted = await contracts.submitContract(clerk, contract.id);
    if (submitted.sale) createdSaleIds.push(submitted.sale.id);
    await sales.approveSale(admin, submitted.sale!.id);
    await contracts.finalizeContract(admin, contract.id);
    const today = manilaToday();
    const pay = async (purpose: string, amountCentavos: number, tag: string) => {
      const row = await payments.submitPayment(clerk, {
        contractId: contract.id, purpose: purpose as never, amountCentavos, method: "Cash", paidDate: today,
        referenceNo: `F7-${suffix}-${tag}-${Math.floor(Math.random() * 1_000_000)}`,
      });
      await payments.verifyPayment(finance, row.id);
      return row;
    };
    await pay("reservation", 1_000_000, "res");
    await contracts.recordSignedAgreement(admin, contract.id, { bytes: Buffer.from("%PDF-1.4\nsigned"), fileName: "signed.pdf" });
    // Spot cash settles in full: the balance receipt completes the membership purchase (full settlement).
    const settlement = await pay("full", 9_000_000, "full");
    return { contract: (await records.loadContract(contract.id))!.contract, sale: submitted.sale!, settlement };
  }

  it("creates a pending membership at full settlement, activates it, claims the card and releases the first yearly gift", async () => {
    const fixtures = await setupFixtures();
    const { contract, sale } = await settleContract(fixtures);

    // The fully settled contract carries a pending membership; activation is a separate Admin action (doc 09 §5.1).
    const pending = (await records.loadMemberships()).find((item) => item.contractId === contract.id)!;
    createdMembershipIds.push(pending.id);
    expect(pending.status).toBe("pending");
    expect(pending.cardId).toBeNull();
    const activated = await membership.activate(admin, pending.id);
    expect(activated.status).toBe("active");
    expect(activated.cardId).toBe(contract.vipNumber);
    expect(activated.fullSettlementDate).toBe(manilaToday());
    // Validity starts when the card is claimed (doc 06, 2026-12-27), so there is no end date yet.
    expect(activated.validityEndDate).toBeNull();

    // The Card Claim Date starts validity and anchors the points schedule.
    const claimed = await membership.recordCardClaim(admin, pending.id, { termsVersion: "v-test" });
    expect(claimed.cardClaimKind).toBe("actual");
    expect(claimed.validityEndDate).toBe(addDaysToDate(addYearsToDate(manilaToday(), 7)!, -1));
    expect(claimed.termsVersion).toBe("v-test");

    // Backdate the claim so the deemed Points Activation Date (claim + 2 years) has passed and the first gift is due.
    const claimedThreeYearsAgo = addYearsToDate(manilaToday(), -3)!;
    const settledLongerAgo = addYearsToDate(manilaToday(), -3)!;
    await db.dbWrite(`mutation($id: UUID!, $c: Date!, $s: Date!, $v: Date!) { membership_update(id: $id, data: { cardClaimDate: $c, fullSettlementDate: $s, validityEndDate: $v }) }`, {
      id: pending.id, c: claimedThreeYearsAgo, s: settledLongerAgo, v: addYearsToDate(claimedThreeYearsAgo, 7),
    });

    // A Clerk enters the bill; Finance approves it (doc 09 §11). The OR number is system-issued and unique.
    const venues = await stayPoints.venues(clerk);
    expect(venues.length).toBeGreaterThan(0);
    const entered = await stayPoints.act(clerk, {
      action: "enter", membershipId: pending.id, venueId: venues[0].id, date: addYearsToDate(manilaToday(), -1)!,
      grossCentavos: 1_200_000, excludedCentavos: 0, holder: "primary", description: "F7 test resort bill",
    });
    const bill = entered.spends.find((item) => item.status === "submitted")!;
    expect(bill.verificationRef).toBeTruthy();
    expect(bill.verificationRef).toMatch(new RegExp(`^SPB-${bill.date.replaceAll("-", "")}-\\d{4}$`));
    await stayPoints.act(finance, { action: "approve", spendId: bill.id });

    // The Year 1 period qualifies, so the fixed Bronze-like tranche releases in full: 7,000 weekday + 3,000 weekend.
    const rows = await stayPoints.list(finance);
    const row = rows.find((item) => item.membershipId === pending.id)!;
    expect(row.ledger).not.toBeNull();
    expect(row.ledger!.tranches[0].status).toBe("released");
    expect(row.ledger!.balances.released).toBe(10_000);
    expect(row.ledger!.balances.spendableWeekday).toBe(7_000);
    expect(row.ledger!.balances.spendableWeekend).toBe(3_000);
    // The deemed Points Activation Date is recorded as a business date (doc 09 §8.5).
    expect((await records.loadMemberships()).find((item) => item.id === pending.id)!.deemedPadDate).toBeTruthy();

    // Staff lookup over active VIPs answers with the available points (doc 11; owner ruling R11).
    const found = await membership.lookupActiveVip(clerk, `F7 Customer buyer ${suffix}`);
    expect(found).toHaveLength(1);
    expect(found[0].membershipId).toBe(pending.id);
    expect(found[0].totalPoints).toBe(10_000);

    // A refund below the minimum never takes a released tranche back (doc 09 §13.3, invariant 12).
    await stayPoints.act(finance, { action: "refund", spendId: bill.id, date: manilaToday(), amountCentavos: 300_000, reason: "F7 test refund after release" });
    const afterRefund = (await stayPoints.list(finance)).find((item) => item.membershipId === pending.id)!;
    expect(afterRefund.ledger!.tranches[0].status).toBe("released");
    expect(afterRefund.ledger!.balances.released).toBe(10_000);

    // IR-8C34: two refunds at the same moment must not together exceed the bill. 900,000 is left; two of 500,000 would take 1,000,000.
    const simultaneous = await Promise.allSettled([
      stayPoints.act(finance, { action: "refund", spendId: bill.id, date: manilaToday(), amountCentavos: 500_000, reason: "F7 race refund A" }),
      stayPoints.act(finance, { action: "refund", spendId: bill.id, date: manilaToday(), amountCentavos: 500_000, reason: "F7 race refund B" }),
    ]);
    expect(simultaneous.filter((item) => item.status === "fulfilled")).toHaveLength(1);
    expect((simultaneous.find((item) => item.status === "rejected") as PromiseRejectedResult).reason).toMatchObject({ status: 409, code: "retry" });
    const refundedTotal = (await records.loadMembershipSpends(pending.id)).refunds.reduce((sum, item) => sum + item.amountCentavos, 0);
    expect(refundedTotal).toBe(800_000);

    // An approved transfer closes unused points as not transferred; later tranches continue (doc 09 §18, invariant 14).
    const heirId = await ownCustomer("heir");
    const transferred = await membership.serviceCard(admin, pending.id, {
      kind: "transfer", requestReference: `F7-REQ-${suffix}`, approvalReference: `F7-APR-${suffix}`, nextCustomerId: heirId, holderNotified: true,
    });
    expect(transferred.customerId).toBe(heirId);
    const afterTransfer = (await stayPoints.list(finance)).find((item) => item.membershipId === pending.id)!;
    expect(afterTransfer.ledger!.entries.some((entry) => entry.type === "transfer")).toBe(true);
    expect(afterTransfer.ledger!.balances.spendableWeekday).toBe(0);
    expect(afterTransfer.ledger!.balances.spendableWeekend).toBe(0);

    // A duplicate OR number is refused system-wide (doc 09 §11 item 2).
    await expect(stayPoints.act(clerk, {
      action: "enter", membershipId: pending.id, venueId: venues[0].id, date: addYearsToDate(manilaToday(), -1)!,
      reference: bill.verificationRef!, grossCentavos: 100_000, excludedCentavos: 0, holder: "primary", description: "Duplicate OR",
    })).rejects.toMatchObject({ code: "duplicate_number" });

    // Staff lookup moved above; the sale stays confirmed through the transfer (doc 09 §18).
    expect((await records.loadSale(sale.id))!.status).toBe("confirmed");
  }, 120_000);

  it("holds the membership when a membership payment is reversed and releases the hold on reinstatement", async () => {
    if (!createdProduct) await setupFixtures();
    const fixtures = { schemeId: createdSchemeKey!, customerId: await ownCustomer("hold") };
    const { contract } = await settleContract(fixtures);
    const pending = (await records.loadMemberships()).find((item) => item.contractId === contract.id)!;
    createdMembershipIds.push(pending.id);
    await membership.activate(admin, pending.id);

    // An unclaimed card counts as claimed on the first anniversary of full settlement, with no staff action.
    const settled = addYearsToDate(manilaToday(), -2)!;
    await db.dbWrite(`mutation($id: UUID!, $s: Date!) { membership_update(id: $id, data: { fullSettlementDate: $s }) }`, { id: pending.id, s: settled });
    const listed = (await membership.list(admin)).find((item) => item.id === pending.id)!;
    expect(listed.cardClaimKind).toBe("deemed");
    expect(listed.cardClaimDate).toBe(addYearsToDate(settled, 1));
    expect(listed.validityEndDate).toBe(addDaysToDate(addYearsToDate(listed.cardClaimDate!, 7)!, -1));

    // Reverse the settling payment: the sale returns to Pending and the membership goes on Financial Hold (doc 09 §17.2).
    const balanceRow = (await records.loadPaymentsOfContract(contract.id, null)).filter((item) => item.status === "verified").at(-1)!;
    await payments.adjustPayment(finance, balanceRow.id, { kind: "reversal", amountCentavos: balanceRow.amountCentavos, reason: "F7 test reversal" });
    expect((await records.loadMemberships()).find((item) => item.id === pending.id)!.financialHold).toBe(true);

    // A replacement receipt reinstates the sale and releases the hold.
    const replacement = await payments.submitPayment(clerk, {
      contractId: contract.id, purpose: "full" as never, amountCentavos: balanceRow.amountCentavos, method: "Cash", paidDate: manilaToday(),
      referenceNo: `F7-${suffix}-reinst-${Math.floor(Math.random() * 1_000_000)}`,
    });
    await payments.verifyPayment(finance, replacement.id);
    expect((await records.loadMemberships()).find((item) => item.id === pending.id)!.financialHold).toBe(false);
  }, 120_000);

  it("keeps a pending membership out of the list while a reversal leaves a balance, and brings the same record back", async () => {
    if (!createdProduct) await setupFixtures();
    const { contract } = await settleContract({ schemeId: createdSchemeKey!, customerId: await ownCustomer("reopened") });
    const pending = (await records.loadMemberships()).find((item) => item.contractId === contract.id)!;
    createdMembershipIds.push(pending.id);
    const listed = async () => (await membership.list(admin)).find((item) => item.contractId === contract.id);
    expect(await listed()).toMatchObject({ id: pending.id, status: "pending" });

    const balanceRow = (await records.loadPaymentsOfContract(contract.id, null)).filter((item) => item.status === "verified").at(-1)!;
    await payments.adjustPayment(finance, balanceRow.id, { kind: "reversal", amountCentavos: balanceRow.amountCentavos, reason: "F7 test reversal before activation" });
    expect(await listed()).toBeUndefined();
    expect((await records.loadMemberships()).some((item) => item.id === pending.id)).toBe(true);

    const replacement = await payments.submitPayment(clerk, {
      contractId: contract.id, purpose: "full" as never, amountCentavos: balanceRow.amountCentavos, method: "Cash", paidDate: manilaToday(),
      referenceNo: `F7-${suffix}-reopen-${Math.floor(Math.random() * 1_000_000)}`,
    });
    await payments.verifyPayment(finance, replacement.id);
    expect(await listed()).toMatchObject({ id: pending.id, status: "pending" });
  }, 120_000);

  it("keeps a gift that was due before the hold, even if nobody had recorded it", async () => {
    if (!createdProduct) await setupFixtures();
    const { contract } = await settleContract({ schemeId: createdSchemeKey!, customerId: await ownCustomer("due") });
    const card = (await records.loadMemberships()).find((item) => item.contractId === contract.id)!;
    createdMembershipIds.push(card.id);
    await membership.activate(admin, card.id);
    await membership.recordCardClaim(admin, card.id);
    const entered = await stayPoints.act(clerk, {
      action: "enter", membershipId: card.id, venueId: (await stayPoints.venues(clerk))[0].id, date: addYearsToDate(manilaToday(), -2)!,
      grossCentavos: 1_200_000, excludedCentavos: 0, holder: "primary", description: "F7 hold bill",
    });
    await stayPoints.act(finance, { action: "approve", spendId: entered.spends[0].id });
    // The gift fell due a year ago and no staff screen has opened this card since.
    const start = addYearsToDate(manilaToday(), -3)!;
    await db.dbWrite(`mutation($id: UUID!, $s: Date!, $v: Date!) { membership_update(id: $id, data: { cardClaimDate: $s, fullSettlementDate: $s, validityEndDate: $v }) }`, { id: card.id, s: start, v: addYearsToDate(start, 7) });
    expect(await records.loadLedgerEntries(card.id)).toEqual([]);

    const paid = (await records.loadPaymentsOfContract(contract.id, null)).filter((item) => item.status === "verified").at(-1)!;
    await payments.adjustPayment(finance, paid.id, { kind: "refund", amountCentavos: 100_000, reason: "F7 refund that starts a hold" });
    expect((await records.loadMemberships()).find((item) => item.id === card.id)!.financialHold).toBe(true);
    const row = (await stayPoints.list(finance)).find((item) => item.membershipId === card.id)!;
    expect(row.ledger!.tranches[0].status).toBe("released");
    expect(row.ledger!.balances).toMatchObject({ spendableWeekday: 7_000, spendableWeekend: 3_000 });
  }, 120_000);

  it("holds the gifts for late payment and clears the hold only after an approved date fix and Recheck", async () => {
    if (!createdProduct) await setupFixtures();
    const fixtures = { schemeId: createdSchemeKey!, customerId: await ownCustomer("late") };
    const { contract } = await settleContract(fixtures);
    const pending = (await records.loadMemberships()).find((item) => item.contractId === contract.id)!;
    createdMembershipIds.push(pending.id);
    await membership.activate(admin, pending.id);

    // The spot cash balance line stands in for an installment that was due 100 days ago and paid today.
    const loaded = (await records.loadContract(contract.id))!;
    const full = loaded.contract.schedule.find((line) => line.purpose === "full")!;
    const schedule = loaded.contract.schedule.map((line) => (line.seq === full.seq ? { ...line, purpose: "installment" as const, dueDate: manilaToday() } : line));
    await db.dbWrite(`mutation($id: UUID!, $d: Any!) { contract_update(id: $id, data: { details: $d }) }`, { id: contract.id, d: records.contractColumns({ ...loaded.contract, schedule }).details });

    const rowOf = async () => (await latePayment.list(admin)).find((row) => row.membershipId === pending.id);
    const fix = async (newDate: string) => (await latePayment.act(clerk, {
      action: "request-fix", membershipId: pending.id, kind: "due_date", target: String(full.seq), newDate, reason: "F7 wrong due date", proofReference: "F7-PROOF",
    })).requests.find((request) => request.status === "pending")!;

    const late = await fix(addDaysToDate(manilaToday(), -100)!);
    expect(late.effect).toMatchObject({ before: { count: 0 }, after: { count: 1, days: 100, overLimit: true } });
    await latePayment.act(finance, { action: "decide-fix", requestId: late.id, approved: true, note: "" });
    expect((await rowOf())!).toMatchObject({ late: { count: 1, days: 100 }, review: { status: "held" } });
    await expect(latePayment.act(admin, { action: "recheck", membershipId: pending.id })).rejects.toMatchObject({ code: "still_late" });

    // Nobody approves their own request, except the Super Administrator with a written reason.
    const own = (await latePayment.act(admin, {
      action: "request-fix", membershipId: pending.id, kind: "due_date", target: String(full.seq), newDate: manilaToday(), reason: "F7 put it back", proofReference: "F7-PROOF",
    })).requests.find((request) => request.status === "pending")!;
    expect(own.effect).toMatchObject({ before: { overLimit: true }, after: { overLimit: false } });
    await expect(latePayment.act(admin, { action: "decide-fix", requestId: own.id, approved: true, note: "mine" })).rejects.toMatchObject({ code: "second_person_required" });
    await latePayment.act(finance, { action: "decide-fix", requestId: own.id, approved: true, note: "" });
    // The date fix alone does not lift the hold.
    expect((await rowOf())!.review!.status).toBe("held");
    await latePayment.act(admin, { action: "recheck", membershipId: pending.id });
    expect((await records.loadMembership(pending.id))!.lateReview!.status).toBe("cleared");

    // A receipt date fix changes the date only: not the amount and not the month it was counted in.
    const before = (await records.loadPaymentsOfContract(contract.id, null)).at(-1)!;
    const yesterday = addDaysToDate(manilaToday(), -1)!;
    const asked = (await latePayment.act(clerk, {
      action: "request-fix", membershipId: pending.id, kind: "payment_date", target: before.id, newDate: yesterday, reason: "F7 receipt says yesterday", proofReference: "F7-OR",
    })).requests.find((request) => request.status === "pending")!;
    await latePayment.act(finance, { action: "decide-fix", requestId: asked.id, approved: true, note: "" });
    const after = (await records.loadPaymentsOfContract(contract.id, null)).find((item) => item.id === before.id)!;
    expect(after.paidDate).toBe(yesterday);
    expect(after.amountCentavos).toBe(before.amountCentavos);
    expect(after.countedDate!.slice(0, 7)).toBe(before.countedDate!.slice(0, 7));
  }, 120_000);

  it("stops a lost card at once, issues a new QR on a second person's approval and keeps the POS list current", async () => {
    if (!createdProduct) await setupFixtures();
    const fixtures = { schemeId: createdSchemeKey!, customerId: await ownCustomer("card") };
    const { contract } = await settleContract(fixtures);
    const pending = (await records.loadMemberships()).find((item) => item.contractId === contract.id)!;
    createdMembershipIds.push(pending.id);
    await membership.activate(admin, pending.id);
    await membership.recordCardClaim(admin, pending.id);

    const before = await cards.cardInfo(finance, pending.id);
    const oldCode = before.codes[0].code;
    expect(oldCode).toMatch(/^AFVIP-[0-9a-f]{32}$/);
    expect(await cards.resolveCard(clerk, oldCode)).toMatchObject({ membershipId: pending.id, companionStatus: "active" });
    const exported = await cards.exportPosList(admin);
    expect(exported.csv).toContain(oldCode);
    expect((await cards.posStatus(admin)).stale).toEqual([]);

    const report = { action: "report", condition: "lost", reason: "F7 lost card", idCheck: "F7 ID", feeReceipt: "" } as const;
    const stopped = await cards.cardAction(finance, pending.id, report);
    expect(stopped).toMatchObject({ stopped: true, codes: [] });
    await expect(cards.resolveCard(clerk, oldCode)).rejects.toMatchObject({ status: 404 });
    expect((await cards.exportPosList(admin)).csv).not.toContain(before.vipNumber);
    await expect(cards.cardAction(finance, pending.id, { action: "decide", requestId: stopped.pending!.id, approved: true, note: "" })).rejects.toMatchObject({ status: 403 });

    const replaced = await cards.cardAction(admin, pending.id, { action: "decide", requestId: stopped.pending!.id, approved: true, note: "" });
    expect(replaced).toMatchObject({ stopped: false, issueNumber: 2, vipNumber: before.vipNumber });
    expect(replaced.codes[0].code).not.toBe(oldCode);
    await expect(cards.resolveCard(clerk, oldCode)).rejects.toMatchObject({ status: 404 });

    // The POS still holds issue 2's list only after the next export; stopping it again marks that list stale.
    await cards.exportPosList(admin);
    const own = await cards.cardAction(admin, pending.id, report);
    expect((await cards.posStatus(admin)).stale).toEqual([before.vipNumber]);
    await expect(cards.cardAction(admin, pending.id, { action: "decide", requestId: own.pending!.id, approved: true, note: "mine" })).rejects.toMatchObject({ code: "second_person_required" });
    await cards.cardAction(superAdmin, pending.id, { action: "decide", requestId: own.pending!.id, approved: false, note: "F7 card was found" });
    expect((await cards.cardInfo(finance, pending.id)).codes[0].code).toBe(replaced.codes[0].code);
  }, 120_000);

  it("gives extra years, corrects points and changes a contact only with a second person's approval", async () => {
    if (!createdProduct) await setupFixtures();
    const fixtures = { schemeId: createdSchemeKey!, customerId: await ownCustomer("change") };
    const { contract } = await settleContract(fixtures);
    const pending = (await records.loadMemberships()).find((item) => item.contractId === contract.id)!;
    createdMembershipIds.push(pending.id);
    await membership.activate(admin, pending.id);
    const claimed = await membership.recordCardClaim(admin, pending.id);
    const waiting = async (kind: string) => (await changes.list(admin)).items.find((row) => row.membershipId === pending.id && row.kind === kind && row.status === "pending")!;
    const decide = (actor: typeof admin, requestId: string, note = "") => changes.act(actor, { action: "decide", requestIds: [requestId], approved: true, note });

    // Extra years: one notice applies once, and the end date moves by whole years.
    await expect(changes.uploadNotice(finance, Buffer.from("plain text"), "notice.txt")).rejects.toMatchObject({ status: 422 });
    const pdf = Buffer.from(`%PDF-1.4 F7 notice ${suffix}`);
    const { noticeId } = await changes.uploadNotice(finance, pdf, "notice.pdf");
    // The same file is the same notice, whatever it is named.
    expect((await changes.uploadNotice(finance, pdf, "copy.pdf")).noticeId).toBe(noticeId);
    const ask = { action: "request-years", years: 2, notice: noticeId, reason: "F7 goodwill", membershipIds: [pending.id] } as const;
    const preview = await changes.act(finance, { action: "preview-years", years: 2, notice: ask.notice, productCodes: [], membershipId: pending.id });
    const newEnd = addDaysToDate(addYearsToDate(addDaysToDate(claimed.validityEndDate!, 1)!, 2)!, -1);
    expect(preview.preview[0]).toMatchObject({ from: claimed.validityEndDate, to: newEnd, skipped: null });
    await changes.act(finance, { ...ask, membershipIds: [...ask.membershipIds] });
    await expect(changes.act(finance, { ...ask, membershipIds: [...ask.membershipIds] })).rejects.toMatchObject({ code: "nothing_to_add" });
    const years = await waiting("extra_years");
    await expect(decide(finance, years.id)).rejects.toMatchObject({ status: 403 });
    await decide(admin, years.id);
    expect((await records.loadMembership(pending.id))!.validityEndDate).toBe(newEnd);

    // Points: a signed entry on a released gift that can never take the balance below zero.
    const past = addYearsToDate(manilaToday(), -3)!;
    await db.dbWrite(`mutation($id: UUID!, $c: Date!) { membership_update(id: $id, data: { cardClaimDate: $c, fullSettlementDate: $c }) }`, { id: pending.id, c: past });
    const venues = await stayPoints.venues(clerk);
    const entered = await stayPoints.act(clerk, {
      action: "enter", membershipId: pending.id, venueId: venues[0].id, date: addYearsToDate(manilaToday(), -1)!,
      grossCentavos: 1_200_000, excludedCentavos: 0, holder: "primary", description: "F7 bill for correction",
    });
    await stayPoints.act(finance, { action: "approve", spendId: entered.spends.find((item) => item.status === "submitted")!.id });
    const fix = { action: "request-points", membershipId: pending.id, tranche: 1, bucket: "weekday", reason: "F7 wrong points", reference: "F7-DOC" } as const;
    await expect(changes.act(finance, { ...fix, points: -7_001 })).rejects.toMatchObject({ status: 422 });
    await changes.act(finance, { ...fix, points: -2_000 });
    await decide(admin, (await waiting("points_correction")).id);
    await changes.act(finance, { ...fix, points: 500 });
    await decide(admin, (await waiting("points_correction")).id);
    const ledger = (await stayPoints.list(finance)).find((item) => item.membershipId === pending.id)!.ledger!;
    expect(ledger.balances.spendableWeekday).toBe(5_500);
    expect(ledger.balances.forfeited).toBe(0);

    // Contact: the direct data correction is closed for card holders.
    await expect(customers.correctCustomer(admin, fixtures.customerId, { mobileNumber: "09171234567" } as never, "F7 direct edit")).rejects.toMatchObject({ code: "use_contact_change" });
    await changes.act(admin, { action: "request-contact", membershipId: pending.id, mobile: "09171234567", email: `f7-${suffix}@sample.afhomes.test`, idCheck: "F7 ID", reason: "F7 new phone" });
    const contact = await waiting("contact_change");
    await expect(decide(admin, contact.id, "mine")).rejects.toMatchObject({ code: "second_person_required" });
    await decide(superAdmin, contact.id);
    expect(await records.loadCustomer(fixtures.customerId)).toMatchObject({ mobileNumber: "09171234567", email: `f7-${suffix}@sample.afhomes.test` });
  }, 180_000);

  it("uploads POS bills once, leaving wrong rows out and every bill waiting for approval", async () => {
    if (!createdProduct) await setupFixtures();
    const fixtures = { schemeId: createdSchemeKey!, customerId: await ownCustomer("pos") };
    const { contract } = await settleContract(fixtures);
    const pending = (await records.loadMemberships()).find((item) => item.contractId === contract.id)!;
    createdMembershipIds.push(pending.id);
    const card = (await membership.activate(admin, pending.id)).cardId!;
    const venues = await stayPoints.venues(clerk);
    const day = addDaysToDate(manilaToday(), -1)!;

    // A bill typed by hand carries a system number, so the POS copy is caught by card, day, outlet and amount.
    await stayPoints.act(clerk, {
      action: "enter", membershipId: pending.id, venueId: venues[0].id, date: day,
      grossCentavos: 250_000, excludedCentavos: 0, holder: "primary", description: "F7 typed bill",
    });
    const line = (receipt: string, gross: number, points = 0) => `F7POS-${suffix}-${receipt},${day},${card},"${venues[0].name}",${gross},100,${points}`;
    const csv = ["receipt_no,date,vip_number,outlet,gross_amount,excluded_amount,points_amount", line("A", 5_000, 1_000), line("B", 2_500), line("C", 900, 800), line("D", 700)].join("\n");

    const preview = await pos.uploadPosFile(clerk, { fileName: "f7.csv", csv, save: false });
    expect(preview.saved).toBe(0);
    expect(preview.rows.map((row) => Boolean(row.error))).toEqual([false, true, true, false]);
    expect(preview.rows[0].countedCentavos).toBe(390_000);

    expect((await pos.uploadPosFile(clerk, { fileName: "f7.csv", csv, save: true })).saved).toBe(2);
    // The same receipts under another file name are refused.
    expect((await pos.uploadPosFile(clerk, { fileName: "renamed.csv", csv, save: true })).saved).toBe(0);
    const bills = (await records.loadMembershipSpends(pending.id)).spends;
    expect(bills).toHaveLength(3);
    expect(bills.every((bill) => bill.status === "submitted")).toBe(true);
    expect(bills.find((bill) => bill.verificationRef === `F7POS-${suffix}-A`)).toMatchObject({ amountCentavos: 390_000, excludedCentavos: 110_000 });
  }, 180_000);

  it("runs the hotel, entrance, counter, misuse, message and report work on one card", async () => {
    if (!createdProduct) await setupFixtures();
    await db.dbWrite(`mutation { vipRecord_deleteMany(all: true) }`);
    const fixtures = { schemeId: createdSchemeKey!, customerId: await ownCustomer("work") };
    const { contract } = await settleContract(fixtures);
    const pending = (await records.loadMemberships()).find((item) => item.contractId === contract.id)!;
    createdMembershipIds.push(pending.id);
    await membership.activate(admin, pending.id);
    await membership.recordCardClaim(admin, pending.id);
    const today = manilaToday();
    const run = (actor: typeof admin, area: Parameters<typeof work.actArea>[1], action: string, values: Record<string, string>, id: string | null = null) =>
      work.actArea(actor, area, { action, id, values });
    const rows = async (area: Parameters<typeof work.viewArea>[1]) => (await work.viewArea(admin, area)).rows;

    await run(admin, "settings", "room", { name: "F7 Room", price: "1000", from: today, units: "1" });
    await run(admin, "settings", "fees", { weekday: "200", weekend: "300", from: today });
    await run(admin, "settings", "counter", { name: "F7 Spa", hasOfficer: "true" });
    // A renamed counter replaces the old name, and a removed one is gone.
    const settings = async () => (await work.viewArea(admin, "settings")).settings!;
    await run(admin, "settings", "counter", { previous: "F7 Spa", name: "F7 Temp", hasOfficer: "true" });
    expect((await settings()).counters.map((item) => item.name)).toEqual(expect.not.arrayContaining(["F7 Spa"]));
    await run(admin, "settings", "remove", { what: "counter", key: "F7 Temp" });
    expect((await settings()).counters.map((item) => item.name)).not.toContain("F7 Temp");
    await run(admin, "settings", "counter", { name: "F7 Spa", hasOfficer: "true" });
    // Points pay for rooms, so only this counter takes them.
    await run(admin, "settings", "counter", { name: "F7 Hotel", hasOfficer: "true", hotelDesk: "true" });

    // Holidays are one list with Bookings: a removed day is gone there too, and adding it again brings it back.
    const { loadHolidayDates } = await import("@/server/repositories/booking");
    const [adopted] = await loadHolidayDates();
    expect((await settings()).holidays.map((item) => item.date)).toContain(adopted);
    await run(admin, "settings", "remove", { what: "holiday", key: adopted });
    expect(await loadHolidayDates()).not.toContain(adopted);
    await run(admin, "settings", "holiday", { date: adopted });
    expect(await loadHolidayDates()).toContain(adopted);
    const { auditEvents } = await db.dbRead<{ auditEvents: { details: { newValue?: string } }[] }>("query { auditEvents(where: { action: { eq: \"VIP_SETTING_CHANGED\" } }, orderBy: [{ occurredAt: DESC }], limit: 2) { details } }");
    expect(auditEvents.map((event) => event.details.newValue)).toEqual([`Holiday added: ${adopted}`, expect.stringContaining(`Holiday removed: ${adopted}`)]);
    await run(admin, "settings", "pos", { format: "MM/DD/YYYY" });
    expect((await settings()).posDateFormat).toBe("MM/DD/YYYY");
    await run(admin, "settings", "pos", { format: "YYYY-MM-DD" });

    // Give the card a released gift, then book two nights with it.
    const past = addYearsToDate(today, -3)!;
    await db.dbWrite(`mutation($id: UUID!, $c: Date!) { membership_update(id: $id, data: { cardClaimDate: $c, fullSettlementDate: $c }) }`, { id: pending.id, c: past });
    const venues = await stayPoints.venues(clerk);
    const entered = await stayPoints.act(clerk, { action: "enter", membershipId: pending.id, venueId: venues[0].id, date: addYearsToDate(today, -1)!, grossCentavos: 1_200_000, excludedCentavos: 0, holder: "primary", description: "F7 bill for stay" });
    await stayPoints.act(finance, { action: "approve", spendId: entered.spends.find((item) => item.status === "submitted")!.id });
    const spendable = async () => {
      const balances = (await stayPoints.list(finance)).find((item) => item.membershipId === pending.id)!.ledger!.balances;
      return balances.spendableWeekday + balances.spendableWeekend;
    };
    expect(await spendable()).toBe(10_000);
    const booked = await run(clerk, "stays", "book", { card: pending.id, room: "F7 Room", checkIn: today, nights: "2", guest: "", pay: "points" });
    expect(booked.slip).toContain("HS-");
    const held = await spendable();
    expect(held).toBeLessThan(10_000);
    // One room of this kind, so a second booking on the same night is refused.
    await expect(run(clerk, "stays", "book", { card: pending.id, room: "F7 Room", checkIn: today, nights: "1", guest: "", pay: "discount" })).rejects.toMatchObject({ code: "room_full" });
    const stay = (await rows("stays"))[0];
    // Points need two people: whoever booked the stay does not check it in.
    await expect(run(clerk, "stays", "check-in", { idChecked: "true" }, stay.id)).rejects.toMatchObject({ code: "second_person_required" });
    await run(admin, "stays", "check-in", { idChecked: "true" }, stay.id);
    await run(clerk, "stays", "check-out", { stayed: "1" }, stay.id);
    expect(await spendable()).toBeGreaterThan(held);

    // Entrance: companions pay, the second visit is marked, and a closed day takes nothing more.
    const visit = { card: pending.id, qr: "", idChecked: "true", holders: "1", companions: "2", reEntry: "" };
    // Two companions at the day's fee less the card's 15% VIP discount.
    const fee = [0, 6].includes(new Date(`${today}T00:00:00Z`).getUTCDay()) || (await loadHolidayDates()).includes(today) ? 300 : 200;
    // The desk lists the card with what the gate screen needs, and a scanned printed card finds it.
    const desk = (await work.viewArea(admin, "entrance")).desk!;
    const atDesk = desk.cards.find((item) => item.membershipId === pending.id)!;
    expect(atDesk).toMatchObject({ problem: null, discountPercent: 15 });
    expect(desk.feeCentavos).toBe(fee * 100);
    await cards.cardInfo(admin, pending.id);
    const printed = (await records.loadMembership(pending.id))!.cardState!.qr!.primary;
    expect((await run(admin, "entrance", "scan", { qr: printed })).card).toBe(pending.id);
    // Re-entry is free only for an overnight visit already on record.
    const reEntry = { ...visit, reEntry: "true" };
    await expect(run(admin, "entrance", "visit", reEntry)).rejects.toMatchObject({ code: "no_overnight_visit" });
    const tomorrow = new Date(Date.parse(`${today}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
    expect((await run(admin, "entrance", "visit", { ...visit, departure: tomorrow })).slip).toContain(String(fee * 2 * 0.85));
    const again = await run(superAdmin, "entrance", "visit", visit);
    expect(again.message).toContain("already came in");
    expect(again.ticket).toMatchObject({ holders: 1, companions: 2, level: `F7 Product ${suffix}`, feeCentavos: Math.round(fee * 2 * 0.85 * 100) });

    await expect(run(admin, "entrance", "visit", { ...visit, departure: addDaysToDate(today, 31)! })).rejects.toMatchObject({ status: 422 });
    // Whoever recorded a visit does not void it.
    const mistake = (await run(admin, "entrance", "visit", visit)).ticket!.slip;
    const visitRow = async (slip: string) => (await rows("entrance")).find((row) => row.details.some((item) => item.label === "Slip" && item.value === slip))!.id;
    await expect(run(admin, "entrance", "void", { reason: "F7 test" }, await visitRow(mistake))).rejects.toMatchObject({ code: "second_person_required" });
    await run(superAdmin, "entrance", "void", { reason: "F7 test" }, await visitRow(mistake));

    // Counter: the officer who approved cannot collect; the POS lines and daily check are recorded.
    const slip = await run(admin, "counter", "slip", { card: pending.id, counter: "F7 Spa", type: "discount", amount: "500", idChecked: "true" });
    const slipRow = (await rows("counter")).find((row) => row.kind === "Slip")!;
    await expect(run(admin, "counter", "collect", { method: "cash", collected: "100" }, slipRow.id)).rejects.toMatchObject({ code: "same_person" });
    await run(superAdmin, "counter", "collect", { method: "cash", collected: "100" }, slipRow.id);
    const number = /VS-\d{8}-\d{4}/.exec(slip.slip!)![0];
    const before = await spendable();
    await expect(run(admin, "counter", "slip", { card: pending.id, counter: "F7 Spa", type: "points", amount: "300", idChecked: "true" })).rejects.toMatchObject({ code: "points_rooms_only" });
    await run(admin, "counter", "slip", { card: pending.id, counter: "F7 Hotel", type: "points", amount: "300", idChecked: "true" });
    expect(await spendable()).toBe(before - 300);
    const paid = (await rows("counter")).find((row) => row.kind === "Slip" && row.summary.includes("300"))!;
    await expect(run(admin, "counter", "void", { reason: "F7 wrong amount" }, paid.id)).rejects.toMatchObject({ code: "second_person_required" });
    await run(superAdmin, "counter", "void", { reason: "F7 wrong amount" }, paid.id);
    expect(await spendable()).toBe(before);
    const lines = `Date,Time,Counter,Bill No,Cashier,Authorised By,Line Type,Amount,Reference,Card No\n${today},10:00,F7 Spa,B1,A,B,VIP Discount,500,${number},X\n${today},10:01,F7 Spa,B2,A,A,VIP Discount,10,,X`;
    expect((await run(finance, "counter", "pos-check", { file: lines })).message).toContain("problem");
    const slashed = lines.replaceAll(today, today.replace(/(\d+)-(\d+)-(\d+)/, "$2/$3/$1"));
    await expect(run(finance, "counter", "pos-check", { file: slashed })).rejects.toMatchObject({ status: 422 });
    await expect(run(finance, "counter", "daily", { date: today, sales: "100", cash: "90", card: "0", ewallet: "0", vip: "0", other: "0", note: "" })).rejects.toMatchObject({ status: 422 });

    // No more people than the overnight visit recorded.
    await expect(run(admin, "entrance", "visit", { ...reEntry, companions: "3" })).rejects.toMatchObject({ code: "no_overnight_visit" });
    const back = await run(admin, "entrance", "visit", reEntry);
    expect(back.slip).toContain("Re-entry of slip");
    await expect(run(superAdmin, "entrance", "void", { reason: "F7 test" }, await visitRow(back.ticket!.originalSlip!))).rejects.toMatchObject({ code: "has_re_entry" });
    // Three visits of one cardholder and two companions are nine tickets, not three.
    await expect(run(admin, "entrance", "close", { date: today, tickets: "3", cash: String(fee * 2 * 0.85 * 2), card: "0", ewallet: "0", note: "" })).rejects.toMatchObject({ status: 422 });
    // Nothing is paid yet, so no cash is expected. The one who recorded a visit cannot mark it paid, unless a Super Administrator.
    expect((await run(admin, "entrance", "count", { date: today })).expected).toEqual({ cashCentavos: 0 });
    const day = async () => (await work.viewArea(admin, "entrance")).desk!.days.find((item) => item.date === today)!;
    expect(await day()).toMatchObject({ tickets: 9, cardCentavos: 0 });
    const [slipA, slipB] = (await day()).unpaid.map((item) => item.slip);
    const paying = (await rows("entrance")).filter((row) => row.kind === "Visit");
    const idOf = (slip: string) => paying.find((row) => row.details.some((item) => item.label === "Slip" && item.value === slip))!.id;
    await expect(run(admin, "entrance", "pay", { method: "cash" }, idOf(slipB))).rejects.toMatchObject({ code: "same_person" });
    await run(superAdmin, "entrance", "pay", { method: "cash" }, idOf(slipA));
    // An unpaid guest needs a note even when the cash typed would cover the fees.
    const each = fee * 2 * 0.85;
    await expect(run(admin, "entrance", "close", { date: today, cash: String(each * 2), note: "" })).rejects.toMatchObject({ status: 422 });
    await run(superAdmin, "entrance", "pay", { method: "ewallet" }, idOf(slipB));
    await run(superAdmin, "entrance", "pay", { method: "card" }, idOf(slipB));
    expect(await day()).toMatchObject({ cardCentavos: Math.round(each * 100), ewalletCentavos: 0, unpaid: [] });
    await expect(run(admin, "entrance", "close", { date: today, cash: "0", note: "" })).rejects.toMatchObject({ status: 422 });
    await run(admin, "entrance", "close", { date: today, cash: String(each), note: "" });
    await expect(run(superAdmin, "entrance", "pay", { method: "cash" }, idOf(slipA))).rejects.toMatchObject({ code: "day_closed" });
    await expect(run(admin, "entrance", "count", { date: today })).rejects.toMatchObject({ code: "day_closed" });

    // Points of a finished day are signed once, by someone who recorded none of them, and again when an entry is added.
    const yesterday = addDaysToDate(today, -1)!;
    await expect(run(finance, "reports", "sign-points", { checked: "true" }, today)).rejects.toMatchObject({ status: 422 });
    const addEntry = (actor: typeof admin) => db.dbWrite("mutation($d: AuditEvent_Data!) { auditEvent_insert(data: $d) }", { d: { id: crypto.randomUUID().replaceAll("-", ""), actorId: actor.userId, action: "HOTEL_STAY_BOOKED", entityType: "membership", entityId: pending.id, occurredAt: `${yesterday}T04:00:00Z`, details: { module: "membership", displayReference: "F7-DAY" } } });
    await addEntry(admin);
    await expect(run(admin, "reports", "sign-points", { checked: "true" }, yesterday)).rejects.toMatchObject({ code: "same_person" });
    await run(finance, "reports", "sign-points", { checked: "true" }, yesterday);
    await expect(run(finance, "reports", "sign-points", { checked: "true" }, yesterday)).rejects.toMatchObject({ code: "already_signed" });
    await addEntry(admin);
    expect((await work.viewArea(finance, "reports")).rows.find((row) => row.id === yesterday)).toMatchObject({ status: "Changed After Signing" });
    await run(finance, "reports", "sign-points", { checked: "true" }, yesterday);
    await expect(run(clerk, "reports", "sign-points", { checked: "true" }, yesterday)).rejects.toMatchObject({ status: 403 });
    await expect(run(admin, "entrance", "visit", visit)).rejects.toMatchObject({ code: "day_closed" });

    // Misuse: no decision while the member still has time to answer; a second finding suspends companions.
    const open = { card: pending.id, type: "public_offer", date: today, evidence: "F7 post", noticeDate: today };
    await run(admin, "cases", "open", open);
    const first = (await rows("cases")).find((row) => row.status === "Open")!;
    await expect(run(admin, "cases", "decide", { finding: "yes", reason: "F7" }, first.id)).rejects.toMatchObject({ code: "answer_time" });
    await run(admin, "cases", "answer", { answer: "F7 answer" }, first.id);
    await run(admin, "cases", "decide", { finding: "yes", reason: "F7" }, first.id);
    await run(admin, "cases", "open", open);
    const second = (await rows("cases")).find((row) => row.status === "Open")!;
    await run(admin, "cases", "answer", { answer: "F7 answer" }, second.id);
    await run(admin, "cases", "decide", { finding: "yes", reason: "F7" }, second.id);
    expect((await records.loadMembership(pending.id))!.cardState!.companion!.status).toBe("suspended");

    // Messages: each event is logged once, however often the job runs, and nothing is really sent here.
    await messages.runNotices(admin);
    await messages.runNotices(null);
    const logged = (await rows("messages")).filter((row) => row.kind.toLowerCase() === "points released" && row.title.includes(" work "));
    expect(logged).toHaveLength(1);
    await run(admin, "messages", "qr", { card: pending.id });
    expect((await records.loadMembership(pending.id))!.cardState!.pointsQr!.weekday).toMatch(/^AFPTS-/);
    expect(messages.scheduleAllowed("anything")).toBe(false);

    expect((await run(admin, "reports", "points", { month: today.slice(0, 7) })).file!.content).toContain("used");
    expect((await run(admin, "reports", "entrance", { year: today.slice(0, 4) })).file!.content).toContain("companions");

    // Upgrade points only go to a card that replaced one with held points.
    await expect(changes.act(admin, { action: "request-upgrade", membershipId: pending.id, weekday: 1, weekend: 0, agreement: "F7", reason: "F7" })).rejects.toMatchObject({ code: "nothing_held" });
    await expect(run(clerk, "cases", "open", open)).rejects.toMatchObject({ status: 403 });
  }, 240_000);
});
