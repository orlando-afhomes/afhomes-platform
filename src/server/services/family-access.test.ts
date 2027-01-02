// @vitest-environment node
// Member app of the second cardholder (docs/implementation/member-portal): their own code, PIN and session, view only.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { call, configureEmulatorEnv, emulatorsUp, sessionCookieFor } from "@/server/testing/emulator";
import { addYearsToDate, manilaToday } from "@/shared/lib/dates";

const family = vi.hoisted(() => ({ on: true }));
vi.mock("@/server/services/vip-work/store", async (original) => {
  const actual = await original<typeof import("@/server/services/vip-work/store")>();
  return { ...actual, switchedOn: (name: string) => (name === "AFHOMES_FAMILY_APP_LIVE" ? family.on : actual.switchedOn(name)) };
});
vi.mock("@/server/db", async (original) => {
  const actual = await original<typeof import("@/server/db")>();
  return { ...actual, dbRead: vi.fn(actual.dbRead), dbWrite: vi.fn(actual.dbWrite) };
});

configureEmulatorEnv();
const up = await emulatorsUp();
const { account } = await import("@/server/testing/sample-accounts");

describe.skipIf(!up)("second cardholder app (emulators)", () => {
  let db: typeof import("@/server/db");
  let sessions: typeof import("@/server/auth/family-session");
  let mainSessions: typeof import("@/server/auth/portal-session");
  let routes: Record<"activate" | "signIn" | "signOut" | "mainActivate" | "mainSignIn" | "messages" | "code" | "stop" | "mainCode", { [method: string]: Parameters<typeof call>[0] }>;
  const cookies: Record<string, string> = {};
  const actors: Record<string, NonNullable<Awaited<ReturnType<typeof import("@/server/auth/actor").resolveActorFromSessionCookie>>>> = {};
  const PIN = "407182";
  const today = manilaToday();
  const suffix = Date.now();
  const made = { customers: [] as string[], contracts: [] as string[], memberships: [] as string[] };
  let sequence = 0;
  const uuid = () => crypto.randomUUID().replaceAll("-", "");
  const ANA = { firstName: "Ana", lastName: "Reyes", dateOfBirth: "1961-02-03" };
  type Card = { id: string; vip: string; customerId: string; contractId: string };

  beforeAll(async () => {
    db = await import("@/server/db");
    sessions = await import("@/server/auth/family-session");
    mainSessions = await import("@/server/auth/portal-session");
    routes = {
      activate: await import("@/app/api/v1/portal/family/activate/route"), signIn: await import("@/app/api/v1/portal/family/sign-in/route"), signOut: await import("@/app/api/v1/portal/family/sign-out/route"),
      mainActivate: await import("@/app/api/v1/portal/activate/route"), mainSignIn: await import("@/app/api/v1/portal/sign-in/route"), messages: await import("@/app/api/v1/portal/messages/route"),
      code: await import("@/app/api/v1/memberships/[id]/family-access/route"), stop: await import("@/app/api/v1/memberships/[id]/family-access/stop/route"), mainCode: await import("@/app/api/v1/memberships/[id]/app-code/route"),
    } as unknown as typeof routes;
    const auth = await import("@/server/auth/actor");
    const session = await import("@/app/api/v1/session/route");
    for (const role of ["finance", "admin", "clerk", "gsd"]) {
      const row = account(`sample-${role}`);
      cookies[role] = await sessionCookieFor(session.POST, row.email, row.password);
      actors[role] = (await auth.resolveActorFromSessionCookie(cookies[role]))!;
    }
  }, 90_000);

  afterAll(async () => {
    family.on = true;
    await db.dbWrite(`mutation($m: [UUID!]!, $c: [UUID!]!, $k: [UUID!]!, $x: [String!]!) @transaction {
      portalFamilySession_deleteMany(where: { access: { membership: { id: { in: $m } } } })
      portalFamilyAccess_deleteMany(where: { membership: { id: { in: $m } } })
      portalSession_deleteMany(where: { access: { membership: { id: { in: $m } } } })
      portalAccess_deleteMany(where: { membership: { id: { in: $m } } })
      vipServiceRequest_deleteMany(where: { contract: { id: { in: $k } } })
      stayPointsLedgerEntry_deleteMany(where: { membership: { id: { in: $m } } })
      membership_deleteMany(where: { id: { in: $m } })
      contract_deleteMany(where: { id: { in: $k } })
      customer_deleteMany(where: { id: { in: $c } })
      auditEvent_deleteMany(where: { entityId: { in: $x } })
    }`, { m: made.memberships, c: made.customers, k: made.contracts, x: [...made.memberships, ...made.customers] });
  }, 60_000);

  async function newCustomer(extra: object | null): Promise<string> {
    const id = uuid();
    await db.dbWrite("mutation($d: Customer_Data!) { customer_insert(data: $d) }", { d: { id, displayName: `Main Holder ${sequence} ${suffix}`, branchId: "branch-a", status: "approved", dateOfBirth: "1958-04-17", profile: { firstName: "Mainholder", dateOfBirth: "1958-04-17", ...(extra ? { supplementaryHolder: extra } : {}) } } });
    made.customers.push(id);
    return id;
  }
  async function newCard(options: { extra?: object | null; holders?: number; change?: Record<string, unknown> } = {}): Promise<Card> {
    sequence += 1;
    const customerId = await newCustomer(options.extra === undefined ? ANA : options.extra);
    const contractId = uuid();
    const id = uuid();
    const vip = `991230${String((suffix + sequence) % 100_000).padStart(5, "0")}G1C01S`;
    const benefits = { vipDiscountPercent: 20, earningCycles: 5, lifetimePoints: 50_000, pointsPerCycle: 10_000, weekdayPointsPerCycle: 7_000, weekendPointsPerCycle: 3_000, minSpendPerCycleCentavos: 100_000, supplementaryHolders: options.holders ?? 1 };
    await db.dbWrite("mutation($k: Contract_Data!, $m: Membership_Data!) @transaction { contract_insert(data: $k) membership_insert(data: $m) }", {
      k: { id: contractId, customerId, productCode: "G1", priceCentavos: "10000000", classification: "S", status: "finalized", createdAt: new Date().toISOString(), details: { history: [], genealogy: [], benefits } },
      m: { id, customerId, contractId, productCode: "G1", status: "active", activationDate: today, fullSettlementDate: today, cardClaimDate: today, cardClaimKind: "actual", validityEndDate: addYearsToDate(today, 7), cardId: vip, financialHold: false, history: [], ...options.change },
    });
    made.contracts.push(contractId);
    made.memberships.push(id);
    return { id, vip, customerId, contractId };
  }
  const change = (card: Card, data: Record<string, unknown>) => db.dbWrite("mutation($id: UUID!, $d: Membership_Data!) { membership_update(id: $id, data: $d) }", { id: card.id, d: data });
  const setSecond = (card: Card, extra: object | null) => db.dbWrite("mutation($id: UUID!, $p: Any!) { customer_update(id: $id, data: { profile: $p }) }", { id: card.customerId, p: { firstName: "Mainholder", dateOfBirth: "1958-04-17", supplementaryHolder: extra } });
  const post = (route: keyof typeof routes, path: string, body: object, cookie?: string, params?: Record<string, string>, familyCookie?: string) => call(routes[route].POST, { path, method: "POST", body, key: null, ...(cookie ? { cookie } : {}), ...(params ? { params } : {}), ...(familyCookie ? { familyCookie } : {}) });
  const giveCode = (card: Card, role = "finance") => post("code", `/api/v1/memberships/${card.id}/family-access`, { idChecked: true }, cookies[role], { id: card.id });
  const giveMainCode = (card: Card) => post("mainCode", `/api/v1/memberships/${card.id}/app-code`, { idChecked: true }, cookies.finance, { id: card.id });
  const activate = (vipNumber: string, code: string, pin = PIN) => post("activate", "/api/v1/portal/family/activate", { vipNumber, code, pin, turnstileToken: "test" });
  const signIn = (vipNumber: string, pin = PIN) => post("signIn", "/api/v1/portal/family/sign-in", { vipNumber, pin, turnstileToken: "test" });
  const cookieOf = (response: Awaited<ReturnType<typeof call>>, name: string) => new RegExp(`${name}=([^;]+)`).exec(response.headers.get("set-cookie") ?? "")?.[1];
  const answerOf = (response: Awaited<ReturnType<typeof call>>) => ({ status: response.status, error: { ...response.body.error, correlationId: null }, cache: response.headers.get("cache-control") });
  const readSession = (token: string | undefined) => sessions.readFamilySession(token);
  async function openCard(options: Parameters<typeof newCard>[0] = {}) {
    const card = await newCard(options);
    const given = await giveCode(card);
    expect(given.status).toBe(200);
    const code = given.body.code as string;
    const token = cookieOf(await activate(card.vip, code), "afhomes_family")!;
    expect(await readSession(token)).toBeTruthy();
    return { ...card, code, token };
  }

  it("opens with the person's own code and PIN, signs out, and signs in again", async () => {
    const card = await openCard();
    expect((await readSession(card.token))?.holder.displayName).toContain("Ana");
    const out = await call(routes.signOut.POST, { path: "/api/v1/portal/family/sign-out", method: "POST", familyCookie: card.token, key: null });
    expect(out.status).toBe(200);
    expect(await readSession(card.token)).toBeNull();
    expect((await activate(card.vip, card.code)).status).toBe(401);
    expect(await readSession(cookieOf(await signIn(card.vip), "afhomes_family"))).toBeTruthy();
  }, 60_000);

  it("shows the shared points and card only, and never the main cardholder", async () => {
    const card = await openCard();
    const { loadFamilyOverview } = await import("@/server/services/family-view");
    const session = (await readSession(card.token))!;
    vi.mocked(db.dbWrite).mockClear();
    const seen = await loadFamilyOverview(session);
    expect(db.dbWrite).not.toHaveBeenCalled();
    expect(seen.member).toMatchObject({ vipNumber: card.vip, firstName: "Ana", discountPercent: 20 });
    expect(JSON.stringify({ seen, session })).not.toMatch(/Main Holder|Mainholder|1958-04-17|[Cc]entavos":/);
  }, 60_000);

  it("keeps the two people apart: codes, PINs, sessions and locks", async () => {
    const card = await openCard();
    const mainCode = (await giveMainCode(card)).body.code as string;
    // The main cardholder's code does not open the second door, and the reverse.
    expect((await activate(card.vip, mainCode)).status).toBe(401);
    const mainPin = "918273";
    const opened = await post("mainActivate", "/api/v1/portal/activate", { vipNumber: card.vip, code: mainCode, pin: mainPin, turnstileToken: "test" });
    const mainToken = cookieOf(opened, "afhomes_member")!;
    expect((await signIn(card.vip, mainPin)).status).toBe(401);
    expect((await post("mainSignIn", "/api/v1/portal/sign-in", { vipNumber: card.vip, pin: PIN, turnstileToken: "test" })).status).toBe(401);
    // Neither token works as the other's session or on the member endpoints.
    expect(await readSession(mainToken)).toBeNull();
    expect(await mainSessions.readPortalSession(card.token)).toBeNull();
    for (const cookie of [{ familyCookie: card.token }, { memberCookie: card.token }]) expect((await call(routes.messages.POST, { path: "/api/v1/portal/messages", method: "POST", body: { ids: [] }, ...cookie, key: null })).status).toBe(401);
    // Five wrong PINs lock only the second person.
    for (let tries = 0; tries < 5; tries++) expect((await signIn(card.vip, "300001")).status).toBe(401);
    expect((await signIn(card.vip)).status).toBe(401);
    expect((await post("mainSignIn", "/api/v1/portal/sign-in", { vipNumber: card.vip, pin: mainPin, turnstileToken: "test" })).status).toBe(200);
    expect(await mainSessions.readPortalSession(mainToken)).toBeTruthy();
  }, 90_000);

  it("answers the same for an unknown number, a card without access, a wrong PIN and a locked one", async () => {
    const open = await openCard();
    const never = await newCard();
    const none = await newCard({ extra: null });
    const unknown = answerOf(await signIn("99123099999G1C01S"));
    expect(unknown.status).toBe(401);
    for (const reply of [await signIn(never.vip), await signIn(none.vip), await signIn(open.vip, "300001")]) expect(answerOf(reply)).toEqual(unknown);
    for (let tries = 0; tries < 5; tries++) await signIn(open.vip, "300002");
    expect(answerOf(await signIn(open.vip))).toEqual(unknown);
    const wrong = answerOf(await activate("99123099999G1C01S", "12345678"));
    expect(answerOf(await activate(never.vip, "12345678"))).toEqual(wrong);
    expect(answerOf(await activate(open.vip, "12345678"))).toEqual(wrong);
  }, 90_000);

  it("lets only Finance and Administrators give or stop a code, and only for a recorded second cardholder", async () => {
    const card = await newCard();
    for (const role of ["clerk", "gsd"]) expect((await giveCode(card, role)).status).toBe(403);
    expect((await giveCode(await newCard({ extra: null }))).status).toBe(409);
    expect((await giveCode(await newCard({ holders: 0 }))).status).toBe(409);
    expect((await giveCode(card, "admin")).status).toBe(200);
  }, 60_000);

  it("refuses the second person's birth date as a PIN and gives the try back", async () => {
    const card = await newCard();
    const code = (await giveCode(card)).body.code as string;
    expect(answerOf(await activate(card.vip, code, "020361"))).toMatchObject({ status: 422, error: { code: "weak_pin" } });
    expect((await activate(card.vip, code)).status).toBe(200);
  }, 60_000);

  it("ends with a new code or a stop, and leaves the main cardholder signed in", async () => {
    const card = await openCard();
    const mainToken = cookieOf(await post("mainActivate", "/api/v1/portal/activate", { vipNumber: card.vip, code: (await giveMainCode(card)).body.code, pin: PIN, turnstileToken: "test" }), "afhomes_member")!;
    const next = (await giveCode(card)).body.code as string;
    expect(await readSession(card.token)).toBeNull();
    expect((await signIn(card.vip)).status).toBe(401);
    const token = cookieOf(await activate(card.vip, next), "afhomes_family")!;
    const stop = await call(routes.stop.POST, { path: `/api/v1/memberships/${card.id}/family-access/stop`, method: "POST", params: { id: card.id }, body: { reason: "Family stop test" }, cookie: cookies.finance });
    expect(stop.status).toBe(200);
    expect(await readSession(token)).toBeNull();
    expect((await signIn(card.vip)).status).toBe(401);
    expect(await mainSessions.readPortalSession(mainToken)).toBeTruthy();
  }, 90_000);

  it.each([
    ["the person is changed", (card: Card) => setSecond(card, { ...ANA, firstName: "Bea" })],
    ["the birth date is changed", (card: Card) => setSecond(card, { ...ANA, dateOfBirth: "1970-02-03" })],
    ["the person is removed", (card: Card) => setSecond(card, null)],
    ["the card is cancelled", (card: Card) => change(card, { status: "cancelled" })],
    ["the card goes to another holder who has the same second person", async (card: Card) => change(card, { customerId: await newCustomer(ANA) })],
    ["the card is replaced by a new issue", (card: Card) => change(card, { cardState: { issueNumber: 2 } })],
  ])("closes at the next request, even if nobody ended the sessions, when %s", async (_, act) => {
    const card = await openCard();
    await act(card);
    expect(await readSession(card.token)).toBeNull();
    expect((await signIn(card.vip)).status).toBe(401);
  }, 60_000);

  it("gives the card a new second QR code when the person changes, and keeps the main one", async () => {
    const card = await openCard({ change: { cardState: { issueNumber: 1, qr: { primary: `AFVIP-a${uuid()}`, supplementary: `AFVIP-b${uuid()}` } } } });
    const qr = async () => (await db.dbRead<{ membership: { cardState: { qr: { primary: string; supplementary: string } } } }>("query($id: UUID!) { membership(id: $id) { cardState } }", { id: card.id })).membership.cardState.qr;
    const before = await qr();
    const { endFormerFamily } = await import("@/server/services/family-access");
    await endFormerFamily(actors.admin, card.customerId);
    expect(await qr()).toEqual(before);
    await setSecond(card, { ...ANA, firstName: "Bea" });
    await endFormerFamily(actors.admin, card.customerId);
    const after = await qr();
    expect(after.primary).toBe(before.primary);
    expect(after.supplementary).not.toBe(before.supplementary);
    await setSecond(card, ANA);
    expect((await signIn(card.vip)).status).toBe(401);
  }, 60_000);

  it("ends the access inside a transfer and a replacement", async () => {
    const card = await openCard();
    const { endPortalFields } = await import("@/server/services/portal-access");
    await db.dbWrite(`mutation($id: UUID!, $portalNow: Timestamp!) @transaction { ${endPortalFields(false)} }`, { id: card.id, portalNow: new Date().toISOString() });
    const { portalFamilyAccesses: [row] } = await db.dbRead<{ portalFamilyAccesses: Array<{ pinHash: string | null; codeHash: string | null; version: number }> }>("query($m: UUID!) { portalFamilyAccesses(where: { membership: { id: { eq: $m } } }) { pinHash codeHash version } }", { m: card.id });
    expect(row).toMatchObject({ pinHash: null, codeHash: null });
    expect(await readSession(card.token)).toBeNull();
  }, 60_000);

  it("does nothing and touches none of its tables while the switch is off", async () => {
    const card = await openCard();
    family.on = false;
    try {
      const { endPortalFields } = await import("@/server/services/portal-access");
      expect(endPortalFields(true)).not.toContain("Family");
      vi.mocked(db.dbRead).mockClear();
      expect(await readSession(card.token)).toBeNull();
      expect((await signIn(card.vip)).status).toBe(401);
      expect((await giveCode(card)).status).toBe(409);
      const { list } = await import("@/server/services/membership");
      expect((await list(actors.finance)).find((item) => item.id === card.id)).not.toHaveProperty("familyAccess");
      expect(vi.mocked(db.dbRead).mock.calls.map(([query]) => query).join()).not.toContain("portalFamily");
    } finally {
      family.on = true;
    }
    expect(await readSession(card.token)).toBeTruthy();
  }, 60_000);

  it("signs the other person out on the same phone", async () => {
    const card = await openCard();
    const mainCode = (await giveMainCode(card)).body.code;
    const reply = await post("mainActivate", "/api/v1/portal/activate", { vipNumber: card.vip, code: mainCode, pin: PIN, turnstileToken: "test" }, undefined, undefined, card.token);
    expect(reply.status).toBe(200);
    expect(await readSession(card.token)).toBeNull();
  }, 60_000);

  it("keeps no code or PIN in the audit history", async () => {
    const card = await openCard();
    const { auditEvents } = await db.dbRead<{ auditEvents: object[] }>("query($id: String!) { auditEvents(where: { entityId: { eq: $id } }) { action details } }", { id: card.id });
    expect(auditEvents.length).toBeGreaterThanOrEqual(2);
    expect(JSON.stringify(auditEvents)).not.toMatch(new RegExp(`${card.code}|${PIN}|${card.token}`));
  }, 60_000);
});
