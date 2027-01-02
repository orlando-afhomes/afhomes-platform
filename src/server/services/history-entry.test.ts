// @vitest-environment node
// Old sellers and VIP sales (owner decisions 2026-12-13 and 2026-12-14): typed, approved by another person, saved once, and never a commission.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { peso } from "@/data/seed/catalog";
import { METHOD_UNKNOWN, rowRef, type OldBatchView, type OldInput, type OldPerson, type OldReceipt, type OldRecordsAction, type OldSale, type OldSeller } from "@/modules/history/types";
import { configureEmulatorEnv, emulatorsUp, sessionCookieFor } from "@/server/testing/emulator";
import { account } from "@/server/testing/sample-accounts";
import { addYearsToDate, manilaToday } from "@/shared/lib/dates";

configureEmulatorEnv();
const up = await emulatorsUp();

describe.skipIf(!up)("old records on the emulators", () => {
  type Actor = Awaited<ReturnType<typeof import("@/server/auth/actor").requireActor>>;
  let old: typeof import("@/server/services/history-entry");
  let loadRows: typeof import("@/server/services/history-rows").loadRows;
  let db: typeof import("@/server/db");
  let cleanup: typeof import("@/server/services/data-cleanup");
  let payments: typeof import("@/server/services/payments");
  let admin: Actor, superAdmin: Actor, clerk: Actor, finance: Actor;
  const today = manilaToday();
  const tag = String(Date.now()).slice(-6);
  // High sequences of old months, so nothing else in the test data shares them.
  let next = 20_000 + (Date.now() % 50_000);
  const vip = (level = "B1", code = "T04", month = "2506") => `${month}10${String((next += 1)).padStart(5, "0")}${level}${code}S`;
  let aaNext = 2_000 + (Date.now() % 7_000);
  const aa = (kind = "AAI", month = "2504") => `${kind}${month}${String((aaNext += 1)).slice(-4).padStart(4, "0")}`;
  const batches: string[] = [];
  const kept: string[] = [];
  const members: { id: string; name: string }[] = [];
  const customers: { id: string; name: string }[] = [];
  let sellerId = "";
  let wasOn = false;

  const act = (actor: Actor, input: OldRecordsAction) => old.actOnOldRecords(actor, input);
  const view = (actor: Actor, id: string) => old.oldBatch(actor, id);
  const person = (firstName: string, more: Partial<OldPerson> = {}): OldPerson => ({ firstName: `${firstName}${tag}`, middleName: "", lastName: "Oldtest", suffix: "", mobile: "", email: "", birthDate: "", ...more });
  const receipt = (number: string, amount: number, date = "2025-06-10"): OldReceipt => ({ number: `OLD-${tag}-${number}`, noNumber: false, date, amountCentavos: peso(amount), method: "Cash", purpose: "installment" });
  const sale = (more: Partial<OldSale> = {}): OldSale => ({
    different: [], confirmed: [], customerId: "", person: person("Ana"), customerNumber: "", vipNumber: vip(), contractDate: "2025-06-10", productCode: "B1", schemeId: "scheme-installment-4m", classification: "S",
    priceCentavos: peso(72_000), reservationCentavos: peso(10_000), downCentavos: 0, months: 4, dueDates: {}, validityYears: 7, raNumber: "", sellerId, referrerId: "", receipts: [], receiptNote: "",
    card: "none", activationDate: "", claimDate: "", endDate: "", padDate: "", padStay: false, gifts: [], ...more,
  });
  const seller = (name: string, designation: OldSeller["designation"], parentId: string, more: Partial<OldSeller> = {}): OldSeller => ({
    different: [], confirmed: [], memberId: "", person: person(name), designation, parentId, teamName: "", aaNumber: aa(designation === "OST" ? "AAO" : "AAI"), startDate: "2025-04-10", validUntil: "2026-04-10", previous: [], endedOn: "", endReason: "", ...more,
  });

  /** Creates a batch, types every record, and enters official totals that agree. */
  async function typed(actor: Actor, kind: "accreditation" | "sale", inputs: OldInput[]): Promise<OldBatchView> {
    const { batchId } = await act(actor, { action: "create-batch", title: `Old test ${tag}`, kind });
    batches.push(batchId!);
    for (const input of inputs) await act(actor, { action: "save-row", batchId: batchId!, version: (await view(actor, batchId!)).version, rowId: null, input });
    const batch = await view(actor, batchId!);
    const { rows, receipts, priceCentavos, paidCentavos } = batch.totals;
    await act(actor, { action: "save-official", batchId: batchId!, version: batch.version, official: { rows, receipts, priceCentavos, paidCentavos, source: "Signed report" }, note: "" });
    return view(actor, batchId!);
  }
  const submit = async (batch: OldBatchView) => { await act(clerk, { action: "submit", batchId: batch.id, version: batch.version }); return view(admin, batch.id); };
  const approve = async (batch: OldBatchView) => act(admin, { action: "decide", batchId: batch.id, version: batch.version, decision: "approve", reason: "" });
  async function savedSale(input: OldSale) {
    const batch = await submit(await typed(clerk, "sale", [input]));
    kept.push(input.vipNumber);
    expect(await approve(batch)).toMatchObject({ saved: 1, failed: 0, remaining: 0 });
    return records(batch.id);
  }
  async function records(batchId: string) {
    const [row] = await loadRows(batchId);
    const { contractId, saleId, customerId } = row.payload as { contractId: string; saleId: string; customerId: string };
    if (!customers.some((item) => item.id === customerId)) customers.push({ id: customerId, name: row.customerName });
    return { row, contractId, saleId, customerId };
  }
  const commissionsOf = async (saleId: string) => (await db.listAll("commissions", "id", { where: "{ sale: { id: { eq: $id } } }", variableDefinitions: "$id: UUID!", variables: { id: saleId } })).length;
  const pay = async (contractId: string, amount: number) => payments.verifyPayment(finance, (await payments.submitPayment(clerk, { contractId, purpose: "installment", method: "Cash", amountCentavos: peso(amount), paidDate: today })).id);

  beforeAll(async () => {
    old = await import("@/server/services/history-entry");
    ({ loadRows } = await import("@/server/services/history-rows"));
    db = await import("@/server/db");
    cleanup = await import("@/server/services/data-cleanup");
    payments = await import("@/server/services/payments");
    const auth = await import("@/server/auth/actor");
    const session = await import("@/app/api/v1/session/route");
    const sign = async (id: string) => (await auth.resolveActorFromSessionCookie(await sessionCookieFor(session.POST, account(id).email, account(id).password)))!;
    [admin, superAdmin, clerk, finance] = [await sign("sample-admin"), await sign("sample-super-orlando"), await sign("sample-clerk"), await sign("sample-finance")];
    wasOn = (await cleanup.getPurgeSettings(superAdmin)).testingMode;
    await cleanup.setTestingMode(superAdmin, true);
  }, 60_000);

  afterAll(async () => {
    if (!up) return;
    for (const { id, name } of customers) await cleanup.purgeCustomer(superAdmin, { customerId: id, confirmation: name, reason: "Old records test" }).catch((error) => console.error("customer left behind", error.message));
    for (const { id, name } of [...members].reverse()) await cleanup.purgeMember(superAdmin, { memberId: id, confirmation: name, reason: "Old records test" }).catch((error) => console.error("seller left behind", error.message));
    await db.dbWrite("mutation($ids: [UUID!]!) { historyBatchRow_deleteMany(where: { batch: { id: { in: $ids } } }) historyBatch_deleteMany(where: { id: { in: $ids } }) }", { ids: batches });
    await db.dbWrite(`mutation($numbers: [String!]!, $paper: String!) { issuedNumberReservation_deleteMany(where: { number: { in: $numbers } }) papers: issuedNumberReservation_deleteMany(where: { number: { startsWith: $paper } }) }`, { numbers: kept, paper: `OLD-${tag}` });
    await db.dbWrite(`mutation { closedMonth_deleteMany(where: { month: { in: ["2025-02"] } }) monthLock_updateMany(where: { month: { in: ["2025-02", "2025-03"] } }, data: { closedAt: null }) }`);
    await cleanup.setTestingMode(superAdmin, wasOn);
  }, 300_000);

  it("saves a whole selling line in order, with the exact old numbers", async () => {
    const { batchId } = await act(clerk, { action: "create-batch", title: `Old sellers ${tag}`, kind: "accreditation" });
    batches.push(batchId!);
    const add = async (input: OldSeller) => (await act(clerk, { action: "save-row", batchId: batchId!, version: (await view(clerk, batchId!)).version, rowId: null, input })).rowId!;
    const top = seller("Victor", "SVD", "", { teamName: "Old Team" });
    const svd = await add(top);
    const ssm = await add(seller("Sara", "SSM", rowRef(svd)));
    const sm = await add(seller("Mario", "SM", rowRef(ssm), { previous: [{ number: aa("AAI", "2501"), date: "2025-01-10", replacedOn: "2025-04-10" }] }));
    const ost = await add(seller("Olga", "OST", rowRef(sm), { endedOn: "2025-09-01", endReason: "Resigned" }));
    let batch = await view(clerk, batchId!);
    expect(batch.rowsView.flatMap((row) => row.check!.errors)).toEqual([]);
    await expect(act(clerk, { action: "submit", batchId: batchId!, version: batch.version })).rejects.toMatchObject({ status: 422 });
    await act(clerk, { action: "save-official", batchId: batchId!, version: batch.version, official: { rows: 5, receipts: 0, priceCentavos: 0, paidCentavos: 0, source: "Logbook" }, note: "" });
    batch = await view(clerk, batchId!);
    await expect(act(clerk, { action: "submit", batchId: batchId!, version: batch.version })).rejects.toMatchObject({ status: 422 });
    await act(clerk, { action: "save-official", batchId: batchId!, version: batch.version, official: { rows: 5, receipts: 0, priceCentavos: 0, paidCentavos: 0, source: "Logbook" }, note: "One seller was written twice" });
    const ready = await submit(await view(clerk, batchId!));
    for (const input of (await loadRows(batchId!)).map((row) => row.payload as unknown as OldSeller)) kept.push(input.aaNumber, ...input.previous.map((item) => item.number));
    expect(await approve(ready)).toEqual({ saved: 4, failed: 0, remaining: 0 });
    const rows = await loadRows(batchId!);
    for (const row of [svd, ssm, sm, ost].map((id) => rows.find((item) => item.id === id)!)) members.push({ id: row.savedRecordId!, name: row.customerName });
    sellerId = members[2].id;
    const { loadAccreditations, loadMembers } = await import("@/server/repositories/sales-network");
    const all = await loadMembers();
    expect(all.find((item) => item.id === members[0].id)).toMatchObject({ aaNumber: top.aaNumber, designation: "SVD", teamName: "Old Team", status: "active" });
    expect(all.find((item) => item.id === members[3].id)).toMatchObject({ parentId: members[2].id, branchId: all.find((item) => item.id === members[0].id)!.branchId, status: "inactive" });
    const own = (await loadAccreditations()).filter((item) => members.some((entry) => entry.id === item.memberId));
    expect(own.find((item) => item.memberId === members[2].id)).toMatchObject({ originalAccreditationDate: "2025-01-10", effectiveDate: "2025-04-10", expiryDate: "2026-04-10" });
    expect(own.find((item) => item.memberId === members[3].id)).toMatchObject({ adminStatus: "revoked", endDate: "2025-09-01" });
    // No name or contact detail of the paper stays in the batch payload.
    expect(JSON.stringify(rows.map((row) => row.payload))).not.toContain("Oldtest");
  }, 120_000);

  it("lets nobody who typed in a batch approve it, not even a Super Administrator", async () => {
    const batch = await typed(superAdmin, "sale", [sale({ person: person("Ben", { mobile: `0918${tag}1`, email: `ben${tag}@example.test`, birthDate: "1990-01-02" }) })]);
    await act(clerk, { action: "create-batch", title: "x", kind: "sale" }).then(({ batchId }) => batches.push(batchId!));
    await act(superAdmin, { action: "submit", batchId: batch.id, version: batch.version });
    const ready = await view(superAdmin, batch.id);
    expect(ready.can).toMatchObject({ decide: false, ownBatch: true });
    await expect(act(superAdmin, { action: "decide", batchId: batch.id, version: ready.version, decision: "approve", reason: "" })).rejects.toMatchObject({ code: "second_person_required" });
    await expect(act(clerk, { action: "decide", batchId: batch.id, version: ready.version, decision: "approve", reason: "" })).rejects.toMatchObject({ status: 404 });
    await expect(old.oldRecords(finance)).rejects.toMatchObject({ status: 403 });
    await act(admin, { action: "decide", batchId: batch.id, version: ready.version, decision: "reject", reason: "Wrong paper" });
    // The name stays readable in the list; the contact details are gone.
    expect((await loadRows(batch.id))[0].payload!.person).toMatchObject({ mobile: "", email: "", birthDate: "" });
  }, 60_000);

  it("saves once when two people save together, and a clash leaves nothing of that record", async () => {
    const clash = receipt("clash", 1_000);
    const first = sale({ person: person("Carla", { mobile: `0917${tag}1` }), receipts: [receipt("c1", 10_000), receipt("c2", 5_000, "2025-07-10")] });
    const second = sale({ person: person("Dino"), receipts: [clash] });
    const third = sale({ person: person("Ella"), receipts: [{ ...receipt("", 2_000), number: "", noNumber: true, method: METHOD_UNKNOWN }], receiptNote: "Booklet lost" });
    const batch = await submit(await typed(clerk, "sale", [first, second, third]));
    kept.push(first.vipNumber, second.vipNumber, third.vipNumber);
    // The number is used between the check and the saving.
    await db.dbWrite("mutation($d: IssuedNumberReservation_Data!) { issuedNumberReservation_insert(data: $d) }", { d: { numberType: "OR", number: clash.number.toUpperCase(), month: "9901", sequence: next } }).catch(() => undefined);
    await db.dbWrite("mutation($id: UUID!, $by: UUID!, $at: Timestamp!) { historyBatch_update(id: $id, data: { status: \"approved\", approvedById: $by, approvedAt: $at }) }", { id: batch.id, by: admin.userId, at: new Date().toISOString() });
    const results = await Promise.all([act(admin, { action: "save-remaining", batchId: batch.id }), act(admin, { action: "save-remaining", batchId: batch.id })]);
    expect(results[0].saved! + results[1].saved!).toBe(2);
    const rows = await loadRows(batch.id);
    for (const row of rows.filter((item) => item.savedRecordId)) customers.push({ id: String(row.payload!.customerId), name: row.customerName });
    const lost = rows.find((row) => !row.savedRecordId)!;
    expect(lost.customerName).toContain("Dino");
    expect(lost.lastError).toContain("already used");
    for (const [input, count] of [[first, 1], [second, 0], [third, 1]] as const) expect(await db.listAll("contracts", "id", { where: "{ vipNumber: { eq: $n } }", variableDefinitions: "$n: String!", variables: { n: input.vipNumber } })).toHaveLength(count);
    const { loadPaymentsOfContract } = await import("@/server/repositories/records");
    const contractId = String(rows[0].payload!.contractId);
    expect((await loadPaymentsOfContract(contractId, null)).map((item) => [item.documentNo, item.amountCentavos, item.countedDate, item.status])).toEqual(expect.arrayContaining([[first.receipts[0].number.toUpperCase(), peso(10_000), "2025-06-10", "verified"], [first.receipts[1].number.toUpperCase(), peso(5_000), "2025-07-10", "verified"]]));
    // What was not saved goes to a new draft; the people who typed it still cannot approve it.
    const { batchId } = await act(admin, { action: "move-failed", batchId: batch.id, version: (await view(admin, batch.id)).version });
    batches.push(batchId!);
    expect(await view(admin, batchId!)).toMatchObject({ status: "draft", rows: 1, can: { ownBatch: true, decide: false } });
    expect((await view(admin, batch.id)).rows).toBe(2);
  }, 120_000);

  it("keeps closed months closed, also when one closes while saving", async () => {
    await db.dbWrite("mutation($d: ClosedMonth_Data!) { closedMonth_insert(data: $d) }", { d: { month: "2025-02", closedById: admin.userId, closedAt: new Date().toISOString(), snapshot: {} } });
    const closed = await typed(clerk, "sale", [sale({ person: person("Fe"), contractDate: "2025-02-10", receipts: [receipt("f1", 1_000, "2025-02-10")] })]);
    await expect(act(clerk, { action: "submit", batchId: closed.id, version: closed.version })).rejects.toMatchObject({ code: "not_ready" });
    const late = sale({ person: person("Gil"), receipts: [receipt("g1", 1_000, "2025-03-10")] });
    const batch = await submit(await typed(clerk, "sale", [late]));
    await db.dbWrite(`mutation($at: Timestamp!) { monthLock_upsert(data: { month: "2025-03", closedAt: $at }) }`, { at: new Date().toISOString() });
    expect(await approve(batch)).toMatchObject({ saved: 0, failed: 1 });
    expect((await loadRows(batch.id))[0].lastError).toContain("just closed");
    expect(await db.listAll("contracts", "id", { where: "{ vipNumber: { eq: $n } }", variableDefinitions: "$n: String!", variables: { n: late.vipNumber } })).toEqual([]);
  }, 60_000);

  it("never makes a commission for an old sale, and lists it for a decision", async () => {
    const { contractId, saleId, row } = await savedSale(sale({ person: person("Hana"), receipts: [receipt("h1", 21_600)] }));
    const stages = async () => (await old.oldRecords(admin)).decisions.filter((item) => item.contractId === contractId).map((item) => item.stage);
    expect(await commissionsOf(saleId)).toBe(0);
    expect(await stages()).toEqual([]);
    await pay(contractId, 10_800);
    expect(await stages()).toEqual(["40"]);
    await act(admin, { action: "handled", rowId: row.id, stage: "40", note: "Paid on paper" });
    expect(await stages()).toEqual([]);
    await pay(contractId, 39_600);
    expect(await stages()).toEqual(["100"]);
    expect(await commissionsOf(saleId)).toBe(0);
    const { loadMemberships } = await import("@/server/repositories/records");
    expect((await loadMemberships()).filter((item) => item.contractId === contractId)).toMatchObject([{ status: "pending" }]);
    const { requestTierChange } = await import("@/server/services/tier-change");
    await expect(requestTierChange(admin, contractId, { productCode: "S1", schemeId: "scheme-installment-4m", reason: "Test" } as never)).rejects.toMatchObject({ code: "old_record" });
  }, 120_000);

  it("keeps the card dates and the points that are left, also after reading twice", async () => {
    const claimDate = "2025-07-05";
    const input = sale({
      person: person("Ivy"), vipNumber: vip("B1", "C01"), schemeId: "scheme-spot-cash", priceCentavos: peso(54_000), months: 0, receipts: [receipt("i1", 54_000)], card: "active", activationDate: "2025-06-20", claimDate,
      endDate: addYearsToDate(claimDate, 7)!, padDate: "2025-08-01", gifts: [{ weekday: 1_500, weekend: 3_000 }, { weekday: 7_000, weekend: 0 }],
    });
    const { contractId } = await savedSale(input);
    const points = await import("@/server/services/stay-points");
    const read = async () => (await points.list(admin)).find((item) => item.cardId === input.vipNumber)!;
    const before = await read();
    expect(before).toMatchObject({ status: "active", cardClaimDate: claimDate });
    const expected = { spendableWeekday: 8_500, spendableWeekend: 3_000 };
    expect(before.ledger!.balances).toMatchObject(expected);
    expect((await read()).ledger!.balances).toMatchObject(expected);
    const { loadMemberships } = await import("@/server/repositories/records");
    expect((await loadMemberships()).find((item) => item.contractId === contractId)).toMatchObject({ status: "active", activationDate: "2025-06-20", fullSettlementDate: "2025-06-10", validityEndDate: input.endDate });
  }, 60_000);

  it("can enter a deleted old sale again with the same numbers", async () => {
    const input = sale({ person: person("Jun"), receipts: [receipt("j1", 20_000)] });
    const first = await savedSale(input);
    await cleanup.purgeSale(superAdmin, { saleId: first.saleId, confirmation: input.vipNumber, reason: "Old records test" });
    const [row] = await loadRows((first.row as { batch: { id: string } }).batch.id);
    expect(row).toMatchObject({ customerName: "Deleted", payload: null });
    const again = await savedSale({ ...input, customerId: first.customerId });
    expect(again.contractId).not.toBe(first.contractId);
    expect(again.customerId).toBe(first.customerId);
  }, 120_000);

  it("never gives a number that was used on paper, and lets it become a full record", async () => {
    const number = vip("B1", "T04", "2505");
    kept.push(number);
    expect((await act(admin, { action: "check-numbers", type: "VIP", numbers: [number, "ABC"] })).lines!.map((line) => line.state)).toEqual(["new", "wrong"]);
    await expect(act(clerk, { action: "keep-numbers", type: "VIP", numbers: [number], note: "Logbook", confirmed: false })).rejects.toMatchObject({ status: 403 });
    expect(await act(admin, { action: "keep-numbers", type: "VIP", numbers: [number], note: "Logbook", confirmed: false })).toMatchObject({ saved: 1 });
    expect((await act(admin, { action: "check-numbers", type: "VIP", numbers: [number] })).lines![0].state).toBe("kept");
    await savedSale(sale({ person: person("Kim"), vipNumber: number, contractDate: "2025-05-10" }));
    expect((await act(admin, { action: "check-numbers", type: "VIP", numbers: [number] })).lines![0].state).toBe("used");
    const now = `${today.slice(2, 4)}${today.slice(5, 7)}${today.slice(8)}99998B1T04S`;
    expect((await act(admin, { action: "keep-numbers", type: "VIP", numbers: [now], note: "Logbook", confirmed: false })).ask).toContain("from this month");
  }, 60_000);
});
