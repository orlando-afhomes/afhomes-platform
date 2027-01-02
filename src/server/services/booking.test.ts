// @vitest-environment node
// Member portal, stage 3 (docs/implementation/member-portal): stays, points, tables, waiting list and setup, on the real local database.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { planStay } from "@/modules/booking/rules";
import type { StayRequest } from "@/modules/booking/types";
import { call, configureEmulatorEnv, emulatorsUp, sessionCookieFor } from "@/server/testing/emulator";
import { addDaysToDate, addYearsToDate, manilaToday } from "@/shared/lib/dates";

configureEmulatorEnv();
const up = await emulatorsUp();
const { account } = await import("@/server/testing/sample-accounts");

describe.skipIf(!up)("booking (emulators)", () => {
  let db: typeof import("@/server/db");
  let stays: typeof import("@/server/services/booking-stays");
  let tables: typeof import("@/server/services/booking-tables");
  let waits: typeof import("@/server/services/booking-waits");
  let setup: typeof import("@/server/services/booking-setup");
  let staff: typeof import("@/server/services/booking-staff");
  let member: typeof import("@/server/services/booking-member");
  let repo: typeof import("@/server/repositories/booking");
  let records: typeof import("@/server/repositories/records");
  let membership: typeof import("@/server/services/membership");
  let contracts: typeof import("@/server/services/contracts");
  let view: typeof import("@/server/services/portal-view");
  const actors: Record<string, Awaited<ReturnType<typeof import("@/server/auth/actor").requireActor>>> = {};
  const cookies: Record<string, string> = {};

  const today = manilaToday();
  const day = (count: number) => addDaysToDate(today, count)!;
  const suffix = Date.now();
  let sequence = 0;
  const made = { customers: [] as string[], contracts: [] as string[], memberships: [] as string[] };
  const uuid = () => crypto.randomUUID().replaceAll("-", "");
  type Card = { id: string; customerId: string; contractId: string; vip: string };

  /** Only this file's own cards: other suites may have a stay of their own at the same moment. */
  const wipe = () => db.dbWrite(`mutation($m: [UUID!]!) @transaction { ${["stayPointsMovement", "stayNightClaim", "stayBooking", "stayWait", "tableBooking"].map((table) => `${table}_deleteMany(where: { membership: { id: { in: $m } } })`).join(" ")} }`, { m: made.memberships });

  beforeAll(async () => {
    db = await import("@/server/db");
    stays = await import("@/server/services/booking-stays");
    tables = await import("@/server/services/booking-tables");
    waits = await import("@/server/services/booking-waits");
    setup = await import("@/server/services/booking-setup");
    staff = await import("@/server/services/booking-staff");
    member = await import("@/server/services/booking-member");
    repo = await import("@/server/repositories/booking");
    records = await import("@/server/repositories/records");
    membership = await import("@/server/services/membership");
    contracts = await import("@/server/services/contracts");
    view = await import("@/server/services/portal-view");
    const auth = await import("@/server/auth/actor");
    const session = await import("@/app/api/v1/session/route");
    for (const role of ["finance", "admin", "clerk", "gsd", "super-claud"]) {
      const row = account(`sample-${role}`);
      cookies[role] = await sessionCookieFor(session.POST, row.email, row.password);
      actors[role] = (await auth.resolveActorFromSessionCookie(cookies[role]))!;
    }
    await wipe();
    await db.dbWrite("mutation { bookingRoom_deleteMany(all: true) bookingVenue_deleteMany(all: true) bookingHoliday_deleteMany(all: true) }");
  }, 90_000);

  beforeEach(async () => {
    await wipe();
    await db.dbWrite("mutation { bookingRoom_deleteMany(all: true) bookingVenue_deleteMany(all: true) bookingHoliday_deleteMany(all: true) }");
  });
  afterEach(() => { vi.useRealTimers(); });
  afterAll(async () => {
    await wipe();
    await db.dbWrite('mutation { vipRecord_deleteMany(where: { key: { eq: "setting:hotel" } }) }');
    await db.dbWrite(`mutation($m: [UUID!]!, $c: [UUID!]!, $k: [UUID!]!, $x: [String!]!) @transaction {
      bookingRoom_deleteMany(all: true) bookingVenue_deleteMany(all: true) bookingHoliday_deleteMany(all: true)
      stayPointsLedgerEntry_deleteMany(where: { membership: { id: { in: $m } } })
      resortSpend_deleteMany(where: { membership: { id: { in: $m } } })
      membership_deleteMany(where: { id: { in: $m } })
      contract_deleteMany(where: { id: { in: $k } })
      customer_deleteMany(where: { id: { in: $c } })
      auditEvent_deleteMany(where: { entityId: { in: $x } })
    }`, { m: made.memberships, c: made.customers, k: made.contracts, x: made.memberships });
  }, 60_000);

  /** Moves the clock to a time on a Manila day. Only the date is faked, so the database still answers. */
  const travel = (date: string, time = "15:00") => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(`${date}T${time}:00+08:00`)); };

  async function newCustomer(): Promise<string> {
    const id = uuid();
    sequence += 1;
    await db.dbWrite("mutation($d: Customer_Data!) { customer_insert(data: $d) }", { d: { id, displayName: `Booking Member ${suffix}-${sequence}`, branchId: "branch-a", status: "approved", profile: { firstName: "Booking", mobileNumber: "09170000000" } } });
    made.customers.push(id);
    return id;
  }
  /** A claimed card. By default its points date came two years after the claim and the first yearly gift arrived. */
  async function newCard(options: { ago?: number; gift?: boolean; change?: Record<string, unknown> } = {}): Promise<Card> {
    const customerId = await newCustomer();
    const [contractId, id] = [uuid(), uuid()];
    sequence += 1;
    const vip = `991230${String((suffix + sequence) % 100_000).padStart(5, "0")}B1C01S`;
    const start = addYearsToDate(today, -(options.ago ?? 2))!;
    const benefits = { vipDiscountPercent: 10, earningCycles: 5, lifetimePoints: 50_000, pointsPerCycle: 10_000, weekdayPointsPerCycle: 7_000, weekendPointsPerCycle: 3_000, minSpendPerCycleCentavos: 100_000, supplementaryHolders: 0 };
    await db.dbWrite("mutation($k: Contract_Data!, $m: Membership_Data!) @transaction { contract_insert(data: $k) membership_insert(data: $m) }", {
      k: { id: contractId, customerId, productCode: "B1", priceCentavos: "10000000", classification: "S", status: "finalized", vipNumber: vip, createdAt: new Date().toISOString(), details: { history: [], genealogy: [], benefits } },
      m: { id, customerId, contractId, productCode: "B1", status: "active", activationDate: start, fullSettlementDate: start, cardClaimDate: options.ago === 0 ? start : "2026-02-01", cardClaimKind: "actual", validityEndDate: addYearsToDate(start, 7), deemedPadDate: options.gift === false ? null : today, cardId: vip, financialHold: false, history: [], ...options.change },
    });
    made.contracts.push(contractId);
    made.memberships.push(id);
    if (options.gift !== false) await addBill(id);
    return { id, customerId, contractId, vip };
  }
  async function addBill(membershipId: string, amount = 100_000, status = "verified") {
    const number = sequence += 1;
    const venue = (await db.dbRead<{ outlets: Array<{ id: string }> }>("query { outlets(limit: 1) { id } }")).outlets[0].id;
    const spendDay = (await records.loadMembership(membershipId))!.fullSettlementDate;
    await db.dbWrite("mutation($d: ResortSpend_Data!) { resortSpend_insert(data: $d) }", { d: { id: uuid(), membershipId, venueId: venue, date: spendDay, grossCentavos: String(amount), excludedCentavos: "0", amountCentavos: String(amount), status, verificationRef: `BK${suffix}${String(number).padStart(4, "0")}`, holder: "primary", description: "Dinner", refunds: [], approvedDate: status === "verified" ? spendDay : null } });
  }
  const change = (card: Card, data: Record<string, unknown>) => db.dbWrite("mutation($id: UUID!, $d: Membership_Data!) { membership_update(id: $id, data: $d) }", { id: card.id, d: data });

  /** The published price that both booking desks read, as VIP Settings saves it. */
  async function publishPrice(priceCentavos: number | null) {
    const rooms = priceCentavos === null ? [] : [{ name: "Standard Room", priceCentavos, from: "2026-01-01" }];
    await db.dbWrite(`mutation($d: VipRecord_Data!) @transaction { vipRecord_deleteMany(where: { key: { eq: "setting:hotel" } }) vipRecord_insert(data: $d) }`,
      { d: { id: uuid(), kind: "setting", key: "setting:hotel", status: "active", date: today, createdByUser: "test", data: { rooms, holidays: [], cancelDays: 2 } } });
  }
  async function openHotel(units = 2, priceCentavos: number | null = 100_000) {
    await publishPrice(priceCentavos);
    await setup.changeSetup(actors.admin, { action: "room", key: "hotel-standard", version: 0, units, maxGuests: 2 });
    await setup.changeSetup(actors.admin, { action: "venue", key: "hotel", version: 0, open: true, closedDates: [], cutoffHours: 48, checkInTime: "14:00", closedWeekdays: [], tableTimes: [], tableSeats: 0 });
  }
  const openAlm = (seats = 10) => setup.changeSetup(actors.admin, { action: "venue", key: "alm", version: 0, open: true, closedDates: [], cutoffHours: 0, checkInTime: "14:00", closedWeekdays: [], tableTimes: ["12:00", "18:00"], tableSeats: seats });

  /** The session of a member's device, as the member routes give it. */
  async function sessionOf(card: Card, customerId = card.customerId) {
    return { id: "s", accessId: card.id, accessVersion: 0, customerId, membership: (await records.loadMembership(card.id))!, customer: { displayName: "Booking Member", firstName: "Booking" }, photoFileId: null, photoPath: null, openedAt: null, claimedGifts: [], seenMessages: [], autoClaim: true } as import("@/server/auth/portal-session").PortalSession;
  }
  const bookings = async (card: Card, customerId?: string) => member.loadMemberBookings(await sessionOf(card, customerId));
  async function request(card: Card, from: number, nights: number, extra: Partial<StayRequest> = {}): Promise<StayRequest> {
    const data = await bookings(card);
    const full = (await repo.loadBookingSetup()).rooms.find((room) => room.key === "hotel-standard")!;
    const base = { roomKey: "hotel-standard", checkIn: day(from), checkOut: day(from + nights), guests: 2, usePoints: true, ...extra };
    const plan = planStay({ ...base, available: data.points, prices: full.prices, holidays: new Set(data.holidays.map((item) => item.date)), discountPercent: 10 });
    return { ...base, expected: { weekdayPoints: plan.weekdayPoints, weekendPoints: plan.weekendPoints, moneyNights: plan.moneyNights, moneyCentavos: plan.moneyCentavos } };
  }
  const ask = async (card: Card, from: number, nights = 1, extra?: Partial<StayRequest>) => stays.requestStay({ actor: null, membershipId: card.id, customerId: card.customerId }, await request(card, from, nights, extra));
  const book = async (card: Card, from: number, nights = 1) => { const { id } = await ask(card, from, nights); await stays.acceptStay(actors.gsd, id); return id; };
  const stay = async (id: string) => (await repo.loadStay(id))!;
  const moves = async (card: Card) => (await records.loadMovements(card.id)).map((row) => `${row.type} ${row.tranche} ${row.points}`).sort();
  const claims = async () => (await db.dbRead<{ stayNightClaims: Array<{ date: string; unit: number }> }>("query($m: [UUID!]!) { stayNightClaims(where: { membership: { id: { in: $m } } }, limit: 1000) { date unit } }", { m: made.memberships })).stayNightClaims;
  const pointsOf = async (card: Card) => { const { points } = (await view.loadPortalOverview(await sessionOf(card))); return points.total; };
  const codes = (results: PromiseSettledResult<unknown>[]) => results.map((item) => (item.status === "fulfilled" ? "ok" : (item.reason as { code?: string }).code ?? String(item.reason))).sort();
  const cancel = (card: Card, id: string, expected: "free" | "late") => stays.cancelStay({ actor: null, customerId: card.customerId }, id, { by: "member", reason: null, expected });

  it("starts closed, and only an Administrator can open a place, with rooms", async () => {
    const card = await newCard();
    expect((await bookings(card)).venues.every((venue) => !venue.open)).toBe(true);
    await expect(stays.requestStay({ actor: null, membershipId: card.id }, { roomKey: "hotel-standard", checkIn: day(5), checkOut: day(6), guests: 1, usePoints: true, expected: { weekdayPoints: 0, weekendPoints: 0, moneyNights: 0, moneyCentavos: 0 } })).rejects.toMatchObject({ code: "place_closed" });
    const open = { action: "venue" as const, key: "hotel" as const, version: 0, open: true, closedDates: [], cutoffHours: 48, checkInTime: "14:00", closedWeekdays: [], tableTimes: [], tableSeats: 0 };
    for (const role of ["gsd", "finance", "clerk"]) await expect(setup.changeSetup(actors[role], open)).rejects.toMatchObject({ status: 403 });
    await expect(setup.changeSetup(actors.admin, open)).rejects.toMatchObject({ code: "validation_failed" });
  });

  it("keeps the room at once, reserves points when staff accept, and uses them when the stay is completed", async () => {
    await openHotel();
    const card = await newCard();
    const { id } = await ask(card, 5, 2);
    expect(await claims()).toHaveLength(2);
    expect(await moves(card)).toEqual([]);
    expect(await pointsOf(card)).toBe(10_000);
    const cost = (await stay(id)).weekdayPoints + (await stay(id)).weekendPoints;
    expect(cost).toBeGreaterThanOrEqual(2_000);
    expect((await bookings(card)).points).toMatchObject({ firstStay: false });
    const planned = (await bookings(card)).points;
    expect(planned.weekday + planned.weekend).toBe(10_000 - cost);
    await stays.acceptStay(actors.gsd, id);
    expect((await stay(id)).status).toBe("confirmed");
    expect(await pointsOf(card)).toBe(10_000 - cost);
    travel(day(5));
    await stays.checkInStay(actors.gsd, id, "primary");
    await expect(stays.completeStay(actors.gsd, id, 1)).rejects.toMatchObject({ code: "too_early" });
    expect((await moves(card)).every((move) => move.startsWith("reserve"))).toBe(true);
    travel(day(7));
    await expect(stays.completeStay(actors.gsd, id, 3)).rejects.toMatchObject({ status: 422 });
    await stays.completeStay(actors.gsd, id, 2);
    await expect(stays.completeStay(actors.gsd, id, 2)).rejects.toMatchObject({ code: "already_decided" });
    expect((await moves(card)).filter((move) => move.startsWith("consume")).length).toBeGreaterThan(0);
    expect(await claims()).toEqual([]);
    vi.useRealTimers();
    expect(await pointsOf(card)).toBe(10_000 - cost);
    expect((await view.loadPortalOverview(await sessionOf(card))).points.total).toBe(10_000 - cost);
  }, 30_000);

  it("gives back the points of the nights a guest did not stay", async () => {
    await openHotel();
    const card = await newCard();
    const id = await book(card, 5, 2);
    const [first, second] = (await stay(id)).nights;
    travel(day(5));
    await stays.checkInStay(actors.gsd, id, "primary");
    travel(day(6));
    await stays.completeStay(actors.gsd, id, 1);
    vi.useRealTimers();
    expect(await stay(id)).toMatchObject({ status: "completed", endReason: "Left after 1 of 2 nights" });
    expect((await stay(id)).nights).toHaveLength(1);
    expect(second.points).toBe(1_000);
    expect(await pointsOf(card)).toBe(10_000 - first.points);
  }, 30_000);

  it("counts a first night the guest missed as used, and gives back only the nights after they left", async () => {
    await openHotel();
    const card = await newCard();
    const id = await book(card, 5, 3);
    const [missed, slept, left] = (await stay(id)).nights;
    expect(left.points).toBeGreaterThan(0);
    travel(day(6));
    await stays.checkInStay(actors.gsd, id, "primary");
    travel(day(7));
    await stays.completeStay(actors.gsd, id, 2);
    vi.useRealTimers();
    expect((await stay(id)).nights).toEqual([missed, slept]);
    expect(await pointsOf(card)).toBe(10_000 - missed.points - slept.points);
  }, 30_000);

  /** Checks a two-night stay in, changes the card during it, and lets the guest leave after one night. */
  async function leaveEarlyAfter(card: Card, changeCard: () => Promise<unknown>) {
    const id = await book(card, 5, 2);
    travel(day(5));
    await stays.checkInStay(actors.gsd, id, "primary");
    const nights = (await stay(id)).nights;
    await changeCard();
    travel(day(6));
    await stays.completeStay(actors.gsd, id, 1);
    return nights;
  }
  const ledgerSum = async (card: Card, type: string) => (await records.loadLedgerEntries(card.id)).filter((entry) => entry.type === type).reduce((sum, entry) => sum + entry.points, 0);

  it("never gives the next holder the points of nights the former holder did not stay", async () => {
    await openHotel();
    const card = await newCard();
    const heir = await newCustomer();
    const [, second] = await leaveEarlyAfter(card, () => membership.serviceCard(actors.admin, card.id, { kind: "transfer", requestReference: "REQ", approvalReference: `APR-${uuid()}`, nextCustomerId: heir, holderNotified: true }));
    expect((await records.loadMovements(card.id)).filter((row) => row.type === "return")).toEqual([]);
    expect((await records.loadMovements(card.id)).filter((row) => row.type === "forfeit").reduce((sum, row) => sum + row.points, 0)).toBe(second.points);
    expect((await bookings({ ...card, customerId: heir })).points).toMatchObject({ weekday: 0, weekend: 0 });
  }, 30_000);

  it("holds the points of nights not stayed for the new card after a level change", async () => {
    await openHotel();
    const { upgradeHoldFx } = await import("./stay-ledger");
    const { transact } = await import("./common");
    const card = await newCard();
    const contract = async () => (await records.loadContract(card.contractId))!.contract;
    const hold = async () => upgradeHoldFx(actors.admin, (await records.loadMembership(card.id))!, await contract(), manilaToday(), "Card level change");
    const [first] = await leaveEarlyAfter(card, async () => {
      const fx = await hold();
      await transact(actors.admin, { variableDefinitions: fx.definitions.join(", "), fields: fx.fields.join("\n"), variables: fx.variables, audit: fx.audits });
      await db.dbWrite("mutation($id: UUID!, $details: Any!) { contract_update(id: $id, data: { details: $details }) }", { id: card.contractId, details: { history: [], genealogy: [], benefits: (await contract()).benefits, replacedByContractId: uuid() } });
      await change(card, { status: "cancelled" });
    });
    expect(await ledgerSum(card, "held")).toBe(10_000 - first.points);
    // Activating the new card looks once more, and finds nothing left to hold.
    expect((await hold()).fields).toEqual([]);
  }, 30_000);

  it("treats nights not stayed at the hotel desk the same way: lost after a transfer, held after a level change", async () => {
    await openHotel(3);
    const work = await import("@/server/services/vip-work/dispatch");
    const { availablePoints } = await import("@/server/services/vip-work/points");
    const run = (who: string, action: string, id: string | null, values: Record<string, string>) => work.actArea(actors[who], "stays", { action, id, values });
    const checkedIn = async (card: Card) => {
      await run("admin", "book", null, { card: card.id, room: "Standard Room", checkIn: today, nights: "2", guest: "", pay: "points" });
      const { vipRecords } = await db.dbRead<{ vipRecords: Array<{ id: string; data: { nights: Array<{ points: number }> } }> }>("query($m: String!) { vipRecords(where: { membershipRef: { eq: $m }, kind: { eq: \"stay\" } }) { id data } }", { m: card.id });
      await run("finance", "check-in", vipRecords[0].id, { idChecked: "true" });
      return { id: vipRecords[0].id, nights: vipRecords[0].data.nights };
    };
    try {
      const moved = await newCard();
      const own = await newCard();
      await run("admin", "book", null, { card: own.id, room: "Standard Room", checkIn: today, nights: "1", guest: "", pay: "points" });
      const mine = (who: string) => work.viewArea(actors[who], "stays").then(({ rows }) => rows.find((item) => item.details.some((detail) => detail.value === own.vip))!);
      // Whoever booked with points does not get the Check In button; a Super Administrator may, with a reason.
      expect((await mine("admin")).actions.map((item) => item.key)).toEqual(["cancel", "no-show"]);
      expect((await mine("admin")).details).toContainEqual({ label: "To check in", value: "You booked this stay. Another person must check it in." });
      expect((await mine("finance")).actions.map((item) => item.key)).toEqual(["check-in", "cancel", "no-show"]);
      await run("admin", "cancel", (await mine("admin")).id, {});
      const first = await checkedIn(moved);
      await membership.serviceCard(actors.admin, moved.id, { kind: "transfer", requestReference: "REQ", approvalReference: `APR-${uuid()}`, nextCustomerId: await newCustomer(), holderNotified: true });
      await run("finance", "check-out", first.id, { stayed: "1" });
      expect(first.nights[1].points).toBeGreaterThan(0);
      expect(await availablePoints(actors.admin, moved.id)).toEqual({ weekday: 0, weekend: 0 });

      const raised = await newCard();
      const second = await checkedIn(raised);
      const benefits = (await records.loadContract(raised.contractId))!.contract.benefits;
      await db.dbWrite("mutation($id: UUID!, $details: Any!) { contract_update(id: $id, data: { details: $details }) }", { id: raised.contractId, details: { history: [], genealogy: [], benefits, replacedByContractId: uuid() } });
      await change(raised, { status: "cancelled" });
      // The guest is still inside, so staff still find the stay and its Check Out button.
      const row = (await work.viewArea(actors.finance, "stays")).rows.find((item) => item.id === second.id);
      expect(row?.actions.map((item) => item.key)).toEqual(["check-out"]);
      await run("finance", "check-out", second.id, { stayed: "1" });
      expect((await work.viewArea(actors.finance, "stays")).rows.some((item) => item.id === second.id)).toBe(false);
      expect(await ledgerSum(raised, "held")).toBe(second.nights[1].points);
    } finally {
      await db.dbWrite('mutation($m: [String!]!) { vipRecord_deleteMany(where: { membershipRef: { in: $m } }) }', { m: made.memberships });
    }
  }, 60_000);

  describe("a counter slip paid with points and voided on the same day", () => {
    const POINTS = 1_000;
    const work = () => import("@/server/services/vip-work/dispatch");
    const run = async (who: string, action: string, id: string | null, values: Record<string, string>) => (await work()).actArea(actors[who], "counter", { action, id, values });
    const slipOf = async (card: Card) => (await db.dbRead<{ vipRecords: Array<{ id: string; status: string; data: { bucket: "weekday" | "weekend" } }> }>("query($m: String!) { vipRecords(where: { membershipRef: { eq: $m }, kind: { eq: \"slip\" } }) { id status data } }", { m: card.id })).vipRecords[0];
    const pay = async (card: Card) => {
      await run("admin", "slip", null, { card: card.id, counter: "Slip Test", type: "points", amount: String(POINTS), idChecked: "true" });
      return slipOf(card);
    };
    const voidSlip = (id: string) => run("super-claud", "void", id, { reason: "Wrong amount" });
    const available = async (card: Card) => (await import("@/server/services/vip-work/points")).availablePoints(actors.admin, card.id);
    const report = async () => {
      const { file } = await (await import("./vip-work/reports")).act(actors.admin, { action: "points", id: null, values: { month: today.slice(0, 7) } });
      return Object.fromEntries(file!.content.split("\r\n").slice(1).map((line) => line.replaceAll('"', "").split(",").slice(1)).map(([name, points]) => [name, Number(points)]));
    };
    const grown = (before: Record<string, number>, after: Record<string, number>, name: string) => after[name] - before[name];
    let counters: unknown = null;

    beforeAll(async () => {
      const { vipRecords } = await db.dbRead<{ vipRecords: unknown[] }>('query { vipRecords(where: { key: { eq: "setting:counter" } }) { id kind key status date membershipRef data createdByUser } }');
      counters = vipRecords[0] ?? null;
      await db.dbWrite('mutation($d: VipRecord_Data!) @transaction { vipRecord_deleteMany(where: { key: { eq: "setting:counter" } }) vipRecord_insert(data: $d) }',
        { d: { id: uuid(), kind: "setting", key: "setting:counter", status: "active", date: today, createdByUser: "test", data: { counters: [{ name: "Slip Test", hasOfficer: false, hotelDesk: true }] } } });
    });
    afterEach(() => db.dbWrite('mutation($m: [String!]!) { vipRecord_deleteMany(where: { membershipRef: { in: $m } }) }', { m: made.memberships }));
    afterAll(async () => {
      await db.dbWrite('mutation { vipRecord_deleteMany(where: { key: { eq: "setting:counter" } }) }');
      if (counters) await db.dbWrite("mutation($d: VipRecord_Data!) { vipRecord_insert(data: $d) }", { d: counters });
    });

    it("gives the points back to the same card when nothing changed", async () => {
      const card = await newCard();
      const start = await available(card);
      const before = await report();
      const slip = await pay(card);
      expect((await available(card))[slip.data.bucket]).toBe(start[slip.data.bucket] - POINTS);
      expect(grown(before, await report(), "used")).toBe(POINTS);
      await voidSlip(slip.id);
      expect((await slipOf(card)).status).toBe("voided");
      expect(await available(card)).toEqual(start);
      expect(await report()).toEqual(before);
    }, 40_000);

    it("starts the yearly gift dates at the first slip paid with points", async () => {
      // Points of a raised card, used before the second anniversary of its claim.
      const card = await newCard({ ago: 0, gift: false });
      const both = ["weekday", "weekend"].map((bucket) => ({ membershipId: card.id, tranche: 1, bucket, type: "carry_in", points: 5_000, date: today }));
      await db.dbWrite("mutation($d: [StayPointsLedgerEntry_Data!]!) { stayPointsLedgerEntry_insertMany(data: $d) }", { d: both });
      await run("admin", "slip", null, { card: card.id, counter: "Slip Test", type: "discount", amount: "100", idChecked: "true" });
      expect((await records.loadMembership(card.id))!.deemedPadDate ?? null).toBeNull();
      await pay(card);
      expect((await records.loadMembership(card.id))!.deemedPadDate).toBe(today);
    }, 40_000);

    it("tells staff and the member every change, so the history adds up to the balance", async () => {
      const card = await newCard();
      await voidSlip((await pay(card)).id);
      await pay(card);
      const sumOf = (lines: readonly { weekday: number; weekend: number }[]) => lines.reduce((sum, line) => sum + line.weekday + line.weekend, 0);
      const seen = await view.loadPortalOverview(await sessionOf(card));
      expect(seen.events.map((event) => event.kind)).toEqual(["returned", "used", "used", "received"]);
      expect(seen.points.total).toBe(10_000 - POINTS);
      expect(sumOf(seen.events)).toBe(seen.points.total);
      const row = (await (await import("./stay-points")).list(actors.finance)).find((item) => item.membershipId === card.id)!;
      expect(row.cardClaimDate).toBe("2026-02-01");
      expect(row.uses).toHaveLength(3);
      expect(row.uses![0]).toMatchObject({ kind: "returned", place: "Slip Test", reference: expect.stringMatching(/^VS-/) });
      expect(sumOf(row.uses!)).toBe(-POINTS);
    }, 40_000);

    it("refuses a card on a day it could not be used, as the entrance does", async () => {
      const discount = (card: Card) => run("admin", "slip", null, { card: card.id, counter: "Slip Test", type: "discount", amount: "100", idChecked: "true" });
      const unclaimed = await newCard({ gift: false, change: { validityEndDate: null, cardClaimDate: null } });
      await expect(discount(unclaimed)).rejects.toMatchObject({ code: "card_unusable", message: expect.stringContaining("Card has no validity date") });
      const ended = await newCard({ gift: false, change: { validityEndDate: day(-7), cardClaimDate: day(-30) } });
      await expect(discount(ended)).rejects.toMatchObject({ code: "card_unusable", message: expect.stringContaining("Card expired on") });

      // A paper slip counts on its own date, not on the day it is encoded.
      const first = 900_000 + Math.floor(Math.random() * 90_000);
      await run("admin", "pad", null, { padNumber: `P-${uuid()}`, first: String(first), last: String(first + 9), issuedTo: "Cashier" });
      const paper = (card: Card, number: number, date: string) => run("admin", "paper", null, { card: card.id, counter: "Slip Test", number: String(first + number), date, time: "10:00", amount: "100" });
      await expect(paper(ended, 0, day(-6))).rejects.toMatchObject({ code: "card_unusable", message: expect.stringContaining("Card expired on") });
      await expect(paper(ended, 0, day(-31))).rejects.toMatchObject({ code: "card_unusable", message: expect.stringContaining("Card was claimed on") });
      expect((await paper(ended, 0, day(-7))).message).toBe("Paper slip encoded.");
      await change(ended, { validityEndDate: day(100), cardState: { issueNumber: 1, stopped: { date: day(-3), condition: "lost", actorId: "test" } } });
      await expect(paper(ended, 1, day(-2))).rejects.toMatchObject({ code: "card_unusable", message: expect.stringContaining("Card was stopped") });
      expect((await paper(ended, 1, day(-4))).message).toBe("Paper slip encoded.");
      await db.dbWrite('mutation { vipRecord_deleteMany(where: { kind: { eq: "pad" } }) }');
    }, 40_000);

    it("offers a slip's next steps only to a person who may do them", async () => {
      const card = await newCard();
      const slip = await pay(card);
      await db.dbWrite("mutation($id: UUID!, $d: Any!) { vipRecord_update(id: $id, data: { data: $d }) }", { id: slip.id, d: { ...slip.data, officer: actors.admin.userId } });
      const rowFor = async (who: string) => (await (await work()).viewArea(actors[who], "counter")).rows.find((row) => row.id === slip.id)!;
      const own = await rowFor("admin");
      expect(own.actions).toEqual([]);
      expect(own.details.filter((item) => item.label.startsWith("To ") && item.value).map((item) => item.value)).toEqual(["You approved this slip. Another person collects the payment.", "You made this slip. Another person must void it."]);
      expect((await rowFor("super-claud")).actions.map((item) => item.key)).toEqual(["collect", "void"]);
    }, 40_000);

    it("explains an empty card list to a role without the record scope", async () => {
      await newCard();
      const counter = await import("./vip-work/counter");
      expect((await counter.view(actors.gsd)).notice).toContain("record scope All sales");
      expect((await counter.view(actors.admin)).notice).toBeUndefined();
    }, 40_000);

    it("loses the points after a transfer, and never gives them to the next holder", async () => {
      const card = await newCard();
      const { weekday, weekend } = await available(card);
      const before = await report();
      const slip = await pay(card);
      await membership.serviceCard(actors.admin, card.id, { kind: "transfer", requestReference: "REQ", approvalReference: `APR-${uuid()}`, nextCustomerId: await newCustomer(), holderNotified: true });
      await voidSlip(slip.id);
      expect(await available(card)).toEqual({ weekday: 0, weekend: 0 });
      const after = await report();
      expect(["used", "lost", "transfer", "held"].map((name) => grown(before, after, name))).toEqual([0, POINTS, weekday + weekend - POINTS, 0]);
    }, 40_000);

    it("holds the points for the new card after a level change", async () => {
      const { upgradeHoldFx } = await import("./stay-ledger");
      const { transact } = await import("./common");
      const card = await newCard();
      const { weekday, weekend } = await available(card);
      const before = await report();
      const slip = await pay(card);
      const contract = (await records.loadContract(card.contractId))!.contract;
      const hold = async () => upgradeHoldFx(actors.admin, (await records.loadMembership(card.id))!, contract, today, "Card level change");
      const fx = await hold();
      await transact(actors.admin, { variableDefinitions: fx.definitions.join(", "), fields: fx.fields.join("\n"), variables: fx.variables, audit: fx.audits });
      await db.dbWrite("mutation($id: UUID!, $details: Any!) { contract_update(id: $id, data: { details: $details }) }", { id: card.contractId, details: { history: [], genealogy: [], benefits: contract.benefits, replacedByContractId: uuid() } });
      await change(card, { status: "cancelled" });
      await voidSlip(slip.id);
      expect(await ledgerSum(card, "held")).toBe(weekday + weekend);
      // Nothing usable is left on the old card, and activating the new card finds nothing more to hold.
      expect(await available(card)).toEqual({ weekday: 0, weekend: 0 });
      expect((await hold()).fields).toEqual([]);
      const after = await report();
      expect(["used", "lost", "transfer", "held"].map((name) => grown(before, after, name))).toEqual([0, 0, 0, weekday + weekend]);
    }, 40_000);
  });

  it("does not plan a first stay with a gift that late payments hold back", async () => {
    await openHotel(2);
    const card = await newCard({ ago: 0, gift: false });
    const { id } = await ask(card, 5);
    await change(card, { lateReview: { status: "lost", date: today, actorId: "test", reason: "Late" } });
    expect((await bookings(card)).points).toMatchObject({ weekday: 0, weekend: 0, firstStay: false });
    await expect(stays.acceptStay(actors.gsd, id)).rejects.toMatchObject({ code: "points_short" });
  }, 30_000);

  it("tells the member on the new card that the old card's stay ended", async () => {
    await openHotel(1);
    const { loadMessages } = await import("./portal-messages");
    const { endCardBookings } = await import("./booking-write");
    const { transact } = await import("./common");
    const [old, next] = [await newCard(), await newCard()];
    const id = await book(old, 5);
    const ended = (await endCardBookings((await records.loadMembership(old.id))!, "level_change", actors.admin)).draft;
    await transact(actors.admin, { variableDefinitions: ended.definitions.join(", "), fields: ended.fields.join("\n"), variables: ended.variables, audit: ended.audits });
    const benefits = (await records.loadContract(next.contractId))!.contract.benefits;
    await db.dbWrite("mutation($id: UUID!, $details: Any!) { contract_update(id: $id, data: { details: $details }) }", { id: next.contractId, details: { history: [], genealogy: [], benefits, replacesContractId: old.contractId } });
    const news = async (customerId: string) => (await loadMessages(await sessionOf(next, customerId))).map((message) => message.id).filter((key) => key.startsWith("stay:"));
    expect(await news(old.customerId)).toEqual([`stay:cancelled:${id}`]);
    expect(await news(next.customerId)).toEqual([]);
  }, 30_000);

  it("counts member bookings in the VIP Points Report", async () => {
    await openHotel();
    const { act } = await import("./vip-work/reports");
    const month = day(5).slice(0, 7);
    const report = async () => {
      const { file } = await act(actors.admin, { action: "points", id: null, values: { month } });
      return Object.fromEntries(file!.content.split("\r\n").slice(1).map((line) => line.replaceAll('"', "").split(",").slice(1)).map(([name, points]) => [name, Number(points)]));
    };
    const before = await report();
    const card = await newCard();
    const id = await book(card, 5);
    const { points } = (await stay(id)).nights[0];
    expect((await report()).held_for_stays - before.held_for_stays).toBe(points);
    await cancel(card, id, "free");
    const after = await report();
    expect([after.held_for_stays - before.held_for_stays, after.cancelled - before.cancelled]).toEqual([0, points]);
  }, 40_000);

  it("needs a second person for points that staff ask for", async () => {
    await openHotel();
    const card = await newCard();
    const { id } = await stays.requestStay({ actor: actors.gsd, membershipId: card.id }, await request(card, 5, 1));
    expect((await stay(id)).createdById).toBe(actors.gsd.userId);
    await expect(stays.acceptStay(actors.gsd, id)).rejects.toMatchObject({ code: "second_person_required" });
    await stays.acceptStay(actors.admin, id);
    // Money alone needs no second person.
    const money = await stays.requestStay({ actor: actors.gsd, membershipId: card.id }, await request(card, 9, 1, { usePoints: false }));
    await stays.acceptStay(actors.gsd, money.id);
    expect((await stay(money.id)).status).toBe("pending_payment");
  }, 30_000);

  it("never gives one room to a member booking and to the hotel desk", async () => {
    await openHotel(1);
    const work = await import("@/server/services/vip-work/dispatch");
    const [card, guest] = [await newCard(), await newCard()];
    const desk = (from: number) => work.actArea(actors.admin, "stays", { action: "book", id: null, values: { card: guest.id, room: "Standard Room", checkIn: day(from), nights: "1", guest: "", pay: "points" } });
    try {
      const id = await book(card, 5);
      await expect(desk(5)).rejects.toMatchObject({ code: "room_full" });
      await cancel(card, id, "free");
      await desk(5);
      expect(await claims()).toHaveLength(1);
      await expect(ask(card, 5)).rejects.toMatchObject({ code: "room_full" });
      expect((await bookings(card)).rooms[0].fullNights).toContain(day(5));
      const row = (await work.viewArea(actors.admin, "stays")).rows.find((item) => item.status === "Held" || item.actions?.some((action) => action.key === "cancel"))!;
      await work.actArea(actors.admin, "stays", { action: "cancel", id: row.id, values: { reason: "Test" } });
      expect(await claims()).toEqual([]);
      const both = await Promise.allSettled([desk(7), ask(card, 7)]);
      expect(both.filter((item) => item.status === "fulfilled")).toHaveLength(1);
      expect(await claims()).toHaveLength(1);
    } finally {
      await db.dbWrite('mutation($m: [String!]!) { vipRecord_deleteMany(where: { membershipRef: { in: $m } }) }', { m: made.memberships });
    }
  }, 40_000);

  it("ends hotel desk stays with the card, and never uses the same points twice at the desk", async () => {
    await openHotel(3);
    const work = await import("@/server/services/vip-work/dispatch");
    const { availablePoints } = await import("@/server/services/vip-work/points");
    const book = (card: Card, from: number, nights = 1) => work.actArea(actors.admin, "stays", { action: "book", id: null, values: { card: card.id, room: "Standard Room", checkIn: day(from), nights: String(nights), guest: "", pay: "points" } });
    const status = async (card: Card) => (await db.dbRead<{ vipRecords: Array<{ status: string }> }>("query($m: String!) { vipRecords(where: { membershipRef: { eq: $m }, kind: { eq: \"stay\" } }) { status } }", { m: card.id })).vipRecords.map((row) => row.status).sort();
    try {
      const [moved, ended, busy, empty] = [await newCard(), await newCard(), await newCard(), await newCard({ gift: false })];
      await book(moved, 5);
      await membership.serviceCard(actors.admin, moved.id, { kind: "transfer", requestReference: "REQ", approvalReference: `APR-${uuid()}`, nextCustomerId: await newCustomer(), holderNotified: true });
      expect(await status(moved)).toEqual(["late_cancel"]);
      expect(await availablePoints(actors.admin, moved.id)).toEqual({ weekday: 0, weekend: 0 });
      await book(ended, 5);
      await contracts.cancelContract(actors.admin, ended.contractId, "Asked by the customer");
      expect(await status(ended)).toEqual(["cancelled"]);
      expect(await claims()).toEqual([]);

      // All points of the card at once, twice at the same moment.
      await publishPrice(1_000_000);
      const both = await Promise.allSettled([book(busy, 5, 7), book(busy, 5, 7)]);
      const left = await availablePoints(actors.admin, busy.id);
      expect(left.weekday).toBeGreaterThanOrEqual(0);
      expect(left.weekend).toBeGreaterThanOrEqual(0);
      const used = (await db.dbRead<{ vipRecords: Array<{ data: { nights: Array<{ points: number }> } }> }>("query($m: String!) { vipRecords(where: { membershipRef: { eq: $m }, kind: { eq: \"stay\" } }) { data } }", { m: busy.id })).vipRecords.flatMap((row) => row.data.nights).reduce((sum, night) => sum + night.points, 0);
      expect(both.some((item) => item.status === "fulfilled")).toBe(true);
      expect(used).toBe(10_000);

      // No points on the card: the member keeps the 10% discount.
      await publishPrice(100_000);
      expect((await book(empty, 12)).slip).toContain("900");
    } finally {
      await db.dbWrite('mutation($m: [String!]!) { vipRecord_deleteMany(where: { membershipRef: { in: $m } }) }', { m: made.memberships });
    }
  }, 60_000);

  it("gives the last room to exactly one of several members", async () => {
    await openHotel(1);
    const cards = await Promise.all([newCard(), newCard(), newCard()]);
    const requests = await Promise.all(cards.map((card, index) => request(card, 5 + (index % 2), 2)));
    const results = await Promise.allSettled(cards.map((card, index) => stays.requestStay({ actor: null, membershipId: card.id, customerId: card.customerId }, requests[index])));
    expect(codes(results)).toEqual(["ok", "room_full", "room_full"]);
    expect(await claims()).toHaveLength(2);
  }, 30_000);

  it("saves a stay once when the member taps twice", async () => {
    await openHotel(3);
    const card = await newCard();
    const same = await request(card, 5, 1);
    const who = { actor: null, membershipId: card.id, customerId: card.customerId };
    expect(codes(await Promise.allSettled([1, 2, 3].map(() => stays.requestStay(who, same))))).toEqual(["already_booked", "already_booked", "ok"]);
    expect(await claims()).toHaveLength(1);
  }, 30_000);

  it("never reserves more points than the card has", async () => {
    await openHotel(5);
    const card = await newCard();
    // Two requests that each fit; staff then use points for another stay, so only one of them still fits.
    const first = await ask(card, 5, 5);
    await db.dbWrite('mutation($id: UUID!) { stayBooking_update(id: $id, data: { weekdayPoints: 6000, weekendPoints: 0 }) }', { id: first.id });
    const second = await ask(card, 12, 1);
    await db.dbWrite('mutation($id: UUID!) { stayBooking_update(id: $id, data: { weekdayPoints: 6000, weekendPoints: 0 }) }', { id: second.id });
    expect(codes(await Promise.allSettled([stays.acceptStay(actors.gsd, first.id), stays.acceptStay(actors.admin, second.id)]))).toEqual(["ok", "points_short"]);
    expect(await moves(card)).toEqual(["reserve 1 6000"]);
  }, 30_000);

  it("counts a hotel stay at the counter and a member booking against the same points", async () => {
    await openHotel(5);
    const card = await newCard();
    const { availablePoints } = await import("@/server/services/vip-work/points");
    const { id } = await ask(card, 5, 1);
    await db.dbWrite('mutation($id: UUID!) { stayBooking_update(id: $id, data: { weekdayPoints: 6000, weekendPoints: 0 }) }', { id });
    const key = `HS-${suffix}`;
    const night = { date: day(20), bucket: "weekday", priceCentavos: 200_000, points: 2_000, cashCentavos: 0, parts: [{ tranche: 1, points: 2_000 }] };
    await db.dbWrite("mutation($d: VipRecord_Data!) { vipRecord_insert(data: $d) }", { d: { id: uuid(), kind: "stay", key, status: "held", date: day(20), membershipRef: card.id, createdByUser: actors.gsd.userId, data: { room: "Standard", guest: "Guest", nights: [night], slip: key, checkIn: day(20) } } });
    try {
      expect(await pointsOf(card)).toBe(8_000);
      await expect(stays.acceptStay(actors.gsd, id)).rejects.toMatchObject({ code: "points_short" });
      await db.dbWrite("mutation($k: String!) { vipRecord_updateMany(where: { key: { eq: $k } }, data: { status: \"cancelled\" }) }", { k: key });
      await stays.acceptStay(actors.gsd, id);
      expect(await availablePoints(actors.admin, card.id)).toEqual({ weekday: 1_000, weekend: 3_000 });
    } finally {
      await db.dbWrite("mutation($k: String!) { vipRecord_deleteMany(where: { key: { eq: $k } }) }", { k: key });
    }
  }, 30_000);

  it("returns points on time, once, and frees the room", async () => {
    await openHotel(1);
    const card = await newCard();
    const id = await book(card, 5);
    expect(codes(await Promise.allSettled([cancel(card, id, "free"), cancel(card, id, "free")]))).toEqual(["already_decided", "ok"]);
    expect((await moves(card)).filter((move) => move.startsWith("return"))).toHaveLength(1);
    expect(await pointsOf(card)).toBe(10_000);
    expect(await claims()).toEqual([]);
    expect((await ask(card, 5)).id).toBeTruthy();
  }, 30_000);

  it("asks again when the free time ended, and then loses the points", async () => {
    await openHotel(1);
    const card = await newCard();
    const id = await book(card, 5);
    const cost = 10_000 - await pointsOf(card);
    travel(day(3), "14:00");
    expect((await bookings(card)).stays[0].cancel).toBe("free");
    travel(day(3), "14:01");
    expect((await bookings(card)).stays[0].cancel).toBe("late");
    await expect(cancel(card, id, "free")).rejects.toMatchObject({ code: "outcome_changed" });
    expect((await stay(id)).status).toBe("confirmed");
    await cancel(card, id, "late");
    expect((await stay(id)).status).toBe("late_cancelled");
    expect((await moves(card)).filter((move) => move.startsWith("forfeit"))).toHaveLength(1);
    vi.useRealTimers();
    expect(await pointsOf(card)).toBe(10_000 - cost);
  }, 30_000);

  it("gives the points back whenever AFhomes cancels, and lets only Administrators undo a check-in", async () => {
    await openHotel(1);
    const card = await newCard();
    const id = await book(card, 5, 2);
    travel(day(5));
    await stays.checkInStay(actors.gsd, id, "primary");
    const input = { action: "stay-cancel" as const, id, by: "afhomes" as const, reason: "Water problem", expected: "free" as const };
    await expect(staff.actOnBooking(actors.gsd, input)).rejects.toMatchObject({ code: "already_decided" });
    await staff.actOnBooking(actors.admin, input);
    vi.useRealTimers();
    expect(await pointsOf(card)).toBe(10_000);
  }, 30_000);

  it("records a missed stay only after the arrival day, and only by staff", async () => {
    await openHotel(1);
    const card = await newCard();
    const id = await book(card, 5, 2);
    travel(day(5), "23:00");
    await expect(stays.recordNoShow(actors.gsd, id, "Did not come")).rejects.toMatchObject({ code: "too_early" });
    travel(day(6));
    expect((await bookings(card)).stays[0].status).toBe("confirmed");
    await stays.recordNoShow(actors.gsd, id, "Did not come");
    expect((await moves(card)).some((move) => move.startsWith("forfeit"))).toBe(true);
    await expect(staff.actOnBooking(actors.clerk, { action: "stay-no-show", id, reason: "x" })).rejects.toMatchObject({ status: 403 });
  }, 30_000);

  it("uses a first stay to start the points, only when the yearly goal is approved", async () => {
    await openHotel(2);
    const card = await newCard({ ago: 0, gift: false });
    expect(await bookings(card)).toMatchObject({ points: { weekday: 7_000, weekend: 3_000, firstStay: true }, firstStayNeedsCentavos: 100_000 });
    const id = await book(card, 5);
    expect(await stay(id)).toMatchObject({ provisional: true, status: "confirmed" });
    expect(await moves(card)).toEqual([]);
    travel(day(5));
    await addBill(card.id, 100_000, "submitted");
    await expect(stays.checkInStay(actors.gsd, id, "primary")).rejects.toMatchObject({ code: "first_stay_short" });
    expect((await records.loadMembership(card.id))!.deemedPadDate).toBeUndefined();
    expect(await records.loadLedgerEntries(card.id)).toEqual([]);
    await addBill(card.id);
    await stays.checkInStay(actors.gsd, id, "primary");
    expect((await records.loadMembership(card.id))!.deemedPadDate).toBe(day(5));
    expect((await records.loadLedgerEntries(card.id)).map((entry) => `${entry.type} ${entry.bucket} ${entry.points} ${entry.date}`).sort()).toEqual([`release weekday 7000 ${day(5)}`, `release weekend 3000 ${day(5)}`]);
    expect((await moves(card)).filter((move) => move.startsWith("reserve"))).toHaveLength(1);
    expect((await stay(id)).provisional).toBe(false);
  }, 30_000);

  it("does not lose anything for a cancelled or missed first stay", async () => {
    await openHotel(2);
    const card = await newCard({ ago: 0, gift: false });
    const id = await book(card, 5);
    travel(day(4));
    expect((await bookings(card)).stays[0].cancel).toBe("free");
    travel(day(6));
    await stays.recordNoShow(actors.gsd, id, "Did not come");
    expect(await moves(card)).toEqual([]);
    expect((await records.loadMembership(card.id))!.deemedPadDate).toBeUndefined();
  }, 30_000);

  it("refuses a stopped card at every step that needs it, but still completes a stay on the card's last day", async () => {
    await openHotel(3);
    const card = await newCard({ change: { validityEndDate: day(20) } });
    const [id, other] = [await book(card, 5, 2), (await ask(card, 10)).id];
    await change(card, { financialHold: true });
    await expect(ask(card, 12)).rejects.toMatchObject({ code: "card_stopped" });
    await expect(stays.acceptStay(actors.gsd, other)).rejects.toMatchObject({ code: "card_stopped" });
    travel(day(5));
    await expect(stays.checkInStay(actors.gsd, id, "primary")).rejects.toMatchObject({ code: "card_stopped" });
    await change(card, { financialHold: false });
    await stays.checkInStay(actors.gsd, id, "primary");
    await change(card, { validityEndDate: day(7) });
    travel(day(7));
    await stays.completeStay(actors.gsd, id, 2);
    expect((await stay(id)).status).toBe("completed");
  }, 30_000);

  it("ends the former holder's bookings at a transfer and hides them from the next holder", async () => {
    await openHotel(1);
    await openAlm();
    const card = await newCard();
    const id = await book(card, 5);
    const cost = 10_000 - await pointsOf(card);
    await tables.requestTable({ actor: null, membershipId: card.id, customerId: card.customerId }, { venueKey: "alm", date: day(3), time: "18:00", people: 2 });
    const heir = await newCustomer();
    await membership.serviceCard(actors.admin, card.id, { kind: "transfer", requestReference: "REQ", approvalReference: `APR-${uuid()}`, nextCustomerId: heir, holderNotified: true });
    expect((await stay(id)).status).toBe("transfer_cancelled");
    expect(await claims()).toEqual([]);
    expect((await moves(card)).filter((move) => move.startsWith("forfeit"))).toHaveLength(1);
    const closed = (await records.loadLedgerEntries(card.id)).filter((entry) => entry.type === "transfer").reduce((sum, entry) => sum + entry.points, 0);
    expect(closed).toBe(10_000 - cost);
    const next = { ...card, customerId: heir };
    expect(await bookings(next)).toMatchObject({ stays: [], tables: [], waits: [], points: { weekday: 0, weekend: 0 } });
    expect((await view.loadPortalOverview(await sessionOf(next))).events).toEqual([]);
    await expect(cancel(next, id, "free")).rejects.toMatchObject({ status: 404 });
  }, 30_000);

  it("never loses track of a booking made during a transfer", async () => {
    await openHotel(1);
    const card = await newCard();
    const heir = await newCustomer();
    const wanted = await request(card, 5, 1);
    await Promise.allSettled([
      stays.requestStay({ actor: null, membershipId: card.id, customerId: card.customerId }, wanted),
      membership.serviceCard(actors.admin, card.id, { kind: "transfer", requestReference: "REQ", approvalReference: `APR-${uuid()}`, nextCustomerId: heir, holderNotified: true }),
    ]);
    const moved = (await records.loadMembership(card.id))!.customerId === heir;
    const open = (await repo.loadCardBookings(card.id)).stays.filter((row) => row.status === "requested");
    // Either the transfer won and nothing is open, or the booking came first and the transfer must be tried again.
    expect(moved ? open.length : 0).toBe(0);
  }, 30_000);

  it("frees the room and gives the points back when the contract is cancelled", async () => {
    await openHotel(1);
    const card = await newCard();
    const id = await book(card, 5);
    await contracts.cancelContract(actors.admin, card.contractId, "Asked by the customer");
    expect((await records.loadMembership(card.id))!.status).toBe("cancelled");
    expect(await stay(id)).toMatchObject({ status: "cancelled", endedBy: "afhomes" });
    expect((await moves(card)).filter((move) => move.startsWith("return"))).toHaveLength(1);
    expect(await claims()).toEqual([]);
  }, 30_000);

  it("leaves nothing behind when a customer is permanently deleted", async () => {
    await openHotel(1);
    await openAlm();
    const card = await newCard();
    await book(card, 5);
    await tables.requestTable({ actor: null, membershipId: card.id, customerId: card.customerId }, { venueKey: "alm", date: day(3), time: "18:00", people: 2 });
    const other = await newCard();
    await waits.joinWaitingList({ membershipId: other.id, customerId: other.customerId }, { roomKey: "hotel-standard", date: day(5) });
    const work = await import("@/server/services/vip-work/dispatch");
    await work.actArea(actors.admin, "stays", { action: "book", id: null, values: { card: card.id, room: "Standard Room", checkIn: day(8), nights: "1", guest: "", pay: "points" } });
    expect(await claims()).toHaveLength(2);
    const cleanup = await import("@/server/services/data-cleanup");
    const boss = await (await import("@/server/auth/actor")).resolveActorFromSessionCookie(await sessionCookieFor((await import("@/app/api/v1/session/route")).POST, account("sample-super-claud").email, account("sample-super-claud").password));
    const before = (await cleanup.getPurgeSettings(boss!)).testingMode;
    await cleanup.setTestingMode(boss!, true);
    try {
      for (const one of [card, other]) {
        const name = (await db.dbRead<{ customer: { displayName: string } }>("query($id: UUID!) { customer(id: $id) { displayName } }", { id: one.customerId })).customer.displayName;
        const preview = await cleanup.previewPurge(boss!, { type: "customer", customerId: one.customerId });
        expect(preview.counts).toMatchObject(one === card ? { stayBookings: 1, tableBookings: 1 } : { stayWaits: 1 });
        await cleanup.purge(boss!, { type: "customer", customerId: one.customerId, confirmation: name, reason: "Emulator test cleanup" });
      }
    } finally { await cleanup.setTestingMode(boss!, before); }
    const left = await db.dbRead<Record<string, unknown[]>>("query($m: [UUID!]!) { stayBookings(where: { membership: { id: { in: $m } } }) { id } stayWaits(where: { membership: { id: { in: $m } } }) { id } tableBookings(where: { membership: { id: { in: $m } } }) { id } stayPointsMovements(where: { membership: { id: { in: $m } } }) { type } stayNightClaims(where: { membership: { id: { in: $m } } }) { unit } }", { m: [card.id, other.id] });
    expect(Object.values(left).flat()).toEqual([]);
    expect(await claims()).toEqual([]);
  }, 60_000);

  it("waits for Finance when some nights are paid with money", async () => {
    await openHotel(2);
    const [card, other] = [await newCard(), await newCard()];
    const { id } = await ask(card, 5, 2, { usePoints: false });
    const price = (await stay(id)).moneyCentavos!;
    expect(price).toBe(180_000);
    await stays.acceptStay(actors.gsd, id);
    expect((await stay(id)).status).toBe("pending_payment");
    await expect(staff.actOnBooking(actors.gsd, { action: "stay-payment", id, reference: "OR 1" })).rejects.toMatchObject({ status: 403 });
    await staff.actOnBooking(actors.finance, { action: "stay-payment", id, reference: ` or ${suffix} ` });
    expect(await stay(id)).toMatchObject({ status: "confirmed", moneyReference: `OR ${suffix}` });
    const second = (await ask(other, 5, 2, { usePoints: false })).id;
    await stays.acceptStay(actors.gsd, second);
    await expect(staff.actOnBooking(actors.finance, { action: "stay-payment", id: second, reference: `OR ${suffix}` })).rejects.toMatchObject({ code: "duplicate_number" });
    const bill = `BILL ${suffix}`;
    await db.dbWrite('mutation($m: UUID!, $r: String!) { resortSpend_updateMany(where: { membership: { id: { eq: $m } } }, data: { verificationRef: $r }) }', { m: other.id, r: bill });
    await expect(staff.actOnBooking(actors.finance, { action: "stay-payment", id: second, reference: bill })).rejects.toMatchObject({ code: "duplicate_number" });
    await cancel(card, id, "free");
    const row = (await staff.listBookings(actors.finance)).stays.find((item) => item.id === id)!;
    expect(row).toMatchObject({ moneyToSettle: true, card: { phone: "09170000000" } });
    await staff.actOnBooking(actors.finance, { action: "stay-settled", id, note: "Paid back in cash" });
    expect((await staff.listBookings(actors.finance)).stays.find((item) => item.id === id)!.moneyToSettle).toBe(false);
  }, 30_000);

  it("takes no card discount off the money part of a stay that also uses points", async () => {
    await openHotel(2, 300_000);
    const card = await newCard();
    expect(await bookings(card)).toMatchObject({ discountPercent: 10, rooms: [{ prices: [{ priceCentavos: 300_000 }] }] });
    const mixed = await stay((await ask(card, 5, 7)).id);
    // Seven nights cost 21,000 pesos; all 10,000 points pay for part of them, and one night is paid with both.
    expect(mixed.weekdayPoints + mixed.weekendPoints).toBe(10_000);
    expect(mixed.moneyCentavos).toBe(1_100_000);
    expect(mixed.nights.some((night) => night.points > 0 && night.cashCentavos! > 0)).toBe(true);
  }, 30_000);

  it("ends an unanswered or unpaid stay by itself, with its room and points", async () => {
    await openHotel(1);
    const card = await newCard();
    const { id } = await ask(card, 5, 7);
    expect((await stay(id)).weekdayPoints).toBeGreaterThan(0);
    await db.dbWrite('mutation($id: UUID!) { stayBooking_update(id: $id, data: { moneyNights: 1, moneyCentavos: "90000" }) }', { id });
    await stays.acceptStay(actors.gsd, id);
    expect(await pointsOf(card)).toBeLessThan(10_000);
    travel(day(6));
    expect((await bookings(card)).stays[0].status).toBe("lapsed");
    expect(await pointsOf(card)).toBe(10_000);
    // Money that came too late is recorded and settled; the stay does not come back.
    expect((await staff.listBookings(actors.finance)).stays.find((item) => item.id === id)).toMatchObject({ status: "lapsed", paymentLate: true });
    await staff.actOnBooking(actors.finance, { action: "stay-payment", id, reference: `LATE ${suffix}` });
    expect((await staff.listBookings(actors.finance)).stays.find((item) => item.id === id)).toMatchObject({ status: "cancelled", moneyToSettle: true, paymentLate: false });
    expect(await pointsOf(card)).toBe(10_000);
    expect((await moves(card)).filter((row) => row.startsWith("return"))).not.toEqual([]);
    expect(await claims()).toEqual([]);
    const other = await newCard();
    const next = await stays.requestStay({ actor: null, membershipId: other.id }, await (async () => { const base = await request(other, 8, 1); return base; })());
    expect(next.id).toBeTruthy();
  }, 30_000);

  it("offers a freed room to the first member waiting, and keeps it for them", async () => {
    await openHotel(1);
    const [guest, first, second, quick] = await Promise.all([newCard(), newCard(), newCard(), newCard()]);
    const night = { roomKey: "hotel-standard", date: day(5) };
    const join = (card: Card) => waits.joinWaitingList({ membershipId: card.id, customerId: card.customerId }, night);
    await expect(join(first)).rejects.toMatchObject({ code: "room_free" });
    const id = await book(guest, 5);
    const one = await join(first);
    await expect(join(first)).rejects.toMatchObject({ code: "already_waiting" });
    const two = await join(second);
    await expect(waits.offerRoom(actors.gsd, one.id)).rejects.toMatchObject({ code: "room_full" });
    await cancel(guest, id, "free");
    await expect(waits.offerRoom(actors.gsd, two.id)).rejects.toMatchObject({ code: "not_first" });
    expect((await staff.listBookings(actors.gsd)).waits.map((wait) => [wait.id, wait.place, wait.roomFree])).toEqual([[one.id, 1, true], [two.id, 2, true]]);
    await waits.offerRoom(actors.gsd, one.id);
    await expect(ask(quick, 5)).rejects.toMatchObject({ code: "room_full" });
    expect((await bookings(first)).rooms[0].fullNights).not.toContain(day(5));
    expect((await bookings(quick)).rooms[0].fullNights).toContain(day(5));
    expect((await ask(first, 5)).id).toBeTruthy();
    expect((await bookings(first)).waits).toEqual([]);
    expect(await claims()).toHaveLength(1);
  }, 40_000);

  it("tells the member what AFhomes answered, and nothing about the member's own cancelling", async () => {
    await openHotel(1);
    await openAlm();
    const { loadMessages } = await import("./portal-messages");
    // The points these cards received today are news too, but not of a booking.
    const news = async (card: Card, customerId?: string) => (await loadMessages(await sessionOf(card, customerId))).map((message) => message.id).filter((id) => !id.startsWith("points:"));
    const [guest, next] = await Promise.all([newCard(), newCard()]);
    const { id: asked } = await ask(guest, 5);
    expect(await news(guest)).toEqual([]);
    await stays.acceptStay(actors.gsd, asked);
    const { id: table } = await tables.requestTable({ actor: null, membershipId: guest.id, customerId: guest.customerId }, { venueKey: "alm", date: day(4), time: "18:00", people: 2 });
    await tables.confirmTable(actors.gsd, table);
    expect((await news(guest)).sort()).toEqual([`stay:confirmed:${asked}`, `table:confirmed:${table}`]);
    // Another person's session of the same card, as after a transfer.
    expect(await news(guest, next.customerId)).toEqual([]);
    const line = await waits.joinWaitingList({ membershipId: next.id, customerId: next.customerId }, { roomKey: "hotel-standard", date: day(5) });
    await tables.cancelTable({ actor: null, customerId: guest.customerId }, table);
    await cancel(guest, asked, "free");
    expect(await news(guest)).toEqual([]);
    await waits.offerRoom(actors.gsd, line.id);
    expect(await news(next)).toEqual([`offer:${line.id}`]);
  }, 40_000);

  it("emails the member what AFhomes answered, once, and only when both switches are on", async () => {
    await openHotel(3);
    await openAlm();
    const { tellMember } = await import("./booking-email");
    const real = globalThis.fetch;
    let mailWorks = true;
    const mails: Array<{ to_email: string; subject: string; message: string }> = [];
    vi.stubGlobal("fetch", async (url: string | URL | Request, init?: RequestInit) => {
      if (!String(url instanceof Request ? url.url : url).includes("api.emailjs.com")) return real(url, init);
      mails.push(JSON.parse(String(init!.body)).template_params);
      return new Response("", { status: mailWorks ? 200 : 500 });
    });
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const logged = async (card: Card) => (await db.dbRead<{ vipRecords: Array<{ key: string; status: string }> }>('query($m: String!) { vipRecords(where: { kind: { eq: "email" }, membershipRef: { eq: $m } }) { key status } }', { m: card.id })).vipRecords;
    try {
      const [quiet, guest, unlucky] = [await newCard(), await newCard(), await newCard()];
      for (const card of [quiet, guest, unlucky]) {
        await db.dbWrite("mutation($id: UUID!, $p: Any!) { customer_update(id: $id, data: { profile: $p }) }", { id: card.customerId, p: { firstName: "Booking", mobileNumber: "09170000000", email: `member-${card.id}@example.test` } });
      }
      // The booking switch alone is not enough: nothing is logged that could go out later.
      vi.stubEnv("AFHOMES_BOOKING_EMAIL_LIVE", "true");
      vi.stubEnv("AFHOMES_EMAIL_LIVE", "");
      await staff.actOnBooking(actors.gsd, { action: "stay-accept", id: (await ask(quiet, 5)).id });
      expect(await logged(quiet)).toEqual([]);

      vi.stubEnv("AFHOMES_EMAIL_LIVE", "true");
      for (const name of ["SERVICE", "TEMPLATE", "PUBLIC", "PRIVATE"]) vi.stubEnv(`AFHOMES_EMAILJS_${name}`, "test");
      const { id, reference } = await ask(guest, 5);
      await staff.actOnBooking(actors.gsd, { action: "stay-accept", id });
      await expect(staff.actOnBooking(actors.gsd, { action: "stay-accept", id })).rejects.toMatchObject({ code: "already_decided" });
      await tellMember(actors.gsd, { action: "stay-accept", id });
      expect(await logged(guest)).toEqual([{ key: `email:booking:stay:confirmed:${id}`, status: "sent" }]);
      expect(mails).toHaveLength(1);
      expect(mails[0]).toMatchObject({ to_email: `member-${guest.id}@example.test`, subject: "Your room request" });
      expect(mails[0].message).toContain(`Reference: ${reference}`);

      // A mail service that fails does not undo or stop the answer.
      mailWorks = false;
      const table = await tables.requestTable({ actor: null, membershipId: unlucky.id, customerId: unlucky.customerId }, { venueKey: "alm", date: day(4), time: "18:00", people: 2 });
      await staff.actOnBooking(actors.gsd, { action: "table-confirm", id: table.id });
      expect((await repo.loadTable(table.id))!.status).toBe("confirmed");
      expect(await logged(unlucky)).toEqual([{ key: `email:booking:table:confirmed:${table.id}`, status: "failed" }]);

      // The card now belongs to someone else, who must not read about this booking.
      mailWorks = true;
      const next = await ask(unlucky, 6);
      await stays.acceptStay(actors.gsd, next.id);
      await change(unlucky, { customerId: guest.customerId });
      await tellMember(actors.gsd, { action: "stay-accept", id: next.id });
      expect(await logged(unlucky)).toHaveLength(1);
      expect(mails).toHaveLength(2);
      expect(log).not.toHaveBeenCalled();
    } finally {
      log.mockRestore();
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
      configureEmulatorEnv();
      await db.dbWrite("mutation($m: [String!]!) { vipRecord_deleteMany(where: { membershipRef: { in: $m } }) }", { m: made.memberships });
    }
  }, 60_000);

  it("stops new bookings of a card that was reported missing", async () => {
    await openHotel(1);
    const card = await newCard();
    expect((await bookings(card)).blocked).toBeNull();
    await change(card, { cardState: { issueNumber: 1, stopped: { date: today, condition: "lost", actorId: "test" } } });
    expect((await bookings(card)).blocked).toBe("card");
    expect(await view.loadPortalOverview(await sessionOf(card))).toMatchObject({ notice: "stopped", cardCode: null, points: { total: 10_000 } });
  }, 30_000);

  it("lets an offer run out after a day", async () => {
    await openHotel(1);
    const [guest, first, quick] = await Promise.all([newCard(), newCard(), newCard()]);
    const id = await book(guest, 8);
    const one = await waits.joinWaitingList({ membershipId: first.id, customerId: first.customerId }, { roomKey: "hotel-standard", date: day(8) });
    await cancel(guest, id, "free");
    await waits.offerRoom(actors.gsd, one.id);
    travel(day(2), "23:59");
    expect((await bookings(first)).waits).toEqual([]);
    const next = await request(quick, 8, 1);
    expect((await stays.requestStay({ actor: null, membershipId: quick.id }, next)).id).toBeTruthy();
    expect(await claims()).toHaveLength(1);
    expect((await waits.joinWaitingList({ membershipId: first.id, customerId: first.customerId }, { roomKey: "hotel-standard", date: day(8) })).id).toBeTruthy();
  }, 40_000);

  it("never seats more guests than the restaurant has places", async () => {
    await openAlm(5);
    const cards = await Promise.all([newCard(), newCard(), newCard()]);
    const table = { venueKey: "alm" as const, date: day(4), time: "18:00", people: 2 };
    const results = await Promise.allSettled(cards.map((card) => tables.requestTable({ actor: null, membershipId: card.id, customerId: card.customerId }, table)));
    expect(codes(results)).toEqual(["ok", "ok", "table_full"]);
    const { id } = (results.find((item) => item.status === "fulfilled") as PromiseFulfilledResult<{ id: string }>).value;
    await tables.confirmTable(actors.gsd, id);
    await expect(tables.completeTable(actors.gsd, id)).rejects.toMatchObject({ code: "too_early" });
    travel(day(4), "20:00");
    await tables.completeTable(actors.gsd, id);
    await expect(tables.missTable(actors.gsd, id)).rejects.toMatchObject({ code: "already_decided" });
    vi.useRealTimers();
    for (const bad of [{ ...table, time: "15:00" }, { ...table, date: today }, { ...table, people: 6 }]) {
      await expect(tables.requestTable({ actor: null, membershipId: cards[0].id }, bad)).rejects.toMatchObject({ status: 422 });
    }
  }, 30_000);

  it("does not take away rooms that are booked, and keeps confirmed stays when a place closes", async () => {
    await openHotel(2);
    const cards = await Promise.all([newCard(), newCard()]);
    for (const card of cards) await book(card, 5);
    const room = { action: "room" as const, key: "hotel-standard", version: 1, units: 1, maxGuests: 2 };
    await expect(setup.changeSetup(actors.admin, room)).rejects.toMatchObject({ code: "rooms_in_use" });
    await setup.changeSetup(actors.admin, { ...room, units: 3 });
    await expect(setup.changeSetup(actors.admin, { ...room, units: 4 })).rejects.toMatchObject({ code: "retry" });
    await setup.changeSetup(actors.admin, { action: "venue", key: "hotel", version: 1, open: false, closedDates: [], cutoffHours: 24, checkInTime: "15:00", closedWeekdays: [], tableTimes: [], tableSeats: 0 });
    const data = await bookings(cards[0]);
    expect(data.rooms).toEqual([]);
    expect(data.stays[0]).toMatchObject({ status: "confirmed", cancel: "free", cutoffAt: expect.stringContaining(day(3)) });
  }, 30_000);

  it("does not accept a request after the place closed, until it opens again", async () => {
    await openHotel(2);
    await openAlm();
    const [card, other] = [await newCard(), await newCard()];
    const { id } = await ask(card, 5);
    const late = (await ask(other, 5)).id;
    const table = await tables.requestTable({ actor: null, membershipId: card.id }, { venueKey: "alm", date: day(5), time: "18:00", people: 2 });
    const hotel = { action: "venue" as const, key: "hotel" as const, open: true, closedDates: [] as string[], cutoffHours: 48, checkInTime: "14:00", closedWeekdays: [], tableTimes: [], tableSeats: 0 };
    const alm = { ...hotel, key: "alm" as const, cutoffHours: 0, tableTimes: ["12:00", "18:00"], tableSeats: 10 };
    await setup.changeSetup(actors.admin, { ...hotel, version: 1, open: false });
    await setup.changeSetup(actors.admin, { ...alm, version: 1, open: false });
    await expect(stays.acceptStay(actors.gsd, id)).rejects.toMatchObject({ code: "place_closed" });
    await expect(tables.confirmTable(actors.gsd, table.id)).rejects.toMatchObject({ code: "place_closed" });
    await setup.changeSetup(actors.admin, { ...hotel, version: 2, closedDates: [day(5)] });
    await expect(stays.acceptStay(actors.gsd, id)).rejects.toMatchObject({ code: "place_closed" });
    await stays.declineStay(actors.gsd, late, "Closed that day");
    await setup.changeSetup(actors.admin, { ...hotel, version: 3 });
    await setup.changeSetup(actors.admin, { ...alm, version: 2 });
    await stays.acceptStay(actors.gsd, id);
    await tables.confirmTable(actors.gsd, table.id);
    expect((await stay(id)).status).toBe("confirmed");
  }, 30_000);

  it("lets counter staff find a member and see the points, and nobody without the booking permission", async () => {
    await openHotel(2);
    const card = await newCard();
    const list = await import("@/app/api/v1/bookings/members/route");
    const one = await import("@/app/api/v1/bookings/members/[id]/route");
    const find = await call(list.GET as never, { path: "/api/v1/bookings/members", cookie: cookies.gsd });
    expect(find.status).toBe(200);
    expect(find.body.items).toContainEqual({ membershipId: card.id, customerName: expect.stringContaining("Booking Member"), vipNumber: card.vip });
    const plan = await call(one.GET as never, { path: `/api/v1/bookings/members/${card.id}`, params: { id: card.id }, cookie: cookies.gsd });
    expect(plan.body).toMatchObject({ discountPercent: 10, points: { weekday: 7_000, weekend: 3_000, firstStay: false } });
    for (const role of ["finance", "clerk"]) expect((await call(list.GET as never, { path: "/api/v1/bookings/members", cookie: cookies[role] })).status).toBe(403);
    await change(card, { status: "suspended" });
    await expect(staff.bookingMemberPlan(actors.gsd, card.id)).rejects.toMatchObject({ code: "card_stopped" });
  }, 30_000);

  it("adds and removes holidays", async () => {
    await setup.changeSetup(actors.admin, { action: "holiday-add", date: day(9), name: "Local holiday" });
    expect((await repo.loadBookingSetup()).holidays).toContainEqual({ date: day(9), name: "Local holiday", added: true });
    await setup.changeSetup(actors.admin, { action: "holiday-remove", date: "2027-12-25" });
    expect((await repo.loadBookingSetup()).holidays.some((item) => item.date === "2027-12-25")).toBe(false);
  });

  it("answers staff by role, and members only for their own bookings", async () => {
    await openHotel(1);
    const [card, stranger] = [await newCard(), await newCard()];
    const { id } = await ask(card, 5);
    const list = await import("@/app/api/v1/bookings/route");
    const act = await import("@/app/api/v1/bookings/act/route");
    const get = (role: string) => call(list.GET as never, { path: "/api/v1/bookings", cookie: cookies[role] });
    for (const role of ["admin", "gsd", "finance"]) expect((await get(role)).status).toBe(200);
    expect((await get("clerk")).status).toBe(403);
    expect((await call(act.POST as never, { path: "/api/v1/bookings/act", method: "POST", body: { action: "stay-check-in", id, holder: "primary", idChecked: false }, cookie: cookies.gsd })).status).toBe(422);
    expect((await call(act.POST as never, { path: "/api/v1/bookings/act", method: "POST", body: { action: "stay-accept", id }, cookie: cookies.finance })).status).toBe(403);
    await expect(cancel(stranger, id, "free")).rejects.toMatchObject({ status: 404 });
    expect((await bookings(stranger)).stays).toEqual([]);
    const portal = await import("@/app/api/v1/portal/bookings/route");
    expect((await call(portal.GET as never, { path: "/api/v1/portal/bookings" })).status).toBe(401);
  }, 30_000);
});
