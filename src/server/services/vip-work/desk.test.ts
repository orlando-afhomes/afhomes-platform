// @vitest-environment node
// VIP counters on the real local database: hotel money, paper slips after an outage, scanning a card, and sending an email once.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ROLE_TEMPLATES } from "@/modules/identity/role-templates";
import type { Actor } from "@/server/auth/actor";
import { configureEmulatorEnv, emulatorsUp } from "@/server/testing/emulator";
import { addDaysToDate, addYearsToDate, manilaToday } from "@/shared/lib/dates";

configureEmulatorEnv();
const up = await emulatorsUp();

describe.skipIf(!up)("VIP desk work (emulators)", () => {
  let db: typeof import("@/server/db");
  let work: typeof import("./dispatch");
  let email: typeof import("./email");
  let records: typeof import("@/server/repositories/records");

  const today = manilaToday();
  const day = (count: number) => addDaysToDate(today, count)!;
  const suffix = Date.now();
  const uuid = () => crypto.randomUUID().replaceAll("-", "");
  const made = { customers: [] as string[], contracts: [] as string[], memberships: [] as string[] };
  const SETTINGS = ["setting:hotel", "setting:counter", "setting:entrance"];
  let kept: Record<string, unknown>[] = [];
  let before = new Set<string>();
  let sequence = 0;
  type Card = { id: string; customerId: string; contractId: string; vip: string };

  /** People with one job each, made from the role templates. The audit trail needs real accounts, so they borrow one each. */
  const person = (tag: string, grants: readonly string[]): Actor => ({
    identity: { id: `desk-${tag}`, displayName: tag, roles: [], memberId: null, branchId: null, status: "active", customRoles: [{ id: tag, status: "active", grants }] },
    userId: "", portal: "admin", accountStatus: "active",
  });
  const template = (name: string) => ROLE_TEMPLATES.find((item) => item.name === name)!.grants;
  const HOTEL = ["crud:stay-points:view", "op:vip.stay.manage"];
  const clerk = person("clerk", [...HOTEL, "op:sales.viewAll"]);
  const officer = person("officer", template("VIP Officer"));
  const cashier = person("cashier", template("VIP Cashier"));
  const cashierTwo = person("cashier-two", template("VIP Cashier"));
  const supervisor = person("supervisor", [...template("VIP Supervisor"), ...HOTEL]);
  const accounting = person("accounting", template("VIP Accounting"));
  /** One person with every job, who still may not do both halves of one payment. */
  const everyJob = person("every-job", [...template("VIP Supervisor"), ...template("VIP Cashier"), ...template("VIP Officer"), ...template("VIP Accounting"), ...HOTEL]);

  const sender = person("sender", ["crud:membership:view", "op:vip.email.send", "op:sales.viewAll"]);

  const travel = (date: string) => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(`${date}T15:00:00+08:00`)); };
  const run = (actor: Actor, area: Parameters<typeof work.actArea>[1], action: string, values: Record<string, string>, id: string | null = null) => work.actArea(actor, area, { action, id, values });
  const rowsOf = async (actor: Actor, area: Parameters<typeof work.viewArea>[1], card: Card) => (await work.viewArea(actor, area)).rows.filter((row) => row.title === `Desk Member ${card.vip}`);
  const saved = async (card: Card, kind: string) => (await db.dbRead<{ vipRecords: { id: string; status: string; date: string; data: Record<string, unknown> }[] }>("query($m: String!, $k: String!) { vipRecords(where: { membershipRef: { eq: $m }, kind: { eq: $k } }, orderBy: [{ createdAt: DESC }]) { id status date data } }", { m: card.id, k: kind })).vipRecords;
  const change = (card: Card, data: Record<string, unknown>) => db.dbWrite("mutation($id: UUID!, $d: Membership_Data!) { membership_update(id: $id, data: $d) }", { id: card.id, d: data });
  const setting = (name: string, data: unknown) => db.dbWrite("mutation($d: VipRecord_Data!) { vipRecord_insert(data: $d) }", { d: { id: uuid(), kind: "setting", key: `setting:${name}`, status: "set", date: today, createdByUser: "desk-test", data } });

  async function newCustomer(name: string): Promise<string> {
    const id = uuid();
    await db.dbWrite("mutation($d: Customer_Data!) { customer_insert(data: $d) }", { d: { id, displayName: name, branchId: "branch-a", status: "approved", profile: { email: `desk-${suffix}-${made.customers.length}@example.test` } } });
    made.customers.push(id);
    return id;
  }
  /** A card claimed a year ago, with 5,000 weekday and 5,000 weekend points carried from an older card. */
  async function newCard(data: Record<string, unknown> = {}): Promise<Card> {
    sequence += 1;
    const vip = `991231${String((suffix + sequence) % 100_000).padStart(5, "0")}B1C01S`;
    const customerId = await newCustomer(`Desk Member ${vip}`);
    const [contractId, id] = [uuid(), uuid()];
    const start = addYearsToDate(today, -1)!;
    const benefits = { vipDiscountPercent: 10, earningCycles: 5, lifetimePoints: 50_000, pointsPerCycle: 10_000, weekdayPointsPerCycle: 7_000, weekendPointsPerCycle: 3_000, minSpendPerCycleCentavos: 100_000, supplementaryHolders: 0 };
    await db.dbWrite("mutation($k: Contract_Data!, $m: Membership_Data!) @transaction { contract_insert(data: $k) membership_insert(data: $m) }", {
      k: { id: contractId, customerId, productCode: "B1", priceCentavos: "10000000", classification: "S", status: "finalized", vipNumber: vip, createdAt: new Date().toISOString(), details: { history: [], genealogy: [], benefits } },
      m: { id, customerId, contractId, productCode: "B1", status: "active", activationDate: start, fullSettlementDate: start, cardClaimDate: start, cardClaimKind: "actual", validityEndDate: addYearsToDate(start, 7), cardId: vip, financialHold: false, history: [], ...data },
    });
    made.contracts.push(contractId);
    made.memberships.push(id);
    await db.dbWrite("mutation($d: [StayPointsLedgerEntry_Data!]!) { stayPointsLedgerEntry_insertMany(data: $d) }", { d: ["weekday", "weekend"].map((bucket) => ({ membershipId: id, tranche: 1, bucket, type: "carry_in", points: 5_000, date: start })) });
    return { id, customerId, contractId, vip };
  }
  /** A stay booked by the clerk. Answers its record id. */
  async function book(card: Card, values: Record<string, string> = {}, actor = clerk): Promise<string> {
    await run(actor, "stays", "book", { card: card.id, room: "Desk Room", checkIn: manilaToday(), nights: "1", guest: "", pay: "discount", ...values });
    return (await saved(card, "stay"))[0].id;
  }
  const stayOf = async (card: Card, id: string) => (await saved(card, "stay")).find((item) => item.id === id)!;
  const paperNumber = () => `P-${suffix % 100_000}-${sequence += 1}`;
  const codes = (results: PromiseSettledResult<unknown>[]) => results.map((item) => (item.status === "fulfilled" ? "ok" : (item.reason as { code?: string }).code ?? String(item.reason)));

  beforeAll(async () => {
    db = await import("@/server/db");
    work = await import("./dispatch");
    email = await import("./email");
    records = await import("@/server/repositories/records");
    const { userAccounts } = await db.dbRead<{ userAccounts: { id: string }[] }>("query { userAccounts(limit: 20) { id } }");
    for (const [index, actor] of [clerk, officer, cashier, cashierTwo, supervisor, accounting, everyJob, sender].entries()) actor.userId = userAccounts[index].id;
    const { vipRecords } = await db.dbRead<{ vipRecords: Record<string, unknown>[] }>("query { vipRecords(limit: 5000) { id kind key status date membershipRef data createdByUser } }");
    before = new Set(vipRecords.map((row) => String(row.id)));
    kept = vipRecords.filter((row) => SETTINGS.includes(String(row.key)));
    await db.dbWrite("mutation($k: [String!]!) { vipRecord_deleteMany(where: { key: { in: $k } }) }", { k: SETTINGS });
    await setting("hotel", { rooms: [{ name: "Desk Room", priceCentavos: 100_000, from: "2026-01-01" }, { name: "Desk Single", priceCentavos: 100_000, from: "2026-01-01", units: 1 }], holidays: [], cancelDays: 3 });
    await setting("counter", { counters: [{ name: "Desk Hotel", hasOfficer: true, hotelDesk: true }, { name: "Desk Spa", hasOfficer: true }] });
    await setting("entrance", { fees: [{ weekdayCentavos: 20_000, weekendCentavos: 20_000, from: "2026-01-01" }] });
  }, 90_000);

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  afterAll(async () => {
    const { vipRecords } = await db.dbRead<{ vipRecords: { id: string }[] }>("query { vipRecords(limit: 5000) { id } }");
    await db.dbWrite("mutation($ids: [UUID!]!) { vipRecord_deleteMany(where: { id: { in: $ids } }) }", { ids: vipRecords.map((row) => row.id).filter((id) => !before.has(id)) });
    for (const row of kept) await db.dbWrite("mutation($d: VipRecord_Data!) { vipRecord_insert(data: $d) }", { d: row });
    await db.dbWrite(`mutation($m: [UUID!]!, $c: [UUID!]!, $k: [UUID!]!, $x: [String!]!) @transaction {
      resortSpend_deleteMany(where: { membership: { id: { in: $m } } })
      stayPointsLedgerEntry_deleteMany(where: { membership: { id: { in: $m } } })
      membership_deleteMany(where: { id: { in: $m } })
      contract_deleteMany(where: { id: { in: $k } })
      customer_deleteMany(where: { id: { in: $c } })
      auditEvent_deleteMany(where: { entityId: { in: $x } })
    }`, { m: made.memberships, c: made.customers, k: made.contracts, x: made.memberships });
  }, 90_000);

  describe("hotel money", () => {
    it("is collected once, in full, by another person, and shows on the stay", async () => {
      const card = await newCard();
      const id = await book(card);
      const [row] = await rowsOf(cashier, "counter", card);
      expect(row).toMatchObject({ kind: "Hotel Stay", status: "Held · Not paid" });
      expect(row.actions[0].fields).toMatchObject([{ name: "method" }, { name: "collected", initial: "900" }]);
      await expect(run(officer, "counter", "collect-stay", { method: "cash", collected: "900" }, id)).rejects.toMatchObject({ status: 403 });
      await expect(run(cashier, "counter", "collect-stay", { method: "cash", collected: "899" }, id)).rejects.toMatchObject({ status: 422, message: expect.stringContaining("900") });
      await expect(run(cashier, "counter", "collect-stay", { method: "gcash", collected: "900" }, id)).rejects.toMatchObject({ status: 422 });
      const pay = (actor: Actor) => run(actor, "counter", "collect-stay", { method: "cash", collected: "900" }, id);
      const results = codes(await Promise.allSettled([pay(cashier), pay(cashierTwo)]));
      expect(results.filter((item) => item === "ok")).toHaveLength(1);
      expect(["retry", "already_paid"]).toContain(results.find((item) => item !== "ok"));
      await expect(pay(cashier)).rejects.toMatchObject({ code: "already_paid" });
      expect((await rowsOf(cashier, "counter", card))[0]).toMatchObject({ status: "Paid · Cash", actions: [] });
      const [stay] = await rowsOf(clerk, "stays", card);
      expect(stay).toMatchObject({ status: "Held · Paid", slip: expect.stringContaining("Paid: ₱900.00 (Cash)") });
      // Paid, so check-in asks nothing about money; and a cancelled paid stay goes to Accounting.
      expect(stay.actions.find((item) => item.key === "check-in")!.fields.map((field) => field.name)).toEqual(["idChecked"]);
      expect((await run(clerk, "stays", "cancel", { reason: "Changed plans" }, id)).message).toContain("₱900.00 was paid. Ask Accounting");
    }, 60_000);

    it("is not collected by whoever booked the stay, whatever their jobs", async () => {
      const card = await newCard();
      const id = await book(card, {}, everyJob);
      const [row] = await rowsOf(everyJob, "counter", card);
      expect(row.actions).toEqual([]);
      expect(row.details.find((item) => item.label === "To collect")!.value).toContain("You booked this stay");
      await expect(run(everyJob, "counter", "collect-stay", { method: "cash", collected: "900" }, id)).rejects.toMatchObject({ code: "same_person" });
    }, 60_000);

    it("lets an unpaid guest in only after staff told the cashier, and is still collected in full after check-out", async () => {
      const card = await newCard();
      const id = await book(card, { nights: "2" });
      await expect(run(clerk, "stays", "check-in", { idChecked: "true" }, id)).rejects.toMatchObject({ status: 422, message: "Tell the cashier first." });
      await run(clerk, "stays", "check-in", { idChecked: "true", unpaidOk: "true" }, id);
      expect((await stayOf(card, id)).data).toMatchObject({ unpaidAtCheckIn: true, arrivedOn: today });
      await run(clerk, "stays", "check-out", { stayed: "1" }, id);
      expect((await rowsOf(cashier, "counter", card))[0]).toMatchObject({ status: "Completed · Not paid" });
      await expect(run(cashier, "counter", "collect-stay", { method: "card", collected: "900" }, id)).rejects.toMatchObject({ status: 422 });
      await run(cashier, "counter", "collect-stay", { method: "card", collected: "1800" }, id);
      expect((await stayOf(card, id)).status).toBe("completed");
    }, 60_000);

    it("asks nothing for a stay paid with points only, and follows the hotel switch", async () => {
      const card = await newCard();
      const id = await book(card, { pay: "points" });
      expect(await rowsOf(cashier, "counter", card)).toEqual([]);
      await expect(run(cashier, "counter", "collect-stay", { method: "cash", collected: "0" }, id)).rejects.toMatchObject({ code: "not_open" });
    }, 60_000);

    it("is compared in the daily check, which the person who collected cannot sign", async () => {
      await db.dbWrite("mutation($k: String!) { vipRecord_deleteMany(where: { key: { eq: $k } }) }", { k: `daily:${today}` });
      const card = await newCard();
      const id = await book(card);
      await run(everyJob, "counter", "collect-stay", { method: "ewallet", collected: "900" }, id);
      const daily = { date: today, sales: "0", cash: "0", card: "0", ewallet: "0", vip: "0", other: "0", note: "" };
      await expect(run(everyJob, "counter", "daily", daily)).rejects.toMatchObject({ code: "same_person" });
      await expect(run(accounting, "counter", "daily", daily)).rejects.toMatchObject({ status: 422, message: expect.stringContaining("lower than the hotel payments recorded") });
      await run(accounting, "counter", "daily", { ...daily, note: "The hotel money is in its own drawer." });
    }, 60_000);
  });

  describe("paper slips of the hotel", () => {
    it("writes down a late check-in and check-out on their real days, and starts the gift years there", async () => {
      const card = await newCard();
      travel(day(-2));
      const id = await book(card, { pay: "points" });
      vi.useRealTimers();
      await expect(run(supervisor, "stays", "check-in", { idChecked: "true" }, id)).rejects.toMatchObject({ code: "stay_over" });
      const number = paperNumber();
      const paper = { number, date: day(-2), time: "14:30", idChecked: "true" };
      await expect(run(clerk, "stays", "paper-check-in", paper, id)).rejects.toMatchObject({ status: 403 });
      await expect(run(supervisor, "stays", "paper-check-in", { ...paper, date: day(-3) }, id)).rejects.toMatchObject({ status: 422 });
      await expect(run(supervisor, "stays", "paper-check-in", { ...paper, date: day(-1) }, id)).rejects.toMatchObject({ status: 422 });
      await expect(run(supervisor, "stays", "paper-check-in", { ...paper, time: "2pm" }, id)).rejects.toMatchObject({ status: 422 });
      await run(supervisor, "stays", "paper-check-in", paper, id);
      expect((await records.loadMembership(card.id))!.deemedPadDate).toBe(day(-2));
      // The same slip has the check-out; another stay cannot use its number.
      await run(supervisor, "stays", "paper-check-out", { number, date: day(-1), time: "11:00", stayed: "1" }, id);
      expect(await stayOf(card, id)).toMatchObject({ status: "completed", data: { encodedLater: true, arrivedOn: day(-2), paper: { checkIn: { number }, checkOut: { number, date: day(-1) } } } });
      const [row] = await rowsOf(supervisor, "stays", card);
      expect(row.status).toBe("Completed · encoded later");
      expect(row.details.find((item) => item.label === "Actual check-in")!.value).toContain("14:30");
      await expect(run(supervisor, "stays", "paper-stay", { card: card.id, number, date: day(-1), time: "10:00", room: "Desk Room", nights: "1", guest: "", idChecked: "true" })).rejects.toMatchObject({ code: "duplicate_record" });
    }, 60_000);

    it("needs another person for points", async () => {
      const card = await newCard();
      travel(day(-1));
      const id = await book(card, { pay: "points" }, everyJob);
      vi.useRealTimers();
      await expect(run(everyJob, "stays", "paper-check-in", { number: paperNumber(), date: day(-1), time: "14:30", idChecked: "true" }, id)).rejects.toMatchObject({ code: "second_person_required" });
    }, 60_000);

    it("does not charge a card that was cancelled or has another holder now", async () => {
      const [moved, ended] = [await newCard(), await newCard()];
      travel(day(-1));
      const [first, second] = [await book(moved, { pay: "points" }), await book(ended, { pay: "points" })];
      vi.useRealTimers();
      await change(moved, { customerId: await newCustomer(`Desk Next ${suffix}`), transferDate: today });
      await change(ended, { status: "cancelled" });
      const paper = () => ({ number: paperNumber(), date: day(-1), time: "14:30", idChecked: "true" });
      await expect(run(supervisor, "stays", "paper-check-in", paper(), first)).rejects.toMatchObject({ code: "card_unusable", message: expect.stringMatching(/another holder now.*points correction/) });
      await expect(run(supervisor, "stays", "paper-check-in", paper(), second)).rejects.toMatchObject({ code: "card_unusable", message: expect.stringMatching(/cancelled.*points correction/) });
      const walkIn = { room: "Desk Room", nights: "1", guest: "" };
      await expect(run(supervisor, "stays", "paper-stay", { ...paper(), ...walkIn, card: moved.id })).rejects.toMatchObject({ code: "card_unusable" });
    }, 60_000);

    it("writes down a walk-in stay with money only, and asks for a free room from today", async () => {
      const [card, next] = [await newCard(), await newCard()];
      const walkIn = (owner: Card, nights: string) => ({ card: owner.id, number: paperNumber(), date: day(-1), time: "20:15", room: "Desk Single", nights, guest: "", idChecked: "true" });
      const done = await run(supervisor, "stays", "paper-stay", walkIn(card, "2"));
      expect(done.message).toContain("₱1,800.00");
      const [stay] = await saved(card, "stay");
      expect(stay).toMatchObject({ status: "checked_in", date: day(-1), data: { encodedLater: true, unpaidAtCheckIn: true, nights: [{ points: 0 }, { points: 0 }] } });
      await expect(run(supervisor, "stays", "paper-stay", walkIn(next, "2"))).rejects.toMatchObject({ code: "room_full", message: expect.stringContaining("free from today") });
      // A night that is over needs no free room.
      await run(supervisor, "stays", "paper-stay", walkIn(next, "1"));
      // The money was taken that evening, so it belongs to that day.
      await expect(run(cashier, "counter", "collect-stay", { method: "cash", collected: "1800", on: day(-2) }, stay.id)).rejects.toMatchObject({ status: 422 });
      await run(cashier, "counter", "collect-stay", { method: "cash", collected: "1800", on: day(-1) }, stay.id);
      expect((await stayOf(card, stay.id)).data.payment).toMatchObject({ on: day(-1), by: cashier.userId });
      await expect(run(supervisor, "stays", "paper-stay", { ...walkIn(card, "1"), idChecked: "" })).rejects.toMatchObject({ status: 422 });
    }, 60_000);
  });

  describe("paper slips of the entrance", () => {
    const visit = (card: Card, change: Record<string, string> = {}) => ({ card: card.id, number: paperNumber(), date: day(-1), time: "09:10", holders: "1", companions: "1", departure: "", amount: "180", method: "cash", cashier: "Maria", note: "", ...change });
    const visitRow = async (actor: Actor, card: Card) => (await rowsOf(actor, "entrance", card))[0];

    it("waits for payment with what the paper says as a note, and another person marks it paid", async () => {
      const card = await newCard();
      await expect(run(cashier, "entrance", "paper-visit", visit(card))).rejects.toMatchObject({ status: 403 });
      const values = visit(card);
      await run(everyJob, "entrance", "paper-visit", values);
      const [record] = await saved(card, "visit");
      expect(record).toMatchObject({ status: "entered", date: day(-1), data: { encodedLater: true, feeCentavos: 18_000, paperPayment: "Cash, Maria" } });
      expect(record.data.paidBy).toBeUndefined();
      expect((await visitRow(everyJob, card)).status).toContain("encoded later");
      await expect(run(everyJob, "entrance", "pay", { method: "cash" }, record.id)).rejects.toMatchObject({ code: "same_person" });
      await run(cashier, "entrance", "pay", { method: "cash" }, record.id);
      await expect(run(everyJob, "entrance", "paper-visit", { ...visit(card), number: values.number.toLowerCase() })).rejects.toMatchObject({ code: "duplicate_record", message: "That paper slip number is already encoded." });
    }, 60_000);

    it("needs a note for another amount, and refuses a day it cannot belong to", async () => {
      const card = await newCard();
      await expect(run(supervisor, "entrance", "paper-visit", visit(card, { amount: "200" }))).rejects.toMatchObject({ status: 422, message: expect.stringContaining("₱180.00") });
      await run(supervisor, "entrance", "paper-visit", visit(card, { amount: "200", note: "The guard did not give the discount." }));
      for (const date of [day(1), day(-32)]) await expect(run(supervisor, "entrance", "paper-visit", visit(card, { date }))).rejects.toMatchObject({ status: 422 });
      await change(card, { cardClaimDate: today });
      await expect(run(supervisor, "entrance", "paper-visit", visit(card))).rejects.toMatchObject({ code: "card_unusable" });
      await db.dbWrite("mutation($d: VipRecord_Data!) { vipRecord_insert(data: $d) }", { d: { id: uuid(), kind: "entrance_close", key: `close:entrance:${day(-20)}`, status: "closed", date: day(-20), createdByUser: "desk-test", data: {} } });
      await expect(run(supervisor, "entrance", "paper-visit", visit(card, { date: day(-20) }))).rejects.toMatchObject({ code: "day_closed" });
    }, 60_000);

    it("is voided on the day it was encoded, by another person", async () => {
      const card = await newCard();
      await run(supervisor, "entrance", "paper-visit", visit(card));
      const row = await visitRow(everyJob, card);
      expect(row.actions.map((item) => item.key)).toContain("void");
      await expect(run(supervisor, "entrance", "void", { reason: "Wrong card" }, row.id)).rejects.toMatchObject({ code: "second_person_required" });
      await run(everyJob, "entrance", "void", { reason: "Wrong card" }, row.id);
      expect((await saved(card, "visit"))[0].status).toBe("voided");
    }, 60_000);
  });

  describe("the counter", () => {
    it("takes points only where rooms are sold, after the ID was checked", async () => {
      const card = await newCard();
      const slip = { card: card.id, counter: "Desk Spa", type: "points", amount: "100", idChecked: "true" };
      await expect(run(officer, "counter", "slip", slip)).rejects.toMatchObject({ code: "points_rooms_only" });
      await expect(run(officer, "counter", "slip", { ...slip, counter: "Desk Hotel", idChecked: "" })).rejects.toMatchObject({ status: 422, message: "Check the member's ID first." });
      await run(officer, "counter", "slip", { ...slip, counter: "Desk Hotel" });
      await run(officer, "counter", "slip", { ...slip, type: "discount" });
    }, 60_000);

    it("finds a card by its newest points code, on the right kind of day", async () => {
      const { nightBucket } = await import("@/modules/vip-work/rules");
      const { loadHolidayDates } = await import("@/server/repositories/booking");
      const bucket = nightBucket(today, await loadHolidayDates());
      const codesNow = { weekday: `AFPTS-${uuid()}`, weekend: `AFPTS-${uuid()}` };
      const card = await newCard({ cardState: { issueNumber: 1, pointsQr: codesNow } });
      const scan = (qr: string, actor = officer, area: "counter" | "stays" = "counter") => run(actor, area, "scan", { qr });
      expect((await scan(codesNow[bucket])).card).toBe(card.id);
      const otherKind = codesNow[bucket === "weekday" ? "weekend" : "weekday"];
      await expect(scan(otherKind)).rejects.toMatchObject({ code: "wrong_day" });
      // A stay can be on another day, so the hotel takes both.
      expect((await scan(otherKind, clerk, "stays")).card).toBe(card.id);
      await expect(scan("AFPTS-old")).rejects.toMatchObject({ code: "points_code_old" });
      await expect(scan(`AFVIP-${uuid()}`)).rejects.toMatchObject({ message: expect.stringContaining("printed card") });
      await expect(scan(codesNow[bucket], accounting)).rejects.toMatchObject({ status: 403 });
      await change(card, { cardState: { issueNumber: 1, pointsQr: codesNow, stopped: { date: today, condition: "lost", actorId: "desk-test" } } });
      await expect(scan(codesNow[bucket])).rejects.toMatchObject({ code: "points_code_old" });
    }, 60_000);

    it("lets a companion stay again after the last day of a suspension", async () => {
      const card = await newCard({ cardState: { issueNumber: 1, companion: { status: "suspended", until: day(3) } } });
      const guest = { guest: "Pedro Reyes", consent: "true" };
      await expect(book(card, guest)).rejects.toMatchObject({ code: "companions_off" });
      await book(card, { ...guest, checkIn: day(4) });
      // The cashier's list and the card lookup say the same.
      const { cardInfo, resolveCard } = await import("@/server/services/card-service");
      const office = { ...person("office", ["crud:membership:view", "op:vip.card.request", "op:customers.lookup", "op:customers.viewAll", "op:sales.viewAll"]), userId: clerk.userId };
      await cardInfo(office, card.id);
      const state = (await records.loadMembership(card.id))!.cardState!;
      const status = async (until: string) => {
        await change(card, { cardState: { ...state, companion: { status: "suspended", until } } });
        return (await resolveCard(office, state.qr!.primary)).companionStatus;
      };
      expect([await status(today), await status(day(-1))]).toEqual(["suspended", "active"]);
    }, 60_000);
  });

  describe("emails", () => {
    const LIVE = { AFHOMES_EMAIL_LIVE: "true", AFHOMES_EMAILJS_SERVICE: "test", AFHOMES_EMAILJS_TEMPLATE: "test", AFHOMES_EMAILJS_PUBLIC: "test", AFHOMES_EMAILJS_PRIVATE: "test" };
    /** Nothing leaves this machine: the mail provider is answered here, and the local database keeps its own connection. */
    function mail(answer: () => Response) {
      for (const [name, value] of Object.entries(LIVE)) vi.stubEnv(name, value);
      const real = globalThis.fetch;
      const calls: string[] = [];
      vi.stubGlobal("fetch", (...args: Parameters<typeof fetch>) => {
        const url = String(args[0] instanceof Request ? args[0].url : args[0]);
        if (!url.includes("emailjs")) return real(...args);
        calls.push(url);
        return Promise.resolve(answer());
      });
      return calls;
    }
    const message = (card: Card) => ({ key: `email:desk-test:${card.id}`, kind: "statement", membershipId: card.id, subject: "Test", body: "Test" });

    it("sends one email when two runs meet, and tries a refused one again", async () => {
      const card = await newCard();
      const calls = mail(() => new Response("OK"));
      const results = await Promise.all([email.queueEmail(null, message(card)), email.queueEmail(null, message(card))]);
      expect(results.filter(Boolean)).toHaveLength(1);
      expect(calls).toHaveLength(1);
      expect((await saved(card, "email"))[0]).toMatchObject({ status: "sent", data: { attempts: 1 } });

      const refused = await newCard();
      mail(() => new Response("no", { status: 400 }));
      expect(await email.tryEmail(null, message(refused))).toBe("failed");
      vi.unstubAllGlobals();
      mail(() => new Response("OK"));
      expect(await email.tryEmail(null, message(refused))).toBe("sent");
      expect(await saved(refused, "email")).toMatchObject([{ status: "sent", data: { attempts: 2 } }]);

      // No answer: it may have been sent, so nothing sends it again. A card that changed hands gets no text written for the former holder.
      const silent = await newCard();
      vi.unstubAllGlobals();
      const tries = mail(() => { throw new DOMException("timeout", "TimeoutError"); });
      expect(await email.tryEmail(null, message(silent))).toBe("unsure");
      expect(await email.tryEmail(null, message(silent))).toBeNull();
      expect(tries).toHaveLength(1);
      expect(await email.tryEmail(null, { ...message(await newCard()), customerId: uuid() })).toBeNull();
      expect(tries).toHaveLength(1);
    }, 60_000);

    it("never sends a cut-off email by itself; a person checks and sends it again", async () => {
      const { act, view } = await import("./messages");
      const card = await newCard();
      const owner = (await records.loadCustomers()).find((item) => item.id === card.customerId)!;
      const row = (sendingSince: string) => ({ kind: "statement", subject: "Test", body: "Test", attempts: 1, to: owner.email, sendingSince });
      const id = uuid();
      await db.dbWrite("mutation($d: VipRecord_Data!) { vipRecord_insert(data: $d) }", { d: { id, kind: "email", key: message(card).key, status: "sending", date: today, membershipRef: card.id, createdByUser: "system", data: row(new Date().toISOString()) } });
      const calls = mail(() => new Response("OK"));
      const shown = async () => (await view(sender)).rows.find((item) => item.id === id)!;
      expect(await shown()).toMatchObject({ status: "Sending", actions: [] });
      await expect(act(sender, { action: "send-again", id, values: {} })).rejects.toMatchObject({ code: "not_stuck" });
      await db.dbWrite("mutation($id: UUID!, $d: Any!) { vipRecord_update(id: $id, data: { data: $d }) }", { id, d: row(new Date(Date.now() - 3_600_000).toISOString()) });
      expect(await email.tryEmail(null, message(card))).toBeNull();
      expect(calls).toHaveLength(0);
      expect(await shown()).toMatchObject({ status: "Needs Checking", actions: [{ key: "send-again" }] });
      await act(sender, { action: "send-again", id, values: {} });
      expect(calls).toHaveLength(1);
      expect((await shown()).status).toBe("Sent");
    }, 60_000);

    it("records a due gift when no person is signed in", async () => {
      const card = await newCard({ deemedPadDate: today });
      const start = addYearsToDate(today, -1)!;
      const venueId = (await db.dbRead<{ outlets: { id: string }[] }>("query { outlets(limit: 1) { id } }")).outlets[0].id;
      await db.dbWrite("mutation($d: ResortSpend_Data!) { resortSpend_insert(data: $d) }", { d: { id: uuid(), membershipId: card.id, venueId, date: start, grossCentavos: "100000", excludedCentavos: "0", amountCentavos: "100000", status: "verified", verificationRef: `DK${suffix}`, holder: "primary", description: "Dinner", refunds: [], approvedDate: start } });
      const { ledgerOf } = await import("@/server/services/stay-ledger");
      const membership = (await records.loadMembership(card.id))!;
      const { contract } = (await records.loadContract(card.contractId))!;
      const gifts = async () => (await records.loadLedgerEntries(card.id)).filter((entry) => entry.type === "release").map((entry) => entry.points).sort();
      expect(await gifts()).toEqual([]);
      await ledgerOf(null, membership, contract);
      await ledgerOf(null, membership, contract);
      expect(await gifts()).toEqual([3_000, 7_000]);
    }, 60_000);
  });
});
