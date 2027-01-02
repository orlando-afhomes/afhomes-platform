// @vitest-environment node
// Member portal, stage 2 (docs/implementation/member-portal): card QR code, claiming points, receipts from members and declining a bill.
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { MembershipPoints, StayPointsAction } from "@/data/contracts/stay-points";
import type { MemberReceipt, PortalOverview } from "@/modules/customer-portal/types";
import { call, configureEmulatorEnv, emulatorsUp, sessionCookieFor, storageEmulatorUp } from "@/server/testing/emulator";
import { addDaysToDate, addYearsToDate, manilaToday } from "@/shared/lib/dates";

vi.mock("@/server/db", async (original) => {
  const actual = await original<typeof import("@/server/db")>();
  return { ...actual, dbWrite: vi.fn(actual.dbWrite) };
});

configureEmulatorEnv();
const up = (await emulatorsUp()) && (await storageEmulatorUp());
const { account } = await import("@/server/testing/sample-accounts");

describe.skipIf(!up)("member portal stage 2 (emulators)", () => {
  let db: typeof import("@/server/db");
  let sessions: typeof import("@/server/auth/portal-session");
  let secrets: typeof import("@/server/security/portal-secret");
  let view: typeof import("@/server/services/portal-view");
  let claims: typeof import("@/server/services/portal-claim");
  let receipts: typeof import("@/server/services/portal-receipts");
  let membership: typeof import("@/server/services/membership");
  let stayPoints: typeof import("@/server/services/stay-points");
  let routes: Record<"activate" | "appCode" | "scan" | "claim" | "send" | "act" | "list", { [method: string]: Parameters<typeof call>[0] }>;
  const cookies: Record<string, string> = {};
  const actors: Record<string, Awaited<ReturnType<typeof import("@/server/auth/actor").requireActor>>> = {};

  const PIN = "407182";
  const today = manilaToday();
  const years = (count: number) => addYearsToDate(today, count)!;
  const suffix = Date.now();
  const made = { customers: [] as string[], contracts: [] as string[], memberships: [] as string[], outlets: [] as string[] };
  let sequence = 0;
  let venueId = "";
  const uuid = () => crypto.randomUUID().replaceAll("-", "");
  /** A receipt number no other test uses. */
  const newNumber = () => { sequence += 1; return `${suffix}${String(sequence).padStart(3, "0")}`; };

  type Card = { id: string; vip: string; customerId: string; contractId: string };
  type OpenCard = Card & { token: string };
  type Answer = Awaited<ReturnType<typeof call>>;

  beforeAll(async () => {
    db = await import("@/server/db");
    sessions = await import("@/server/auth/portal-session");
    secrets = await import("@/server/security/portal-secret");
    view = await import("@/server/services/portal-view");
    claims = await import("@/server/services/portal-claim");
    receipts = await import("@/server/services/portal-receipts");
    membership = await import("@/server/services/membership");
    stayPoints = await import("@/server/services/stay-points");
    routes = {
      activate: await import("@/app/api/v1/portal/activate/route"), appCode: await import("@/app/api/v1/memberships/[id]/app-code/route") as never,
      scan: await import("@/app/api/v1/memberships/scan/route"), claim: await import("@/app/api/v1/portal/claim/route"), send: await import("@/app/api/v1/portal/receipts/route"),
      act: await import("@/app/api/v1/stay-points/act/route"), list: await import("@/app/api/v1/stay-points/receipts/route"),
    } as unknown as typeof routes;
    const auth = await import("@/server/auth/actor");
    const session = await import("@/app/api/v1/session/route");
    for (const role of ["finance", "admin", "super-claud", "clerk", "gsd", "hr", "svd", "ost"]) {
      const row = account(`sample-${role}`);
      cookies[role] = await sessionCookieFor(session.POST, row.email, row.password);
      actors[role] = (await auth.resolveActorFromSessionCookie(cookies[role]))!;
    }
    venueId = (await db.dbRead<{ outlets: Array<{ id: string }> }>('query { outlets(where: { status: { eq: "active" } }, limit: 1) { id } }')).outlets[0].id;
  }, 90_000);

  afterAll(async () => {
    const own = await db.dbRead<{ resortSpends: Array<{ id: string; verificationRef: string | null }>; portalReceipts: Array<{ id: string }> }>(
      "query($m: [UUID!]!) { resortSpends(where: { membership: { id: { in: $m } } }, limit: 1000) { id verificationRef } portalReceipts(where: { membership: { id: { in: $m } } }, limit: 1000) { id } }", { m: made.memberships });
    await db.dbWrite(`mutation($m: [UUID!]!, $c: [UUID!]!, $k: [UUID!]!, $o: [UUID!]!, $n: [String!]!, $x: [String!]!, $y: [String!]!, $z: [String!]!) @transaction {
      portalReceipt_deleteMany(where: { membership: { id: { in: $m } } })
      portalSession_deleteMany(where: { access: { membership: { id: { in: $m } } } })
      portalAccess_deleteMany(where: { membership: { id: { in: $m } } })
      stayPointsLedgerEntry_deleteMany(where: { membership: { id: { in: $m } } })
      resortSpend_deleteMany(where: { membership: { id: { in: $m } } })
      membership_deleteMany(where: { id: { in: $m } })
      contract_deleteMany(where: { id: { in: $k } })
      customer_deleteMany(where: { id: { in: $c } })
      outlet_deleteMany(where: { id: { in: $o } })
      issuedNumberReservation_deleteMany(where: { number: { in: $n } })
      a: auditEvent_deleteMany(where: { entityId: { in: $x } })
      b: auditEvent_deleteMany(where: { entityId: { in: $y } })
      c: auditEvent_deleteMany(where: { entityId: { in: $z } })
    }`, {
      m: made.memberships, c: made.customers, k: made.contracts, o: made.outlets, n: own.resortSpends.flatMap((row) => row.verificationRef?.toUpperCase() ?? []),
      x: made.memberships, y: own.resortSpends.map((row) => row.id), z: own.portalReceipts.map((row) => row.id),
    });
  }, 60_000);

  async function newCustomer(name = "Stage Member"): Promise<string> {
    const id = uuid();
    sequence += 1;
    await db.dbWrite("mutation($d: Customer_Data!) { customer_insert(data: $d) }", { d: { id, displayName: `${name} ${suffix}-${sequence}`, branchId: "branch-a", status: "approved", dateOfBirth: "1958-04-17", profile: { firstName: "Stage", dateOfBirth: "1958-04-17", tinNumber: "TIN-PRIVATE" } } });
    made.customers.push(id);
    return id;
  }

  const newVip = () => { sequence += 1; return `991230${String((suffix + sequence) % 100_000).padStart(5, "0")}B1C01S`; };

  /** An active, claimed card of its own. `ago` is how many years ago it was settled and claimed. */
  async function newCard(options: { ago?: number; change?: Record<string, unknown> } = {}): Promise<Card> {
    const customerId = await newCustomer();
    const contractId = uuid();
    const id = uuid();
    const vip = newVip();
    const start = years(-(options.ago ?? 0));
    const benefits = { vipDiscountPercent: 15, earningCycles: 5, lifetimePoints: 50_000, pointsPerCycle: 10_000, weekdayPointsPerCycle: 7_000, weekendPointsPerCycle: 3_000, minSpendPerCycleCentavos: 100_000, supplementaryHolders: 0 };
    await db.dbWrite("mutation($k: Contract_Data!, $m: Membership_Data!) @transaction { contract_insert(data: $k) membership_insert(data: $m) }", {
      k: { id: contractId, customerId, productCode: "B1", priceCentavos: "10000000", classification: "S", status: "finalized", createdAt: new Date().toISOString(), details: { history: [], genealogy: [], benefits } },
      m: { id, customerId, contractId, productCode: "B1", status: "active", activationDate: start, fullSettlementDate: start, cardClaimDate: start, cardClaimKind: "actual", validityEndDate: addYearsToDate(start, 7), cardId: vip, financialHold: false, history: [], ...options.change },
    });
    made.contracts.push(contractId);
    made.memberships.push(id);
    return { id, vip, customerId, contractId };
  }
  const change = (card: Card, data: Record<string, unknown>) => db.dbWrite("mutation($id: UUID!, $d: Membership_Data!) { membership_update(id: $id, data: $d) }", { id: card.id, d: data });
  const row = async (card: Card) => (await db.dbRead<{ portalAccesses: Array<{ id: string; version: number; claimedGifts: number[] | null; autoClaim: boolean; pinHash: string | null; pinSalt: string | null }> }>(
    "query($m: UUID!) { portalAccesses(where: { membership: { id: { eq: $m } } }) { id version claimedGifts autoClaim pinHash pinSalt } }", { m: card.id })).portalAccesses[0];

  /** Staff give a code and the holder opens the app with it. */
  async function openApp(card: Card, pin = PIN): Promise<string> {
    const given = await call(routes.appCode.POST, { path: `/api/v1/memberships/${card.id}/app-code`, method: "POST", params: { id: card.id }, body: { idChecked: true }, cookie: cookies.finance, key: null });
    const opened = await call(routes.activate.POST, { path: "/api/v1/portal/activate", method: "POST", body: { vipNumber: card.vip, code: given.body.code, pin, turnstileToken: "test" }, key: null });
    const token = /afhomes_member=([^;]+)/.exec(opened.headers.get("set-cookie") ?? "")?.[1];
    expect(token).toBeTruthy();
    return token!;
  }
  const openCard = async (options: Parameters<typeof newCard>[0] = {}): Promise<OpenCard> => { const card = await newCard(options); return { ...card, token: await openApp(card) }; };
  const sessionOf = async (card: { token: string }) => (await sessions.readPortalSession(card.token))!;
  const overviewOf = async (card: { token: string }): Promise<PortalOverview> => view.loadPortalOverview(await sessionOf(card));
  const codeOf = async (card: { token: string }) => (await overviewOf(card)).cardCode!;
  const transfer = async (card: Card) => {
    const heir = await newCustomer("Stage Heir");
    await membership.serviceCard(actors.admin, card.id, { kind: "transfer", requestReference: "REQ", approvalReference: `APR-${uuid()}`, nextCustomerId: heir, holderNotified: true });
    return heir;
  };

  async function addBill(card: Card, date: string, amountCentavos: number, status = "verified", verificationRef = `BILL ${newNumber()}`) {
    const id = uuid();
    await db.dbWrite("mutation($d: ResortSpend_Data!) { resortSpend_insert(data: $d) }", { d: { id, membershipId: card.id, venueId, date, grossCentavos: String(amountCentavos), excludedCentavos: "0", amountCentavos: String(amountCentavos), status, verificationRef, holder: "primary", description: "Private note", ...(status === "verified" ? { approvedDate: date } : {}), refunds: [] } });
    return id;
  }
  /** Everything about a card that claiming must never change. */
  const records = async (card: Card) => db.dbRead<{ membership: unknown; bills: Array<{ id: string; status: string; verificationRef: string; grossCentavos: string; amountCentavos: string }>; ledger: Array<{ type: string }>; receipts: Array<{ id: string; status: string; billId: string | null; openKey: string | null; declineReason: string | null; decidedById: string | null }> }>(
    `query($m: UUID!) {
      membership(id: $m) { id version status customer { id } cardId history }
      bills: resortSpends(where: { membership: { id: { eq: $m } } }, orderBy: [{ id: ASC }], limit: 200) { id status verificationRef grossCentavos amountCentavos version }
      ledger: stayPointsLedgerEntries(where: { membership: { id: { eq: $m } } }) { type tranche bucket points date }
      receipts: portalReceipts(where: { membership: { id: { eq: $m } } }, orderBy: [{ createdAt: ASC }], limit: 200) { id status billId openKey declineReason decidedById }
    }`, { m: card.id });
  const audits = async (ids: string[]) => (await db.dbRead<{ auditEvents: Array<{ action: string; actorClass: string; actor: { id: string } | null; entityType: string; module: string | null; details: Record<string, unknown> }> }>(
    "query($ids: [String!]!) { auditEvents(where: { entityId: { in: $ids } }, orderBy: [{ occurredAt: ASC }], limit: 200) { action actorClass actor { id } entityType module details } }", { ids })).auditEvents;

  const scan = (code: unknown, role = "finance") => call(routes.scan.POST, { path: "/api/v1/memberships/scan", method: "POST", body: { code }, cookie: cookies[role], key: null });
  const claim = (card: { token: string }, body: unknown = {}) => call(routes.claim.POST, { path: "/api/v1/portal/claim", method: "POST", body, memberCookie: card.token, key: null });
  const send = (card: { token: string }, receiptNumber: string, more: Record<string, unknown> = {}) => call(routes.send.POST, { path: "/api/v1/portal/receipts", method: "POST", body: { venueId, date: today, grossCentavos: 120_000, receiptNumber, ...more }, memberCookie: card.token, key: null });
  const act = (role: string, body: Record<string, unknown>) => call(routes.act.POST, { path: "/api/v1/stay-points/act", method: "POST", body, cookie: cookies[role] });
  const enter = (role: string, card: Card, more: Record<string, unknown> = {}) => act(role, { action: "enter", membershipId: card.id, venueId, date: today, grossCentavos: 120_000, excludedCentavos: 20_000, holder: "primary", description: "Dinner", ...more });
  const listed = async (role = "finance") => (await call(routes.list.GET, { path: "/api/v1/stay-points/receipts", cookie: cookies[role] })).body.items as MemberReceipt[];
  /** The answer without its request id, which is new each time. */
  const errorOf = (answer: Answer) => {
    const { code, message, fields } = answer.body?.error ?? {};
    return { status: answer.status, error: { code, message, fields } };
  };
  const staffBalance = async (card: Card) => (await stayPoints.list(actors.finance)).find((item) => item.membershipId === card.id)!.ledger!.balances;
  async function sentReceipt(card: OpenCard, number = newNumber(), more: Record<string, unknown> = {}): Promise<{ id: string; number: string }> {
    const answer = await send(card, number, more);
    expect(answer.status).toBe(200);
    return { id: answer.body.id, number };
  }

  // ---------------------------------------------------------------- card QR code

  /** A lost card is stopped by one person and replaced on a second person's approval. */
  const replaceCard = async (membershipId: string) => {
    const cards = await import("@/server/services/card-service");
    const stopped = await cards.cardAction(actors.finance, membershipId, { action: "report", condition: "lost", reason: "Portal lost card", idCheck: "Portal ID", feeReceipt: "" });
    await cards.cardAction(actors.admin, membershipId, { action: "decide", requestId: stopped.pending!.id, approved: true, note: "" });
  };
  it("finds the card behind the code, with the same points as staff, and writes nothing", async () => {
    const card = await openCard({ ago: 3 });
    await addBill(card, years(-2), 150_000);
    const code = await codeOf(card);
    expect(code).toMatch(/^AFH1\.[0-9A-F]{32}\.[0-9A-F]{32}$/);
    for (const hidden of [card.vip, card.id, card.customerId]) expect(code.toLowerCase()).not.toContain(hidden.toLowerCase());
    vi.mocked(db.dbWrite).mockClear();
    const found = await scan(code);
    expect(vi.mocked(db.dbWrite)).not.toHaveBeenCalled();
    expect(found.status).toBe(200);
    expect(found.headers.get("cache-control")).toBe("no-store");
    expect(found.body).toEqual({
      membershipId: card.id, customerName: expect.stringContaining("Stage Member"), customerNumber: null, productCode: "B1", vipNumber: card.vip, validUntil: years(4),
      weekdayPoints: 7_000, weekendPoints: 3_000, totalPoints: 10_000, notice: null, discountPercent: 15,
    });
    expect((await records(card)).ledger).toEqual([]);
    // A hand scanner may type small letters and a line break.
    expect((await scan(` ${code.toLowerCase()}\r\n`)).body).toEqual(found.body);
    // The same code each time, so an open screen keeps working.
    expect(await codeOf(card)).toBe(code);
  }, 60_000);

  it("lets only roles with customers.lookup scan", async () => {
    const code = await codeOf(await openCard());
    for (const role of ["finance", "admin", "super-claud", "clerk", "gsd"]) expect((await scan(code, role)).status, role).toBe(200);
    for (const role of ["hr", "svd", "ost"]) expect((await scan(code, role)).status, role).toBe(403);
  }, 60_000);

  it("refuses an old code with one and the same answer, whatever ended it", async () => {
    const old: Record<string, string> = {};
    const renewed = await openCard();
    old["new app code"] = await codeOf(renewed);
    const fresh = await openApp(renewed);

    const moved = await openCard();
    old["transfer"] = await codeOf(moved);
    await transfer(moved);

    const forgotten = await openCard();
    old["holder changed without card servicing"] = await codeOf(forgotten);
    await change(forgotten, { customerId: await newCustomer("Stage Other") });

    const renumbered = await openCard();
    old["card number"] = await codeOf(renumbered);
    await change(renumbered, { cardId: newVip() });

    const replaced = await openCard();
    old["replaced card"] = await codeOf(replaced);
    await replaceCard(replaced.id);

    const cancelled = await openCard();
    old["cancelled card"] = await codeOf(cancelled);
    await change(cancelled, { status: "cancelled" });

    const good = await openCard();
    const goodCode = await codeOf(good);
    const [, id, check] = goodCode.split(".");
    old["tampered check"] = `AFH1.${id}.${check.slice(0, -1)}${check.endsWith("0") ? "1" : "0"}`;
    old["check of another card"] = `AFH1.${id}.${(await codeOf({ token: fresh })).split(".")[2]}`;
    old["made-up card"] = `AFH1.${uuid().toUpperCase()}.${check}`;

    const answers = await Promise.all(Object.entries(old).map(async ([name, code]) => [name, errorOf(await scan(code))] as const));
    expect(answers[0][1]).toMatchObject({ status: 409, error: { code: "card_code_old" } });
    for (const [name, answer] of answers) expect(answer, name).toEqual(answers[0][1]);
    // The present codes work.
    expect((await scan(goodCode)).body.membershipId).toBe(good.id);
    expect((await scan(await codeOf({ token: fresh }))).body.membershipId).toBe(renewed.id);
    const heir = await openApp(moved, "518273");
    expect((await scan(await codeOf({ token: heir }))).body).toMatchObject({ membershipId: moved.id, customerName: expect.stringContaining("Stage Heir") });
  }, 120_000);

  it("says plainly that something else is not a card code", async () => {
    for (const text of ["hello", "AFH1.123", "https://example.test/AFH1"]) expect(errorOf(await scan(text))).toMatchObject({ status: 422, error: { code: "validation_failed", message: "This is not an AFhomes card QR code." } });
    expect(errorOf(await scan(`AFVIP-${"0a1b".repeat(8)}`))).toMatchObject({ status: 422, error: { message: "This is the printed card. Ask for the QR in the member's app, or search the VIP Number." } });
  }, 60_000);

  it("shows staff why a stopped card cannot be used, and gives the member no code", async () => {
    const card = await openCard();
    const code = await codeOf(card);
    for (const [notice, data] of [["hold", { financialHold: true }], ["suspended", { financialHold: false, status: "suspended" }], ["expired", { status: "active", validityEndDate: addDaysToDate(today, -1) }]] as const) {
      await change(card, data);
      expect(await scan(code)).toMatchObject({ status: 200, body: { membershipId: card.id, notice } });
      expect(await overviewOf(card)).toMatchObject({ notice, cardCode: null });
    }
  }, 60_000);

  it("tells the member that a reported card is stopped, and takes no claim or receipt for it", async () => {
    const card = await openCard();
    await change(card, { cardState: { issueNumber: 1, stopped: { date: today, condition: "lost", actorId: "test" } } });
    expect(await overviewOf(card)).toMatchObject({ notice: "stopped", cardCode: null, claim: { total: 0 } });
    expect(errorOf(await claim(card))).toMatchObject({ status: 409, error: { code: "card_stopped" } });
    expect(errorOf(await send(card, newNumber()))).toMatchObject({ status: 409, error: { code: "card_stopped" } });
  }, 60_000);

  // ---------------------------------------------------------------- a bill with a scanned card

  it("lets GSD enter a bill with the scanned code, and gives nothing else of the record back", async () => {
    const card = await openCard({ ago: 3 });
    await addBill(card, years(-2), 150_000);
    const code = await codeOf(card);
    // Without the code the record does not exist for GSD.
    expect(errorOf(await enter("gsd", card))).toMatchObject({ status: 404, error: { code: "not_found" } });
    const saved = await enter("gsd", card, { scannedCode: code });
    expect(saved).toMatchObject({ status: 200 });
    expect(saved.body).toEqual({ membershipId: card.id, customerName: "", productCode: "B1", cardId: card.vip, status: "active", financialHold: false, spends: [], refunds: [], waivers: [], ledger: null } satisfies MembershipPoints);
    const { bills } = await records(card);
    const bill = bills.find((item) => item.status === "submitted")!;
    expect(bill).toMatchObject({ grossCentavos: "120000", amountCentavos: "100000" });
    expect(await audits([bill.id])).toEqual([expect.objectContaining({ action: "RESORT_BILL_ENTERED", actor: { id: actors.gsd.userId }, details: expect.objectContaining({ reason: "Card QR code scanned" }) })]);
    // It counts only after approval, which GSD cannot give.
    expect((await act("gsd", { action: "approve", spendId: bill.id })).status).toBe(403);
    expect((await overviewOf(card)).purchases.find((item) => item.id === bill.id)).toMatchObject({ status: "checking", grossCentavos: 120_000, excludedCentavos: 20_000, amountCentavos: 100_000 });
  }, 60_000);

  it("refuses a bill with another card's code, an old code, a stopped card, or from a role that enters no bills", async () => {
    const card = await openCard();
    const other = await openCard();
    const code = await codeOf(card);
    expect(errorOf(await enter("gsd", card, { scannedCode: await codeOf(other) }))).toMatchObject({ status: 409, error: { code: "card_code_other" } });
    expect(errorOf(await enter("gsd", card, { scannedCode: "24123100001B1C01S" }))).toMatchObject({ status: 422 });
    for (const role of ["hr", "svd", "ost"]) expect((await enter(role, card, { scannedCode: code })).status, role).toBe(403);
    // Finance may see every card, but a wrong scan still stops the bill.
    expect(errorOf(await enter("finance", card, { scannedCode: await codeOf(other) }))).toMatchObject({ error: { code: "card_code_other" } });
    for (const data of [{ financialHold: true }, { financialHold: false, status: "suspended" }, { status: "active", validityEndDate: addDaysToDate(today, -1) }]) {
      await change(card, data);
      expect(errorOf(await enter("gsd", card, { scannedCode: code }))).toMatchObject({ status: 409, error: { code: "card_stopped" } });
    }
    await change(card, { validityEndDate: years(7) });
    await openApp(card);
    expect(errorOf(await enter("gsd", card, { scannedCode: code }))).toMatchObject({ status: 409, error: { code: "card_code_old" } });
    expect((await records(card)).bills).toEqual([]);
    expect((await records(other)).bills).toEqual([]);
  }, 90_000);

  it("saves both bills when two counters enter one without a number at the same moment", async () => {
    const cards = [await openCard(), await openCard()];
    const codes = [await codeOf(cards[0]), await codeOf(cards[1])];
    const both = await Promise.all(cards.map((card, index) => enter("gsd", card, { scannedCode: codes[index] })));
    expect(both.map((item) => item.status)).toEqual([200, 200]);
    const numbers = await Promise.all(cards.map(async (card) => (await records(card)).bills.map((bill) => bill.verificationRef)));
    expect(new Set(numbers.flat()).size).toBe(2);
  }, 60_000);

  // ---------------------------------------------------------------- claiming points

  it("claims by writing only the access row, and never changes points or staff numbers", async () => {
    const card = await openCard({ ago: 3 });
    await addBill(card, years(-2), 150_000);
    const waiting = await overviewOf(card);
    expect(waiting).toMatchObject({ claim: { weekday: 7_000, weekend: 3_000, total: 10_000, years: [1], auto: false }, points: { state: "ready", total: 0 } });
    const before = await records(card);
    const { version } = await row(card);
    vi.mocked(db.dbWrite).mockClear();
    const claimed = await claim(card);
    expect(claimed).toMatchObject({ status: 200, body: waiting.claim });
    expect(claimed.headers.get("cache-control")).toBe("no-store");
    const writes = vi.mocked(db.dbWrite).mock.calls.map(([query]) => query);
    expect(writes).toHaveLength(1);
    expect([...writes[0].matchAll(/\b(\w+)_(?:insert|insertMany|update|updateMany|upsert|delete|deleteMany)\(/g)].map((match) => match[1])).toEqual(["portalAccess", "auditEvent"]);
    expect(await records(card)).toEqual(before);
    expect(before.ledger).toEqual([]);
    expect(await row(card)).toMatchObject({ claimedGifts: [1], autoClaim: false, version });
    expect(await overviewOf(card)).toMatchObject({ claim: { total: 0, years: [] }, points: { weekday: 7_000, weekend: 3_000, total: 10_000 } });

    // A second tap, or two at once, is harmless and writes no second line of history.
    for (const again of [await claim(card), ...(await Promise.all([claim(card), claim(card)]))]) expect(again).toMatchObject({ status: 200, body: { total: 0 } });
    expect((await audits([card.id])).filter((item) => item.action === "MEMBER_POINTS_CLAIMED")).toHaveLength(1);

    // Staff see the whole balance, claimed or not.
    const unclaimed = await openCard({ ago: 3 });
    await addBill(unclaimed, years(-2), 150_000);
    for (const item of [card, unclaimed]) expect(await staffBalance(item)).toMatchObject({ spendableWeekday: 7_000, spendableWeekend: 3_000, released: 10_000 });
    expect(await scan(await codeOf(unclaimed))).toMatchObject({ body: { totalPoints: 10_000 } });
  }, 90_000);

  it("turns automatic claiming on and off without bringing old gifts back", async () => {
    const card = await openCard({ ago: 4 });
    await addBill(card, years(-3), 150_000);
    expect((await overviewOf(card)).claim.years).toEqual([1]);
    expect(await claim(card, { auto: true })).toMatchObject({ status: 200, body: { total: 10_000, auto: true } });
    expect(await overviewOf(card)).toMatchObject({ claim: { total: 0, auto: true }, points: { total: 10_000 } });
    // The second gift arrives while the app claims by itself.
    await addBill(card, addDaysToDate(years(-2), 30)!, 150_000);
    expect(await overviewOf(card)).toMatchObject({ claim: { total: 0, auto: true }, points: { total: 20_000 } });
    // Asking for the same setting again writes nothing.
    vi.mocked(db.dbWrite).mockClear();
    expect((await claim(card, { auto: true })).status).toBe(200);
    expect(vi.mocked(db.dbWrite)).not.toHaveBeenCalled();
    expect(await claim(card, { auto: false })).toMatchObject({ status: 200, body: { auto: false } });
    expect(await overviewOf(card)).toMatchObject({ claim: { total: 0, years: [], auto: false }, points: { total: 20_000 } });
    expect([...(await row(card)).claimedGifts!].sort()).toEqual([1, 2]);
    expect((await audits([card.id])).filter((item) => item.action === "MEMBER_AUTO_CLAIM_CHANGED").map((item) => item.details.newValue).sort()).toEqual(["off", "on"]);
  }, 60_000);

  it("refuses a claim on a stopped card, after the session ended, and when the access changed meanwhile", async () => {
    const card = await openCard({ ago: 3 });
    await addBill(card, years(-2), 150_000);
    await change(card, { financialHold: true });
    expect(errorOf(await claim(card))).toMatchObject({ status: 409, error: { code: "card_stopped" } });
    await change(card, { financialHold: false });

    // The session was read, then staff gave a new code before the claim was written.
    const stale = await sessionOf(card);
    const token = await openApp(card);
    await expect(claims.claimPoints(stale)).rejects.toMatchObject({ status: 409, code: "retry" });
    expect((await claim(card)).status).toBe(401);
    expect(await row(card)).toMatchObject({ claimedGifts: null, autoClaim: false });

    // The card went to another holder at the same moment.
    const former = await sessionOf({ token });
    await transfer(card);
    await expect(claims.claimPoints(former, true)).rejects.toMatchObject({ status: 409, code: "retry" });
    expect(await row(card)).toMatchObject({ claimedGifts: null, autoClaim: false });
    expect((await audits([card.id])).map((item) => item.action)).not.toContain("MEMBER_POINTS_CLAIMED");
  }, 60_000);

  it("starts a new holder without the former holder's claims", async () => {
    const card = await openCard({ ago: 3 });
    await addBill(card, years(-2), 150_000);
    expect((await claim(card, { auto: true })).status).toBe(200);
    expect(await row(card)).toMatchObject({ claimedGifts: [1], autoClaim: true });
    await transfer(card);
    expect(await row(card)).toMatchObject({ claimedGifts: null, autoClaim: false });
    expect(await overviewOf({ token: await openApp(card, "518273") })).toMatchObject({ claim: { total: 0, years: [], auto: false }, points: { state: "waiting", total: 0 } });

    // Also when the holder changed without card servicing: the new code clears them.
    const other = await openCard({ ago: 3 });
    await addBill(other, years(-2), 150_000);
    await claim(other, { auto: true });
    await change(other, { customerId: await newCustomer("Stage Other") });
    await openApp(other, "518273");
    expect(await row(other)).toMatchObject({ claimedGifts: null, autoClaim: false });

    // A new code for the same holder keeps them.
    const same = await openCard({ ago: 3 });
    await addBill(same, years(-2), 150_000);
    await claim(same);
    expect(await overviewOf({ token: await openApp(same) })).toMatchObject({ claim: { total: 0 }, points: { total: 10_000 } });
  }, 90_000);

  // ---------------------------------------------------------------- receipts from members

  it("sends a receipt that counts for nothing and that only this member sees", async () => {
    const card = await openCard();
    const number = newNumber();
    const answer = await send(card, `  or ${number} `);
    expect(answer).toMatchObject({ status: 200, body: { id: expect.stringMatching(/^[0-9a-f]{32}$/) } });
    expect(Object.keys(answer.body)).toEqual(["id"]);
    const seen = await overviewOf(card);
    expect(seen.receipts).toEqual([{ id: answer.body.id, date: today, place: expect.any(String), number: `OR ${number}`, grossCentavos: 120_000, status: "sent", reason: null }]);
    expect(seen.purchases).toEqual([]);
    expect(seen.gifts[0]).toMatchObject({ approvedCentavos: 0, pendingCentavos: 0 });
    expect((await records(card)).bills).toEqual([]);
    expect((await overviewOf(await openCard())).receipts).toEqual([]);

    // The next holder of the card never sees it.
    await transfer(card);
    expect((await overviewOf({ token: await openApp(card, "518273") })).receipts).toEqual([]);
  }, 60_000);

  it("refuses the same number twice, also written in another way or sent at the same moment", async () => {
    const card = await openCard();
    const number = newNumber();
    const both = await Promise.all([send(card, `OR ${number}`), send(card, `or-${number}`), send(card, number)]);
    expect(both.map((item) => item.status).sort()).toEqual([200, 409, 409]);
    for (const text of [number, `OR ${number}`, `No. ${number}`, `${number.slice(0, 4)} ${number.slice(4)}`]) expect(errorOf(await send(card, text)), text).toMatchObject({ status: 409, error: { code: "receipt_exists" } });
    expect((await records(card)).receipts).toHaveLength(1);
  }, 60_000);

  it("warns staff about a likely double: another amount for one visit, or one paper on two cards", async () => {
    const card = await openCard();
    const friend = await openCard();
    const other = await openCard();
    const [visit, shared] = [newNumber(), newNumber()];
    await addBill(card, today, 100_000, "submitted");
    const discounted = await sentReceipt(card, visit, { grossCentavos: 90_000 });
    await addBill(other, today, 120_000, "verified", `OR ${shared}`);
    const same = await sentReceipt(friend, shared);
    const items = await listed();
    expect(items.find((item) => item.id === discounted.id)).toMatchObject({ numberUsed: false, similarBill: { grossCentavos: 100_000, otherCard: false } });
    expect(items.find((item) => item.id === same.id)).toMatchObject({ numberUsed: false, similarBill: { number: `OR ${shared}`, otherCard: true } });
  }, 60_000);

  it("does not let the former holder's waiting receipts use up the new holder's limit", async () => {
    const card = await openCard();
    for (let index = 0; index < 10; index += 1) await sentReceipt(card, newNumber());
    await transfer(card);
    const token = await openApp(card);
    const { sendReceipt } = await import("./portal-receipts");
    const now = await sessionOf({ token });
    // The first day a new holder may send is the day after the transfer.
    const next = { ...now, membership: { ...now.membership, transferDate: "2026-01-01" } };
    await expect(sendReceipt(next, { venueId, date: today, grossCentavos: 50_000, receiptNumber: newNumber() })).resolves.toEqual({ id: expect.any(String) });
  }, 90_000);

  it("holds back endless changes of the claiming switch, but never a claim", async () => {
    const card = await openCard();
    const limit = (await import("./verify-quota")).CLAIM_LIMIT.maxSearches;
    for (let index = 0; index < limit; index += 1) expect((await claim(card, { auto: index % 2 === 0 })).status).toBe(200);
    expect(errorOf(await claim(card, { auto: true }))).toMatchObject({ status: 429, error: { code: "request_limit_reached" } });
    expect((await claim(card)).status).toBe(200);
  }, 90_000);

  const paper = (width = 900, height = 2400) => sharp({ create: { width, height, channels: 3, background: "#fff" } }).withExif({ IFD0: { Copyright: "HOME-ADDRESS" } }).jpeg().toBuffer();
  const photoPath = async (id: string) => (await db.dbRead<{ portalReceipt: { photoPath: string | null } }>("query($id: UUID!) { portalReceipt(id: $id) { photoPath } }", { id })).portalReceipt.photoPath;
  /** The two photo addresses, exactly as a browser calls them. */
  const sendPhoto = async (card: { token: string } | null, id: string, bytes: Buffer, type = "image/jpeg", origin = "http://localhost:3000") => {
    const { NextRequest } = await import("next/server");
    const { POST } = await import("@/app/api/v1/portal/receipts/[id]/photo/route");
    return POST(new NextRequest(`http://localhost:3000/api/v1/portal/receipts/${id}/photo`, { method: "POST", headers: { "content-type": type, origin, ...(card ? { cookie: `afhomes_member=${card.token}` } : {}) }, body: new Uint8Array(bytes) }), { params: Promise.resolve({ id }) });
  };
  const staffPhoto = async (role: string | null, id: string) => {
    const { NextRequest } = await import("next/server");
    const { GET } = await import("@/app/api/v1/stay-points/receipts/[id]/photo/route");
    return GET(new NextRequest(`http://localhost:3000/api/v1/stay-points/receipts/${id}/photo`, { headers: role ? { cookie: `afhomes_session=${cookies[role]}` } : {} }), { params: Promise.resolve({ id }) });
  };

  it("keeps the whole photo of a receipt for staff only, without where it was taken, also after a transfer", async () => {
    const card = await openCard();
    const receipt = await sentReceipt(card);
    expect((await listed()).find((item) => item.id === receipt.id)).toMatchObject({ photoUrl: null });
    expect((await staffPhoto("finance", receipt.id)).status).toBe(404);
    const original = await paper();
    expect(original.includes("HOME-ADDRESS")).toBe(true);
    expect((await sendPhoto(card, receipt.id, original)).status).toBe(200);
    const path = await photoPath(receipt.id);
    // The same photo again, because the first answer was lost, changes nothing.
    expect((await sendPhoto(card, receipt.id, original)).status).toBe(200);
    expect(await photoPath(receipt.id)).toBe(path);

    expect((await listed()).find((item) => item.id === receipt.id)).toMatchObject({ photoUrl: `/api/v1/stay-points/receipts/${receipt.id}/photo` });
    await transfer(card);
    const shown = await staffPhoto("finance", receipt.id);
    expect(Object.fromEntries(shown.headers)).toMatchObject({ "content-type": "image/webp", "cache-control": "private, no-store", "x-content-type-options": "nosniff" });
    const bytes = Buffer.from(await shown.arrayBuffer());
    expect(await sharp(bytes).metadata()).toMatchObject({ format: "webp", width: 900, height: 2400 });
    expect(bytes.includes("HOME-ADDRESS")).toBe(false);
    for (const role of ["hr", "svd", "ost"]) expect((await staffPhoto(role, receipt.id)).status, role).toBe(403);
    expect((await staffPhoto(null, receipt.id)).status).toBe(401);
  }, 60_000);

  it("takes a receipt photo only from the member who sent it, while it waits, and only a real picture", async () => {
    const [card, other] = [await openCard(), await openCard()];
    const receipt = await sentReceipt(card);
    const photo = await paper(300, 400);
    expect((await sendPhoto(other, receipt.id, photo)).status).toBe(404);
    expect((await sendPhoto(null, receipt.id, photo)).status).toBe(401);
    expect((await sendPhoto(card, receipt.id, photo, "image/jpeg", "https://evil.example")).status).toBe(403);
    expect((await sendPhoto(card, receipt.id, photo, "text/html")).status).toBe(422);
    expect((await sendPhoto(card, receipt.id, Buffer.from("not a picture"))).status).toBe(422);
    expect((await sendPhoto(card, receipt.id, Buffer.alloc(2 * 1024 * 1024 + 1))).status).toBe(413);
    expect((await sendPhoto(card, receipt.id, await paper(2100, 2000))).status).toBe(422);
    expect((await act("finance", { action: "decline-receipt", receiptId: receipt.id, reason: "not_found" })).status).toBeLessThan(300);
    expect((await sendPhoto(card, receipt.id, photo)).status).toBe(409);
    expect(await photoPath(receipt.id)).toBeNull();
  }, 60_000);

  it("names the member's own waiting receipt when it is sent again, only while its photo is missing", async () => {
    const card = await openCard();
    const { id, number } = await sentReceipt(card);
    const again = async () => errorOf(await send(card, number)) as { status: number; error: { code: string; fields?: Record<string, string> } };
    expect(await again()).toMatchObject({ status: 409, error: { code: "receipt_exists", fields: { receiptId: id } } });
    expect((await sendPhoto(card, id, await paper(300, 400))).status).toBe(200);
    const after = await again();
    expect(after).toMatchObject({ status: 409, error: { code: "receipt_exists" } });
    expect(after.error.fields).toBeUndefined();
    // The same digits on another receipt: its photo must never go to the first one.
    const other = await sentReceipt(card);
    const mixed = errorOf(await send(card, other.number, { grossCentavos: 12_300 })) as { status: number; error: { code: string; fields?: Record<string, string> } };
    expect(mixed).toMatchObject({ status: 409, error: { code: "receipt_exists" } });
    expect(mixed.error.fields).toBeUndefined();
  }, 30_000);

  it("keeps a photo that was saved although the database's answer was lost, and removes one that was not saved", async () => {
    const actual = await vi.importActual<typeof import("@/server/db")>("@/server/db");
    const storage = await import("@/server/storage");
    const card = await openCard();
    const photo = await paper(300, 400);
    const failing = async (id: string, saveFirst: boolean) => {
      vi.mocked(db.dbWrite).mockImplementation(async (query, variables) => {
        if (!query.includes("photoPath: $path")) return actual.dbWrite(query, variables);
        if (saveFirst) await actual.dbWrite(query, variables);
        throw new Error("connection lost");
      });
      try { return await sendPhoto(card, id, photo); } finally { vi.mocked(db.dbWrite).mockImplementation(actual.dbWrite); }
    };
    const lost = await sentReceipt(card);
    expect((await failing(lost.id, true)).status).toBe(200);
    expect((await staffPhoto("finance", lost.id)).status).toBe(200);
    const unsaved = await sentReceipt(card);
    expect((await failing(unsaved.id, false)).status).toBe(500);
    expect(await photoPath(unsaved.id)).toBeNull();
    expect((await storage.deleteReceiptFolder(unsaved.id)).removed).toBe(0);
    expect((await sendPhoto(card, unsaved.id, photo)).status).toBe(200);
  }, 60_000);

  it("tells the member about a checked receipt and an approved bill, and remembers what was seen until the card changes hands", async () => {
    const messages = await import("@/server/services/portal-messages");
    const { POST } = await import("@/app/api/v1/portal/messages/route");
    const card = await openCard();
    const news = async (who: { token: string }) => (await messages.loadMessages(await sessionOf(who))).map((message) => [message.id, message.unread]);
    const see = (seen: unknown) => call(POST as never, { path: "/api/v1/portal/messages", method: "POST", body: { seen }, memberCookie: card.token, key: null });
    const receipt = await sentReceipt(card);
    expect(await news(card)).toEqual([]);
    await act("finance", { action: "decline-receipt", receiptId: receipt.id, reason: "duplicate" });
    const bill = await addBill(card, today, 50_000);
    expect((await news(card)).sort()).toEqual([[`bill:${bill}`, true], [`receipt:${receipt.id}`, true]]);
    expect((await see([`bill:${bill}`, "bill:someone-else"])).status).toBe(200);
    expect((await news(card)).sort()).toEqual([[`bill:${bill}`, false], [`receipt:${receipt.id}`, true]]);
    expect((await sessionOf(card)).seenMessages).toEqual([`bill:${bill}`]);
    vi.mocked(db.dbWrite).mockClear();
    expect((await see([`bill:${bill}`])).status).toBe(200);
    expect(vi.mocked(db.dbWrite)).not.toHaveBeenCalled();
    expect((await see("all")).status).toBe(422);

    const before = await sessionOf(card);
    await transfer(card);
    await expect(messages.markMessagesSeen(before, [`receipt:${receipt.id}`])).rejects.toMatchObject({ code: "retry" });
    const next = { token: await openApp(card) };
    expect((await sessionOf(next)).seenMessages).toEqual([]);
    expect(await news(next)).toEqual([]);
  }, 60_000);

  it("never keeps more than ten waiting receipts, also when they are sent at the same moment", async () => {
    const card = await openCard();
    for (let index = 0; index < 9; index += 1) await sentReceipt(card, newNumber());
    const together = await Promise.all([1, 2, 3, 4].map(() => send(card, newNumber())));
    expect(together.map((item) => item.status).sort()).toEqual([200, 429, 429, 429]);
    expect((await records(card)).receipts).toHaveLength(10);
  }, 60_000);

  it("saves nothing for a holder whose access ended while the receipt was on its way", async () => {
    const card = await openCard();
    const before = await sessionOf(card);
    await transfer(card);
    const { sendReceipt } = await import("./portal-receipts");
    await expect(sendReceipt(before, { venueId, date: today, grossCentavos: 50_000, receiptNumber: newNumber() })).rejects.toMatchObject({ code: "retry" });
    expect((await records(card)).receipts).toHaveLength(0);
  }, 60_000);

  it("refuses a receipt that is already a bill of this card, but not one that was voided", async () => {
    const card = await openCard();
    const [waiting, counted, voided] = [newNumber(), newNumber(), newNumber()];
    await addBill(card, today, 50_000, "submitted", `OR ${waiting}`);
    await addBill(card, today, 50_000, "verified", counted);
    await addBill(card, today, 50_000, "voided", `OR-${voided}`);
    for (const text of [waiting, `or-${waiting}`, `OR ${counted}`]) expect(errorOf(await send(card, text)), text).toMatchObject({ status: 409, error: { code: "receipt_exists" } });
    expect((await send(card, voided)).status).toBe(200);
  }, 60_000);

  it("tells one member nothing about the receipts and bills of another", async () => {
    const owner = await openCard();
    const other = await openCard();
    const [sent, billed] = [newNumber(), newNumber()];
    await sentReceipt(owner, sent);
    await addBill(owner, today, 50_000, "verified", `OR ${billed}`);
    // The answer is the same as for a number nobody used, so numbers cannot be tested.
    for (const number of [sent, billed, newNumber()]) {
      const answer = await send(other, number);
      expect(answer).toMatchObject({ status: 200, body: { id: expect.any(String) } });
      expect(Object.keys(answer.body)).toEqual(["id"]);
    }
    const text = JSON.stringify(await overviewOf(other));
    for (const hidden of [owner.id, owner.customerId, owner.vip, "Private note"]) expect(text).not.toContain(hidden);
  }, 60_000);

  it("checks the place, the date, the amount and the number", async () => {
    const card = await openCard({ change: { activationDate: addDaysToDate(today, -30) } });
    const closed = uuid();
    await db.dbWrite("mutation($d: Outlet_Data!) { outlet_insert(data: $d) }", { d: { id: closed, key: `stage2-${suffix}`, name: "Closed place", type: "other", status: "inactive", sample: true } });
    made.outlets.push(closed);
    expect((await receipts.receiptPlaces()).map((place) => place.id)).toContain(venueId);
    expect((await receipts.receiptPlaces()).map((place) => place.id)).not.toContain(closed);
    const refused = async (more: Record<string, unknown>, field: string, number = newNumber()) => expect(errorOf(await send(card, number, more)), JSON.stringify(more)).toMatchObject({ status: 422, error: { fields: { [field]: expect.any(String) } } });
    await refused({ venueId: closed }, "venueId");
    await refused({ venueId: uuid() }, "venueId");
    await refused({ date: addDaysToDate(today, 1) }, "date");
    await refused({ date: addDaysToDate(today, -31) }, "date");
    await refused({ date: "2026-02-30" }, "date");
    await refused({ grossCentavos: 1_000_000_001 }, "amount");
    await refused({}, "number", "no number");
    expect((await records(card)).receipts).toEqual([]);
    expect((await send(card, newNumber(), { date: addDaysToDate(today, -30) })).status).toBe(200);
    expect((await send(card, newNumber(), { date: today })).status).toBe(200);

    // After a transfer the dates start on the next day.
    await change(card, { transferDate: addDaysToDate(today, -5) });
    await refused({ date: addDaysToDate(today, -5) }, "date");
    expect((await send(card, newNumber(), { date: addDaysToDate(today, -4) })).status).toBe(200);

    await change(card, { financialHold: true });
    expect(errorOf(await send(card, newNumber()))).toMatchObject({ status: 409, error: { code: "card_stopped" } });
  }, 60_000);

  it("lets ten receipts wait at most, and counts 20 tries a day", async () => {
    const card = await openCard();
    const numbers = Array.from({ length: 10 }, newNumber);
    for (const number of numbers) await sentReceipt(card, number);
    expect(errorOf(await send(card, newNumber()))).toMatchObject({ status: 429, error: { code: "too_many_receipts" } });
    // The tenth itself, sent again because its answer was lost: its photo can still follow.
    const twin = errorOf(await send(card, numbers[9])) as { status: number; error: { code: string; fields?: Record<string, string> } };
    expect(twin).toMatchObject({ status: 409, error: { code: "receipt_exists" } });
    expect(twin.error.fields?.receiptId).toBeTruthy();
    expect((await records(card)).receipts).toHaveLength(10);
    // Staff decided one, so there is room again.
    const [first] = (await records(card)).receipts;
    expect((await act("finance", { action: "decline-receipt", receiptId: first.id, reason: "not_found" })).status).toBe(200);
    await sentReceipt(card);
    // 13 tries so far. A refused one counts too.
    for (let index = 0; index < 7; index += 1) expect(errorOf(await send(card, newNumber()))).toMatchObject({ status: 429, error: { code: "too_many_receipts" } });
    expect(errorOf(await send(card, newNumber()))).toMatchObject({ status: 429, error: { code: "request_limit_reached" } });
    // The limit is per member.
    expect((await send(await openCard(), newNumber())).status).toBe(200);
  }, 90_000);

  it("shows the receipts to people who enter bills, only for contracts they may see", async () => {
    const card = await openCard();
    const twin = await openCard();
    const { id, number } = await sentReceipt(card);
    const used = await sentReceipt(card, newNumber(), { grossCentavos: 70_000 });
    await addBill(twin, today, 10_000, "verified", used.number);
    await addBill(card, today, 120_000, "submitted");
    const mine = (items: MemberReceipt[]) => items.filter((item) => item.membershipId === card.id);
    for (const role of ["finance", "admin", "super-claud", "clerk"]) expect(mine(await listed(role)).map((item) => item.id).sort(), role).toEqual([id, used.id].sort());
    const items = mine(await listed());
    expect(items.find((item) => item.id === id)).toEqual({
      id, membershipId: card.id, customerName: expect.stringContaining("Stage Member"), vipNumber: card.vip, venueId, venueName: expect.any(String), date: today, grossCentavos: 120_000,
      receiptNumber: number, sentAt: expect.any(String), status: "sent", declineReason: null, photoUrl: null, numberUsed: false, similarBill: { number: expect.anything(), grossCentavos: 120_000, otherCard: false },
    });
    expect(items.find((item) => item.id === used.id)).toMatchObject({ numberUsed: true, similarBill: { grossCentavos: 120_000, otherCard: false } });
    // GSD enters bills but may see no contract, so the list holds nothing. The others may not open it.
    expect(await listed("gsd")).toEqual([]);
    for (const role of ["hr", "svd", "ost"]) expect((await call(routes.list.GET, { path: "/api/v1/stay-points/receipts", cookie: cookies[role] })).status, role).toBe(403);
    const seller = { ...actors.clerk, identity: { ...actors.clerk.identity, roleAccess: { clerk: ["crud:stay-points:view", "crud:stay-points:create", "op:stay-points.enter"] } } } as typeof actors.clerk;
    expect(mine(await receipts.listMemberReceipts(seller))).toEqual([]);
  }, 60_000);

  it("saves a receipt as one bill with its printed number, and the member then sees a purchase", async () => {
    const card = await openCard();
    const { id, number } = await sentReceipt(card, `OR ${newNumber()}`);
    const saved = await enter("clerk", card, { receiptId: id, reference: "TYPED-1" });
    expect(saved.status).toBe(200);
    const after = await records(card);
    expect(after.bills).toEqual([expect.objectContaining({ status: "submitted", verificationRef: number, grossCentavos: "120000", amountCentavos: "100000" })]);
    expect(after.receipts).toEqual([expect.objectContaining({ id, status: "saved", billId: after.bills[0].id, decidedById: actors.clerk.userId })]);
    const seen = await overviewOf(card);
    expect(seen.receipts).toEqual([]);
    expect(seen.purchases).toEqual([expect.objectContaining({ id: after.bills[0].id, reference: number, status: "checking" })]);
    expect((await listed()).find((item) => item.id === id)).toMatchObject({ status: "saved" });

    expect(errorOf(await enter("finance", card, { receiptId: id }))).toMatchObject({ status: 409, error: { code: "already_decided" } });
    expect(errorOf(await act("finance", { action: "decline-receipt", receiptId: id, reason: "duplicate" }))).toMatchObject({ status: 409, error: { code: "already_decided" } });
    expect(errorOf(await send(card, number))).toMatchObject({ status: 409, error: { code: "receipt_exists" } });
    expect((await act("finance", { action: "approve", spendId: after.bills[0].id })).status).toBe(200);
    expect((await overviewOf(card)).purchases[0].status).toBe("counted");
    expect((await records(card)).bills).toHaveLength(1);
  }, 60_000);

  it("keeps the receipt waiting when its bill cannot be saved", async () => {
    const card = await openCard();
    const other = await openCard();
    const { id, number } = await sentReceipt(card);
    expect(errorOf(await enter("finance", other, { receiptId: id }))).toMatchObject({ status: 404 });
    expect(errorOf(await enter("finance", card, { receiptId: uuid() }))).toMatchObject({ status: 404 });
    expect(errorOf(await enter("finance", card, { receiptId: id, excludedCentavos: 120_000 }))).toMatchObject({ status: 422 });
    // Another card already has a bill with this number.
    await addBill(other, today, 10_000, "verified", number);
    expect(errorOf(await enter("finance", card, { receiptId: id }))).toMatchObject({ status: 409, error: { code: "duplicate_number" } });
    // The number was claimed at the same moment by a payment, so only the database can refuse it. Nothing of the bill stays.
    const raced = await sentReceipt(card);
    await db.dbWrite("mutation($d: IssuedNumberReservation_Data!) { issuedNumberReservation_insert(data: $d) }", { d: { numberType: "STAGE2", number: raced.number, month: today, sequence: sequence } });
    try {
      expect(errorOf(await enter("finance", card, { receiptId: raced.id }))).toMatchObject({ status: 409, error: { code: "duplicate_number" } });
    } finally {
      await db.dbWrite("mutation($n: String!) { issuedNumberReservation_deleteMany(where: { number: { eq: $n } }) }", { n: raced.number });
    }
    const left = await records(card);
    expect(left.bills).toEqual([]);
    expect(left.receipts.map((item) => [item.id, item.status, item.billId])).toEqual([[id, "sent", null], [raced.id, "sent", null]]);
    expect((await audits([id, raced.id])).map((item) => item.action)).toEqual(["MEMBER_RECEIPT_SENT", "MEMBER_RECEIPT_SENT"]);
  }, 60_000);

  it("never counts one paper twice when staff typed its number in another way after the member sent it", async () => {
    const card = await openCard();
    const { id, number } = await sentReceipt(card);
    expect((await enter("finance", card, { reference: `OR ${number}` })).status).toBe(200);
    expect((await listed()).find((item) => item.id === id)).toMatchObject({ numberUsed: true });
    expect(errorOf(await enter("finance", card, { receiptId: id }))).toMatchObject({ status: 409, error: { code: "duplicate_number" } });
    expect((await records(card)).bills).toHaveLength(1);
  }, 60_000);

  it("makes one bill when two staff save the same receipt at the same moment", async () => {
    const card = await openCard();
    const { id } = await sentReceipt(card);
    const both = await Promise.all([enter("finance", card, { receiptId: id }), enter("clerk", card, { receiptId: id })]);
    const after = await records(card);
    expect(after.bills).toHaveLength(1);
    expect(after.receipts).toEqual([expect.objectContaining({ status: "saved", billId: after.bills[0].id })]);
    // The slower one is told so, not shown a server error.
    expect(both.map((item) => item.status).sort()).toEqual([200, 409]);
  }, 60_000);

  it("lets the first one decide when one saves and another declines the same receipt", async () => {
    const card = await openCard();
    const { id } = await sentReceipt(card);
    const both = await Promise.all([enter("clerk", card, { receiptId: id }), act("finance", { action: "decline-receipt", receiptId: id, reason: "not_found" })]);
    expect(both.map((item) => item.status).sort()).toEqual([200, 409]);
    const after = await records(card);
    expect(after.receipts[0].status).toBe(both[0].status === 200 ? "saved" : "declined");
    expect(after.bills).toHaveLength(both[0].status === 200 ? 1 : 0);
  }, 60_000);

  it("declines a receipt with a fixed reason, and lets the member send it again", async () => {
    const card = await openCard();
    const { id, number } = await sentReceipt(card);
    for (const role of ["clerk", "gsd", "hr"]) expect((await act(role, { action: "decline-receipt", receiptId: id, reason: "not_found" })).status, role).toBe(403);
    expect((await act("finance", { action: "decline-receipt", receiptId: id, reason: "I do not like it" })).status).toBe(422);
    expect((await act("finance", { action: "decline-receipt", receiptId: uuid(), reason: "not_found" })).status).toBe(404);
    expect((await act("finance", { action: "decline-receipt", receiptId: id, reason: "not_eligible" })).status).toBe(200);
    expect(await records(card)).toMatchObject({ bills: [], receipts: [{ status: "declined", declineReason: "not_eligible", openKey: null, decidedById: actors.finance.userId }] });
    expect((await overviewOf(card)).receipts).toEqual([expect.objectContaining({ id, status: "declined", reason: "not_eligible" })]);
    expect(errorOf(await act("admin", { action: "decline-receipt", receiptId: id, reason: "not_found" }))).toMatchObject({ status: 409, error: { code: "already_decided" } });
    const again = await sentReceipt(card, `OR ${number}`);
    expect((await overviewOf(card)).receipts.map((item) => [item.id, item.status]).sort()).toEqual([[id, "declined"], [again.id, "sent"]].sort());
  }, 60_000);

  // ---------------------------------------------------------------- declining a bill

  it("declines a bill only before approval, by people who approve, and it counts for nothing", async () => {
    const card = await openCard({ ago: 3 });
    const spendId = await addBill(card, years(-2), 150_000, "submitted");
    for (const role of ["clerk", "gsd", "hr", "svd", "ost"]) expect((await act(role, { action: "decline", spendId, reason: "Wrong card" })).status, role).toBe(403);
    for (const reason of ["", "   "]) expect((await act("finance", { action: "decline", spendId, reason })).status).toBe(422);
    expect((await act("finance", { action: "decline", spendId: uuid(), reason: "Wrong card" })).status).toBe(404);
    expect((await overviewOf(card)).gifts[0]).toMatchObject({ pendingCentavos: 150_000 });
    expect((await act("finance", { action: "decline", spendId, reason: " Wrong card " })).status).toBe(200);
    const after = await records(card);
    expect(after.bills).toEqual([expect.objectContaining({ id: spendId, status: "voided" })]);
    expect(after.ledger).toEqual([]);
    const seen = await overviewOf(card);
    expect(seen).toMatchObject({ points: { state: "waiting", total: 0 }, purchases: [{ id: spendId, status: "not_counted" }] });
    expect(seen.gifts[0]).toMatchObject({ approvedCentavos: 0, pendingCentavos: 0, status: "not_received" });
    expect(JSON.stringify(seen)).not.toContain("Wrong card");
    expect(await staffBalance(card)).toMatchObject({ released: 0 });
    expect((await act("finance", { action: "approve", spendId })).status).toBe(409);
    expect(errorOf(await act("finance", { action: "decline", spendId, reason: "Again" }))).toMatchObject({ status: 409, error: { code: "not_declinable" } });
    expect(await audits([spendId])).toEqual([expect.objectContaining({ action: "RESORT_BILL_DECLINED", entityType: "resort-spend", actor: { id: actors.finance.userId }, details: expect.objectContaining({ reason: "Wrong card", previousValue: "submitted", newValue: "voided" }) })]);

    const approved = await addBill(card, years(-2), 150_000);
    expect(errorOf(await act("finance", { action: "decline", spendId: approved, reason: "Wrong card" }))).toMatchObject({ status: 409, error: { code: "not_declinable" } });
    expect((await overviewOf(card)).claim.total).toBe(10_000);
  }, 60_000);

  it("lets only one of approve and decline win at the same moment", async () => {
    const card = await openCard();
    const spendId = await addBill(card, today, 150_000, "submitted");
    const both = await Promise.all([act("finance", { action: "approve", spendId }), act("admin", { action: "decline", spendId, reason: "Wrong card" })]);
    expect(both.map((item) => item.status).sort()).toEqual([200, 409]);
    expect((await records(card)).bills[0].status).toBe(both[0].status === 200 ? "verified" : "voided");
  }, 60_000);

  // ---------------------------------------------------------------- routes and history

  it("refuses a foreign origin, a missing or wrong session, and any field that is not expected", async () => {
    const card = await openCard();
    const number = newNumber();
    const receipt = { venueId, date: today, grossCentavos: 120_000, receiptNumber: number };
    const post = (name: "claim" | "send" | "scan", body: unknown, more: Partial<Parameters<typeof call>[1]>) => call(routes[name].POST, { path: "/x", method: "POST", key: null, body, ...more });
    for (const [name, body] of [["claim", {}], ["send", receipt]] as const) {
      expect((await post(name, body, { memberCookie: card.token, origin: "https://evil.example" })).status).toBe(403);
      expect((await post(name, body, { memberCookie: card.token, origin: null })).status).toBe(403);
      const nobody = await post(name, body, {});
      expect(nobody.status).toBe(401);
      expect(nobody.headers.get("cache-control")).toBe("no-store");
      // A staff cookie is no member session, in either place.
      expect((await post(name, body, { cookie: cookies.admin })).status).toBe(401);
      expect((await post(name, body, { memberCookie: cookies.admin })).status).toBe(401);
    }
    const code = await codeOf(card);
    for (const more of [{}, { memberCookie: card.token }, { cookie: card.token }]) expect((await post("scan", { code }, more)).status).toBe(401);
    expect((await call(routes.list.GET, { path: "/x", memberCookie: card.token })).status).toBe(401);
    expect((await call(routes.act.POST, { path: "/x", method: "POST", body: { action: "decline", spendId: uuid(), reason: "x" }, cookie: cookies.finance, origin: "https://evil.example" })).status).toBe(403);

    for (const body of [undefined, [], { auto: "yes" }, { years: [1] }, { membershipId: card.id }]) expect((await post("claim", body, { memberCookie: card.token })).status, JSON.stringify(body)).toBe(422);
    for (const body of [undefined, {}, { ...receipt, status: "saved" }, { ...receipt, membershipId: card.id }, { ...receipt, customerId: card.customerId }, { ...receipt, venueId: "x" }, { ...receipt, date: "today" }, { ...receipt, grossCentavos: 1.5 }, { ...receipt, grossCentavos: 0 }, { ...receipt, grossCentavos: "120000" }, { ...receipt, receiptNumber: "" }, { ...receipt, receiptNumber: "1".repeat(61) }]) {
      expect((await post("send", body, { memberCookie: card.token })).status, JSON.stringify(body)).toBe(422);
    }
    for (const body of [undefined, {}, { code: "" }, { code: 1 }, { code, membershipId: card.id }, { code: "A".repeat(201) }]) expect((await post("scan", body, { cookie: cookies.finance })).status, JSON.stringify(body)).toBe(422);
    expect((await act("finance", { action: "decline", spendId: uuid(), reason: "x", status: "verified" })).status).toBe(422);
    expect((await records(card)).receipts).toEqual([]);
  }, 90_000);

  it("writes each step to the audit history, without a code, token or hash", async () => {
    const card = await openCard({ ago: 3 });
    await addBill(card, years(-2), 150_000);
    const code = await codeOf(card);
    await scan(code);
    await claim(card, { auto: true });
    const first = await sentReceipt(card);
    const second = await sentReceipt(card);
    expect((await enter("finance", card, { receiptId: first.id, scannedCode: code })).status).toBe(200);
    expect((await act("finance", { action: "decline-receipt", receiptId: second.id, reason: "duplicate" })).status).toBe(200);
    const billId = (await records(card)).receipts.find((item) => item.id === first.id)!.billId!;

    const events = await audits([card.id, first.id, second.id, billId]);
    const member = { actorClass: "customer", actor: null };
    const staff = { actorClass: "operator", actor: { id: actors.finance.userId } };
    const event = (action: string, id?: string) => events.find((item) => item.action === action && (!id || item.details.displayReference === id));
    expect(event("MEMBER_POINTS_CLAIMED")).toMatchObject({ ...member, entityType: "membership", module: "membership", details: { displayReference: card.vip, newValue: "10000 points, gift year 1" } });
    expect(event("MEMBER_AUTO_CLAIM_CHANGED")).toMatchObject({ ...member, details: { newValue: "on" } });
    for (const { number } of [first, second]) expect(event("MEMBER_RECEIPT_SENT", number)).toMatchObject({ ...member, entityType: "member-receipt", module: "stay-points", details: { relatedRecordIds: [card.id] } });
    expect(event("MEMBER_RECEIPT_SAVED")).toMatchObject({ ...staff, details: { displayReference: first.number, previousValue: "sent", newValue: "saved", relatedRecordIds: [card.id, billId] } });
    expect(event("RESORT_BILL_ENTERED")).toMatchObject({ ...staff, details: { displayReference: first.number, reason: "Card QR code scanned" } });
    expect(event("MEMBER_RECEIPT_DECLINED")).toMatchObject({ ...staff, details: { displayReference: second.number, newValue: "declined", reason: "duplicate" } });

    const { idempotencyRecords } = await db.dbRead<{ idempotencyRecords: unknown[] }>("query { idempotencyRecords(limit: 1000, orderBy: [{ createdAt: DESC }]) { operation response } }");
    const stored = JSON.stringify([events, idempotencyRecords]).toLowerCase();
    const { pinHash, pinSalt } = await row(card);
    for (const secret of [code, code.split(".")[1], code.split(".")[2], card.token, secrets.sessionTokenHash(card.token), pinHash!, pinSalt!]) expect(stored).not.toContain(secret.toLowerCase());
  }, 60_000);

  it("checks the permission in the service too, not only in the route", async () => {
    const card = await openCard();
    const { id } = await sentReceipt(card);
    await expect(stayPoints.act(actors.clerk, { action: "decline-receipt", receiptId: id, reason: "not_found" } as StayPointsAction)).rejects.toMatchObject({ status: 403 });
    await expect(receipts.listMemberReceipts(actors.hr)).rejects.toMatchObject({ status: 403 });
    expect((await records(card)).receipts[0].status).toBe("sent");
  }, 60_000);
});
