// @vitest-environment node
// Member portal, stage 1 (docs/implementation/member-portal): code, PIN, sessions, card changes, points and picture.
import { afterAll, beforeAll, describe, expect, it, onTestFinished, vi } from "vitest";
import sharp from "sharp";
import { after, NextRequest } from "next/server";
import type { StayPointsAction } from "@/data/contracts/stay-points";
import type { PortalOverview } from "@/modules/customer-portal/types";
import { call, configureEmulatorEnv, emulatorsUp, ORIGIN, sessionCookieFor, storageEmulatorUp } from "@/server/testing/emulator";
import { addDaysToDate, addYearsToDate, manilaToday } from "@/shared/lib/dates";

vi.mock("@/server/security/portal-secret", async (original) => {
  const actual = await original<typeof import("@/server/security/portal-secret")>();
  return { ...actual, newSessionToken: vi.fn(actual.newSessionToken), pinHash: vi.fn(actual.pinHash) };
});

vi.mock("@/server/db", async (original) => {
  const actual = await original<typeof import("@/server/db")>();
  return { ...actual, dbWrite: vi.fn(actual.dbWrite) };
});

vi.mock("next/server", async (original) => {
  const actual = await original<typeof import("next/server")>();
  return { ...actual, after: vi.fn(actual.after) };
});

configureEmulatorEnv();
const up = (await emulatorsUp()) && (await storageEmulatorUp());
const { account } = await import("@/server/testing/sample-accounts");

describe.skipIf(!up)("member portal end to end (emulators)", () => {
  let db: typeof import("@/server/db");
  let access: typeof import("@/server/services/portal-access");
  let secrets: typeof import("@/server/security/portal-secret");
  let sessions: typeof import("@/server/auth/portal-session");
  let view: typeof import("@/server/services/portal-view");
  let membership: typeof import("@/server/services/membership");
  let stayPoints: typeof import("@/server/services/stay-points");
  let routes: Record<"activate" | "signIn" | "signOut" | "photo" | "photoFile" | "appCode" | "memberships", { [method: string]: Parameters<typeof call>[0] }>;
  const cookies: Record<string, string> = {};
  const actors: Record<string, Awaited<ReturnType<typeof import("@/server/auth/actor").requireActor>>> = {};

  const PIN = "407182";
  const today = manilaToday();
  const years = (count: number) => addYearsToDate(today, count)!;
  const suffix = Date.now();
  const made = { customers: [] as string[], contracts: [] as string[], memberships: [] as string[], spends: [] as string[] };
  let sequence = 0;
  let venueId = "";
  const uuid = () => crypto.randomUUID().replaceAll("-", "");

  type Card = { id: string; vip: string; customerId: string; contractId: string };

  beforeAll(async () => {
    db = await import("@/server/db");
    access = await import("@/server/services/portal-access");
    secrets = await import("@/server/security/portal-secret");
    sessions = await import("@/server/auth/portal-session");
    view = await import("@/server/services/portal-view");
    membership = await import("@/server/services/membership");
    stayPoints = await import("@/server/services/stay-points");
    routes = {
      activate: await import("@/app/api/v1/portal/activate/route"), signIn: await import("@/app/api/v1/portal/sign-in/route"), signOut: await import("@/app/api/v1/portal/sign-out/route"),
      photo: await import("@/app/api/v1/portal/photo/route"), photoFile: await import("@/app/api/v1/portal/photo/[fileId]/route"),
      appCode: await import("@/app/api/v1/memberships/[id]/app-code/route") as never, memberships: await import("@/app/api/v1/memberships/route"),
    } as unknown as typeof routes;
    const auth = await import("@/server/auth/actor");
    const session = await import("@/app/api/v1/session/route");
    for (const role of ["finance", "admin", "super-claud", "clerk", "gsd", "hr", "svd", "ost"]) {
      const row = account(`sample-${role}`);
      cookies[role] = await sessionCookieFor(session.POST, row.email, row.password);
      actors[role] = (await auth.resolveActorFromSessionCookie(cookies[role]))!;
    }
    venueId = (await db.dbRead<{ outlets: Array<{ id: string }> }>("query { outlets(limit: 1) { id } }")).outlets[0].id;
  }, 90_000);

  afterAll(async () => {
    await db.dbWrite(`mutation($m: [UUID!]!, $c: [UUID!]!, $k: [UUID!]!, $x: [String!]!, $y: [String!]!) @transaction {
      portalSession_deleteMany(where: { access: { membership: { id: { in: $m } } } })
      portalAccess_deleteMany(where: { membership: { id: { in: $m } } })
      stayPointsLedgerEntry_deleteMany(where: { membership: { id: { in: $m } } })
      resortSpend_deleteMany(where: { membership: { id: { in: $m } } })
      membership_deleteMany(where: { id: { in: $m } })
      contract_deleteMany(where: { id: { in: $k } })
      customer_deleteMany(where: { id: { in: $c } })
      a: auditEvent_deleteMany(where: { entityId: { in: $x } })
      b: auditEvent_deleteMany(where: { entityId: { in: $y } })
    }`, { m: made.memberships, c: made.customers, k: made.contracts, x: made.memberships, y: made.spends });
  }, 60_000);

  async function newCustomer(name = `Portal Member ${sequence}`): Promise<string> {
    const id = uuid();
    await db.dbWrite("mutation($d: Customer_Data!) { customer_insert(data: $d) }", { d: { id, displayName: `${name} ${suffix}`, branchId: "branch-a", status: "approved", dateOfBirth: "1958-04-17", profile: { firstName: "Portal", dateOfBirth: "1958-04-17", tinNumber: "TIN-PRIVATE" } } });
    made.customers.push(id);
    return id;
  }

  /** An active, claimed card of its own. `ago` is how many years ago it was settled and claimed. */
  async function newCard(options: { ago?: number; change?: Record<string, unknown>; noTerms?: boolean } = {}): Promise<Card> {
    sequence += 1;
    const customerId = await newCustomer();
    const contractId = uuid();
    const id = uuid();
    const vip = `991231${String((suffix + sequence) % 100_000).padStart(5, "0")}B1C01S`;
    const start = years(-(options.ago ?? 0));
    const benefits = { vipDiscountPercent: 15, earningCycles: 5, lifetimePoints: 50_000, pointsPerCycle: 10_000, weekdayPointsPerCycle: 7_000, weekendPointsPerCycle: 3_000, minSpendPerCycleCentavos: 100_000, supplementaryHolders: 0 };
    await db.dbWrite("mutation($k: Contract_Data!, $m: Membership_Data!) @transaction { contract_insert(data: $k) membership_insert(data: $m) }", {
      k: { id: contractId, customerId, productCode: "B1", priceCentavos: "10000000", classification: "S", status: "finalized", createdAt: new Date().toISOString(), details: { history: [], genealogy: [], ...(options.noTerms ? {} : { benefits }) } },
      m: { id, customerId, contractId, productCode: "B1", status: "active", activationDate: start, fullSettlementDate: start, cardClaimDate: start, cardClaimKind: "actual", validityEndDate: addYearsToDate(start, 7), cardId: vip, financialHold: false, history: [], ...options.change },
    });
    made.contracts.push(contractId);
    made.memberships.push(id);
    return { id, vip, customerId, contractId };
  }
  const change = (card: Card, data: Record<string, unknown>) => db.dbWrite("mutation($id: UUID!, $d: Membership_Data!) { membership_update(id: $id, data: $d) }", { id: card.id, d: data });
  const row = async (card: Card) => (await db.dbRead<{ portalAccesses: Array<Record<string, unknown> & { id: string; version: number; failedAttempts: number; codeAttempts: number; pinHash: string | null; pinSalt: string | null; photoPath: string | null }> }>(
    "query($m: UUID!) { portalAccesses(where: { membership: { id: { eq: $m } } }) { id version codeHash codeExpiresAt codeUsedAt codeAttempts pinHash pinSalt failedAttempts openedAt photoFileId photoPath keyVersion customer { id } } }", { m: card.id })).portalAccesses[0];

  /** A lost card is stopped by one person and replaced on a second person's approval. */
  const replaceCard = async (membershipId: string) => {
    const cards = await import("@/server/services/card-service");
    const stopped = await cards.cardAction(actors.finance, membershipId, { action: "report", condition: "lost", reason: "Portal lost card", idCheck: "Portal ID", feeReceipt: "" });
    await cards.cardAction(actors.admin, membershipId, { action: "decide", requestId: stopped.pending!.id, approved: true, note: "" });
  };
  const giveCode = async (card: Card, role = "finance") => call(routes.appCode.POST, { path: `/api/v1/memberships/${card.id}/app-code`, method: "POST", params: { id: card.id }, body: { idChecked: true }, cookie: cookies[role], key: null });
  const activate = (vipNumber: string, code: string, pin = PIN) => call(routes.activate.POST, { path: "/api/v1/portal/activate", method: "POST", body: { vipNumber, code, pin, turnstileToken: "test" }, key: null });
  const signIn = (vipNumber: string, pin = PIN) => call(routes.signIn.POST, { path: "/api/v1/portal/sign-in", method: "POST", body: { vipNumber, pin, turnstileToken: "test" }, key: null });
  const tokenOf = (response: Awaited<ReturnType<typeof call>>) => /afhomes_member=([^;]+)/.exec(response.headers.get("set-cookie") ?? "")?.[1];
  const answerOf = (response: Awaited<ReturnType<typeof call>>) => ({ status: response.status, code: response.body.error.code, message: response.body.error.message, fields: response.body.error.fields, cache: response.headers.get("cache-control") });
  const sessionOf = (token: string | undefined) => sessions.readPortalSession(token);
  const overviewOf = async (token: string): Promise<PortalOverview> => view.loadPortalOverview((await sessionOf(token))!);
  /** Every point the member has, claimed or not. */
  const allPoints = (seen: PortalOverview) => seen.points.total + seen.claim.total;
  /** A card whose app is already open. */
  async function openCard(options: Parameters<typeof newCard>[0] = {}) {
    const card = await newCard(options);
    const code = (await giveCode(card)).body.code as string;
    const token = tokenOf(await activate(card.vip, code))!;
    expect(token).toBeTruthy();
    return { ...card, code, token };
  }
  async function addBill(card: Card, date: string, amountCentavos: number, status = "verified") {
    const id = uuid();
    await db.dbWrite("mutation($d: ResortSpend_Data!) { resortSpend_insert(data: $d) }", { d: { id, membershipId: card.id, venueId, date, grossCentavos: String(amountCentavos), excludedCentavos: "0", amountCentavos: String(amountCentavos), status, verificationRef: `PORTAL-${id}`, holder: "primary", description: "Private note", ...(status === "verified" ? { approvedDate: date } : {}), refunds: [] } });
    made.spends.push(id);
    return id;
  }
  const ledgerRows = async (card: Card) => (await db.dbRead<{ stayPointsLedgerEntries: Array<{ type: string; tranche: number }> }>("query($m: UUID!) { stayPointsLedgerEntries(where: { membership: { id: { eq: $m } } }) { type tranche } }", { m: card.id })).stayPointsLedgerEntries;

  it("opens the app with the code from staff, then signs in with the PIN and signs out", async () => {
    const card = await newCard();
    const given = await giveCode(card);
    expect(given.status).toBe(200);
    expect(given.body.code).toMatch(/^\d{8}$/);
    expect(given.headers.get("cache-control")).toBe("no-store");
    expect(Date.parse(given.body.expiresAt) - Date.now()).toBeGreaterThan(71.9 * 3_600_000);

    const opened = await activate(`${card.vip.slice(0, 6)} ${card.vip.slice(6).toLowerCase()}`, `${given.body.code.slice(0, 4)} ${given.body.code.slice(4)}`);
    expect(opened).toMatchObject({ status: 200, body: { ok: true } });
    expect(opened.headers.get("cache-control")).toBe("no-store");
    expect(opened.headers.get("set-cookie")).toMatch(/afhomes_member=[A-Za-z0-9_-]{43}; Path=\/; Expires=[^;]+; Max-Age=2592000; Secure; HttpOnly; SameSite=lax/i);
    expect((await sessionOf(tokenOf(opened)))?.membership.id).toBe(card.id);

    const signedIn = await signIn(card.vip);
    expect(signedIn).toMatchObject({ status: 200, body: { ok: true } });
    const token = tokenOf(signedIn)!;
    expect(token).not.toBe(tokenOf(opened));
    const out = await call(routes.signOut.POST, { path: "/api/v1/portal/sign-out", method: "POST", memberCookie: token, key: null });
    expect(out).toMatchObject({ status: 200, body: { ok: true } });
    expect(out.headers.get("set-cookie")).toMatch(/afhomes_member=;.*Max-Age=0/);
    expect(await sessionOf(token)).toBeNull();
    // Only this device was signed out.
    expect(await sessionOf(tokenOf(opened))).not.toBeNull();
  }, 60_000);

  it("lets only Finance, Administrator and Super Administrator give a code, and only after the ID check", async () => {
    const card = await newCard();
    for (const role of ["finance", "admin", "super-claud"]) expect((await giveCode(card, role)).status).toBe(200);
    for (const role of ["clerk", "gsd", "hr", "svd", "ost"]) expect((await giveCode(card, role)).status).toBe(403);
    // A role that was handed the operation and the Membership boxes is still refused.
    const handed = { ...actors.clerk, identity: { ...actors.clerk.identity, customRoles: [{ id: "x", name: "Handed", status: "active", grants: ["op:membership.app-code", "op:membership.activate", "crud:membership:view", "crud:membership:edit"] }] } } as typeof actors.clerk;
    expect(access.canGiveAppCode(handed)).toBe(false);
    await expect(access.issueAppCode(handed, card.id)).rejects.toMatchObject({ status: 403 });
    const path = `/api/v1/memberships/${card.id}/app-code`;
    for (const body of [undefined, {}, { idChecked: false }, { idChecked: true, code: "12345678" }]) {
      expect((await call(routes.appCode.POST, { path, method: "POST", params: { id: card.id }, body, cookie: cookies.finance })).status).toBe(422);
    }
    expect((await call(routes.appCode.POST, { path, method: "POST", params: { id: card.id }, body: { idChecked: true } })).status).toBe(401);
    const missing = uuid();
    expect((await call(routes.appCode.POST, { path, method: "POST", params: { id: missing }, body: { idChecked: true }, cookie: cookies.finance })).status).toBe(404);
  }, 60_000);

  it("gives no code for a card that cannot have one", async () => {
    for (const data of [{ status: "pending" }, { status: "cancelled" }, { cardClaimDate: null }, { validityEndDate: addDaysToDate(today, -1) }, { financialHold: true }]) {
      const card = await newCard({ change: data });
      const refused = await giveCode(card);
      expect(refused).toMatchObject({ status: 409, body: { error: { code: "app_code_not_allowed" } } });
      expect(await row(card)).toBeUndefined();
    }
    expect((await giveCode(await newCard({ change: { validityEndDate: today } }))).status).toBe(200);
  }, 60_000);

  it("shows staff the app state in the membership list, only to people who may give codes", async () => {
    const open = await openCard();
    const waiting = await newCard();
    await giveCode(waiting);
    const never = await newCard({ change: { financialHold: true } });
    const finance = (await call(routes.memberships.GET, { path: "/api/v1/memberships", cookie: cookies.finance })).body.items as Array<Record<string, unknown> & { id: string }>;
    expect(finance.find((item) => item.id === open.id)).toMatchObject({ appAccess: { state: "open", openedAt: expect.any(String) }, appCodeProblem: null });
    expect(finance.find((item) => item.id === waiting.id)).toMatchObject({ appAccess: { state: "code_given", codeExpiresAt: expect.any(String) } });
    expect(finance.find((item) => item.id === never.id)).toMatchObject({ appAccess: { state: "none" }, appCodeProblem: expect.stringContaining("Hold") });
    expect(JSON.stringify(finance)).not.toMatch(/pinHash|codeHash|pinSalt|tokenHash/);
    const outsider = await membership.list({ ...actors.finance, identity: { ...actors.finance.identity, roleAccess: { finance: ["crud:membership:view", "op:sales.viewAll"] } } } as typeof actors.finance);
    expect(outsider.find((item) => item.id === open.id)).toMatchObject({ appAccess: null, appCodeProblem: null });
  }, 60_000);

  it("locks after five parallel wrong PINs and never checks a sixth", async () => {
    const card = await openCard();
    vi.mocked(secrets.pinHash).mockClear();
    const { pinSalt } = await row(card)
    const tries = await Promise.all(Array.from({ length: 9 }, (_, index) => signIn(card.vip, `90817${index}`)));
    expect(new Set(tries.map((item) => item.status))).toEqual(new Set([401]));
    const real = vi.mocked(secrets.pinHash).mock.calls.filter(([, salt]) => salt === pinSalt);
    expect(real.length).toBeLessThanOrEqual(5);
    expect((await row(card)).failedAttempts).toBeLessThanOrEqual(5);
    // Any try lost to a write conflict is finished one by one; the lock then holds against the right PIN.
    while ((await row(card)).failedAttempts < 5) await signIn(card.vip, "908170");
    expect((await signIn(card.vip)).status).toBe(401);
    expect((await row(card)).failedAttempts).toBe(5);
    // A lock does not end a session that is already open.
    expect(await sessionOf(card.token)).not.toBeNull();
    // A new code unlocks, ends the open sessions and turns the old PIN off at once.
    const code = (await giveCode(card)).body.code;
    expect(await sessionOf(card.token)).toBeNull();
    expect((await signIn(card.vip)).status).toBe(401);
    expect((await activate(card.vip, code, "518273")).status).toBe(200);
    expect((await signIn(card.vip, "518273")).status).toBe(200);
  }, 60_000);

  it("counts wrong PINs in a row, so a right PIN starts the count again", async () => {
    const card = await openCard();
    for (let index = 0; index < 4; index += 1) expect((await signIn(card.vip, "908172")).status).toBe(401);
    expect((await signIn(card.vip)).status).toBe(200);
    expect((await row(card)).failedAttempts).toBe(0);
    // Something that cannot be a PIN does not use up a try.
    expect((await signIn(card.vip, "12")).status).toBe(401);
    expect((await row(card)).failedAttempts).toBe(0);
  }, 60_000);

  it("gives one success for two parallel uses of one code, and none for a second use", async () => {
    const card = await newCard();
    const code = (await giveCode(card)).body.code;
    const both = await Promise.all([activate(card.vip, code), activate(card.vip, code, "518273")]);
    expect(both.map((item) => item.status).sort()).toEqual([200, 401]);
    expect((await activate(card.vip, code)).status).toBe(401);
    const { portalSessions } = await db.dbRead<{ portalSessions: unknown[] }>("query($m: UUID!) { portalSessions(where: { access: { membership: { id: { eq: $m } } } }) { id } }", { m: card.id });
    expect(portalSessions).toHaveLength(1);
  }, 60_000);

  it("keeps a code valid for 72 real hours and not one moment longer", async () => {
    const card = await newCard();
    const start = Date.now() - 1000;
    const hours = 72 * 3_600_000;
    const { code } = await access.issueAppCode(actors.finance, card.id, start);
    const found = await access.findPortalCard(card.vip);
    await expect(access.activatePortal(found, code, PIN, start + hours)).rejects.toMatchObject({ code: "code_failed" });
    await expect(access.activatePortal(found, code, PIN, start + hours - 1)).resolves.toEqual(expect.any(String));
  }, 60_000);

  it("cancels the older code when a newer one is given, and any code after five wrong tries", async () => {
    const card = await newCard();
    const first = (await giveCode(card)).body.code as string;
    const second = (await giveCode(card)).body.code as string;
    expect((await activate(card.vip, first)).status).toBe(401);
    for (let index = 0; index < 4; index += 1) expect((await activate(card.vip, second === "00000000" ? "11111111" : "00000000")).status).toBe(401);
    expect((await activate(card.vip, second)).status).toBe(401);
    expect((await membership.list(actors.finance)).find((item) => item.id === card.id)?.appAccess?.state).toBe("locked");
  }, 60_000);

  it("refuses a weak PIN, and tells about the birth date only after the right code", async () => {
    const card = await newCard();
    const code = (await giveCode(card)).body.code as string;
    for (const pin of ["12345", "111111", "123456"]) expect(await activate(card.vip, code, pin)).toMatchObject({ status: 422, body: { error: { code: "weak_pin", fields: { pin: expect.any(String) } } } });
    const wrong = code === "00000000" ? "11111111" : "00000000";
    expect((await activate(card.vip, wrong, "041758")).status).toBe(401);
    for (let index = 0; index < 5; index += 1) expect((await activate(card.vip, code, "041758")).status).toBe(422);
    // The right code was given back each time: only the one wrong try counts.
    expect((await row(card)).codeAttempts).toBe(1);
    expect((await activate(card.vip, code)).status).toBe(200);
  }, 60_000);

  it("answers the same for an unknown number, a wrong PIN, a locked card, a card never opened and a cancelled card", async () => {
    const known = await openCard();
    const locked = await openCard();
    for (let index = 0; index < 5; index += 1) await signIn(locked.vip, "908172");
    const never = await newCard();
    const cancelled = await openCard();
    await change(cancelled, { status: "cancelled" });
    const answers = [await signIn("99123199999B1C01S"), await signIn("not a number"), await signIn(known.vip, "908172"), await signIn(locked.vip), await signIn(never.vip), await signIn(cancelled.vip)].map(answerOf);
    expect(answers[0]).toMatchObject({ status: 401, code: "sign_in_failed", cache: "no-store" });
    for (const answer of answers) expect(answer).toEqual(answers[0]);
    const waiting = await newCard();
    await giveCode(waiting);
    const codes = [await activate("99123199999B1C01S", "12345678"), await activate(waiting.vip, "123"), await activate(never.vip, "12345678"), await activate(known.vip, known.code)].map(answerOf);
    expect(codes[0]).toMatchObject({ status: 401, code: "code_failed" });
    for (const answer of codes) expect(answer).toEqual(codes[0]);
  }, 90_000);

  it("runs a real PIN hash for an unknown number, so the time does not tell", async () => {
    const started = performance.now();
    await signIn("99123199999B1C01S");
    const unknown = performance.now() - started;
    expect(unknown).toBeGreaterThan(15);
  });

  it("refuses a foreign origin, a staff cookie on member routes and a member cookie on staff routes", async () => {
    const card = await openCard();
    const foreign = { method: "POST", origin: "https://evil.example", key: null } as const;
    expect((await call(routes.signIn.POST, { ...foreign, path: "/api/v1/portal/sign-in", body: { vipNumber: card.vip, pin: PIN, turnstileToken: "test" } })).status).toBe(403);
    expect((await call(routes.activate.POST, { ...foreign, path: "/api/v1/portal/activate", body: { vipNumber: card.vip, code: "12345678", pin: PIN, turnstileToken: "test" } })).status).toBe(403);
    expect((await call(routes.signOut.POST, { ...foreign, path: "/api/v1/portal/sign-out", memberCookie: card.token })).status).toBe(403);
    expect((await call(routes.photo.DELETE, { ...foreign, method: "DELETE", path: "/api/v1/portal/photo", memberCookie: card.token })).status).toBe(403);
    expect((await call(routes.appCode.POST, { ...foreign, path: "/x", params: { id: card.id }, body: { idChecked: true }, cookie: cookies.finance })).status).toBe(403);

    const remove = { path: "/api/v1/portal/photo", method: "DELETE", key: null } as const;
    expect((await call(routes.photo.DELETE, { ...remove, cookie: cookies.admin })).status).toBe(401);
    expect((await call(routes.photo.DELETE, { ...remove, memberCookie: cookies.admin })).status).toBe(401);
    expect((await call(routes.memberships.GET, { path: "/api/v1/memberships", memberCookie: card.token })).status).toBe(401);
    expect((await call(routes.memberships.GET, { path: "/api/v1/memberships", cookie: card.token })).status).toBe(401);
    expect((await call(routes.appCode.POST, { path: "/x", method: "POST", params: { id: card.id }, body: { idChecked: true }, cookie: card.token })).status).toBe(401);
  }, 60_000);

  it("limits the tries of one device, also when every try is refused", async () => {
    const send = (cookie?: string) => routes.signIn.POST(new NextRequest(`${ORIGIN}/api/v1/portal/sign-in`, { method: "POST", headers: { "Content-Type": "application/json", origin: ORIGIN, ...(cookie ? { cookie } : {}) }, body: JSON.stringify({ vipNumber: "99123199998B1C01S", pin: PIN, turnstileToken: "test" }) }), { params: Promise.resolve({}) });
    const first = await send();
    const device = /afhomes_verify_device=[^;]+/.exec(first.headers.get("set-cookie") ?? "")![0];
    for (let index = 0; index < 9; index += 1) expect((await send(device)).status).toBe(401);
    expect((await send(device)).status).toBe(429);
  }, 60_000);

  it("never lets more tries through than the limit when they all arrive at the same moment", async () => {
    const { consumeMemberQuota } = await import("@/server/services/verify-quota");
    const passed = async (tries: Array<Promise<void>>) => {
      const results = await Promise.allSettled(tries);
      for (const item of results) if (item.status === "rejected") expect(item.reason).toMatchObject({ status: 429, code: "request_limit_reached", fields: { resetAt: expect.any(String) } });
      return results.filter((item) => item.status === "fulfilled").length;
    };
    const together = (count: number, own: (index: number) => string, address: string | null, nowMs: number) => passed(Array.from({ length: count }, (_, index) => consumeMemberQuota("member-signin", own(index), address, nowMs)));
    const start = Date.now();
    const hour = 3_600_000;
    // One device: the first try ever, the full hour, and the first moment of the next hour.
    expect(await together(30, () => `race-d-${suffix}`, null, start)).toBe(10);
    expect(await together(5, () => `race-d-${suffix}`, null, start + hour - 1)).toBe(0);
    expect(await together(30, () => `race-d-${suffix}`, null, start + hour)).toBe(10);
    // Many devices at one address.
    expect(await together(80, (index) => `race-${index}-${suffix}`, `race-i-${suffix}`, start)).toBe(50);
    // A try the address refused does not use up the device's own tries.
    const { verifySearchQuotas } = await db.dbRead<{ verifySearchQuotas: Array<{ searches: number }> }>("query($k: [String!]!) { verifySearchQuotas(where: { key: { in: $k } }, limit: 200) { searches } }", { k: Array.from({ length: 80 }, (_, index) => `race-${index}-${suffix}`) });
    expect(verifySearchQuotas.reduce((total, item) => total + item.searches, 0)).toBe(50);
  }, 90_000);

  it("writes the lock to the audit history only after the answer, and logs a failed write", async () => {
    const lockRows = async (card: Card) => (await db.dbRead<{ auditEvents: unknown[] }>("query($m: String!) { auditEvents(where: { entityId: { eq: $m }, action: { eq: \"MEMBER_APP_LOCKED\" } }) { id } }", { m: card.id })).auditEvents.length;
    const later: Array<() => Promise<void>> = [];
    const real = vi.mocked(after).getMockImplementation()!;
    onTestFinished(() => { vi.mocked(after).mockImplementation(real); });
    vi.mocked(after).mockImplementation((work) => { later.push(work as () => Promise<void>); });
    const card = await openCard();
    for (let index = 0; index < 4; index += 1) await signIn(card.vip, "908172");
    expect(later).toHaveLength(0);
    expect((await signIn(card.vip, "908172")).status).toBe(401);
    expect(await lockRows(card)).toBe(0);
    expect(later).toHaveLength(1);
    await later[0]();
    expect(await lockRows(card)).toBe(1);

    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    onTestFinished(() => log.mockRestore());
    vi.mocked(db.dbWrite).mockRejectedValueOnce(new Error("database is away"));
    await expect(later[0]()).resolves.toBeUndefined();
    expect(JSON.stringify(log.mock.calls)).toContain("database is away");
  }, 60_000);

  it("shows held, suspended and expired cards with a notice, and cuts off a cancelled one", async () => {
    const card = await openCard({ ago: 3 });
    await addBill(card, years(-2), 150_000);
    await change(card, { financialHold: true });
    // Nobody recorded the gift before the hold, so it waits; it must not look lost.
    expect(await overviewOf(card.token)).toMatchObject({ notice: "hold", gifts: expect.arrayContaining([expect.objectContaining({ year: 1, status: "on_hold" })]) });
    expect((await signIn(card.vip)).status).toBe(200);
    await change(card, { financialHold: false, status: "suspended" });
    expect((await overviewOf(card.token)).notice).toBe("suspended");
    await change(card, { status: "active", validityEndDate: addDaysToDate(today, -1) });
    expect(await overviewOf(card.token)).toMatchObject({ notice: "expired", currentYear: null });
    expect((await signIn(card.vip)).status).toBe(200);
    // A card level change cancels the old membership in another service; the check on every request is what ends its access.
    await change(card, { status: "cancelled" });
    expect(await sessionOf(card.token)).toBeNull();
  }, 60_000);

  it("shows the same points as staff, in one read, and writes nothing", async () => {
    const card = await openCard({ ago: 3 });
    await addBill(card, years(-2), 150_000);
    await addBill(card, today, 20_000, "submitted");
    const session = (await sessionOf(card.token))!;
    const { withRequestTiming, serverTimingValue } = await import("@/server/api/timing");
    const [seen, timing] = await withRequestTiming(async () => [await view.loadPortalOverview(session), serverTimingValue()] as const);
    expect(timing).toContain('desc="calls=1"');
    expect(seen).toMatchObject({ notice: null, points: { state: "ready", weekday: 0, weekend: 0, total: 0 }, claim: { weekday: 7_000, weekend: 3_000, total: 10_000, years: [1], auto: false }, member: { firstName: "Portal", tier: "bronze", vipNumber: card.vip } });
    expect(seen.purchases.map((item) => item.status)).toEqual(["checking", "counted"]);
    expect(seen.purchases[0].place).toEqual(expect.any(String));
    expect(await ledgerRows(card)).toEqual([]);
    const text = JSON.stringify(seen);
    for (const hidden of ["TIN-PRIVATE", "1958-04-17", "Private note", card.id, card.customerId, card.contractId]) expect(text).not.toContain(hidden);
    const staff = (await stayPoints.list(actors.finance)).find((item) => item.membershipId === card.id)!;
    expect(staff.ledger!.balances).toMatchObject({ spendableWeekday: seen.points.weekday + seen.claim.weekday, spendableWeekend: seen.points.weekend + seen.claim.weekend });
    expect((await ledgerRows(card)).length).toBe(2);
    expect(await view.loadPortalOverview(session)).toEqual(seen);
  }, 60_000);

  it("reads every bill of a card with more than one page of them", async () => {
    const card = await openCard({ ago: 1 });
    for (const count of [100, 30]) await db.dbWrite("mutation($d: [ResortSpend_Data!]!) { resortSpend_insertMany(data: $d) }", { d: Array.from({ length: count }, (_, index) => ({ membershipId: card.id, date: today, grossCentavos: "1000", amountCentavos: "1000", status: "verified", approvedDate: today, verificationRef: `PORTAL-MANY-${suffix}-${count}-${index}`, refunds: [] })) });
    const seen = await overviewOf(card.token);
    expect(seen.purchases).toHaveLength(130);
    expect(seen.gifts[0]).toMatchObject({ status: "current", approvedCentavos: 130_000 });
  }, 60_000);

  it("asks the member to call when the contract has no gift terms", async () => {
    const card = await openCard({ noTerms: true });
    expect(await overviewOf(card.token)).toMatchObject({ points: { state: "unavailable" }, gifts: [] });
  }, 60_000);

  it("never takes back a gift that was due before a refund, even if nobody had recorded it", async () => {
    const card = await openCard({ ago: 3 });
    const spendId = await addBill(card, years(-2), 150_000);
    expect(allPoints(await overviewOf(card.token))).toBe(10_000);
    expect(await ledgerRows(card)).toEqual([]);
    await stayPoints.act(actors.finance, { action: "refund", spendId, date: today, amountCentavos: 100_000, reason: "Portal test refund" } as StayPointsAction);
    expect((await ledgerRows(card)).map((item) => item.type)).toEqual(["release", "release"]);
    const after = await overviewOf(card.token);
    expect(allPoints(after)).toBe(10_000);
    expect(after.gifts[0].status).toBe("received");
    expect(after.purchases[0].refundedCentavos).toBe(100_000);
  }, 60_000);

  it("lets a refund stop a gift only from the refund's own date on", async () => {
    const due = years(-1);
    const refundOn = async (date: string, amountCentavos: number) => {
      const card = await openCard({ ago: 3 });
      const spendId = await addBill(card, years(-2), 150_000);
      await stayPoints.act(actors.finance, { action: "refund", spendId, date, amountCentavos, reason: "Portal back-dated refund" } as StayPointsAction);
      return allPoints(await overviewOf(card.token));
    };
    // Below the goal already on the gift day, so the gift was never earned.
    expect(await refundOn(addDaysToDate(due, -1)!, 100_000)).toBe(0);
    expect(await refundOn(due, 100_000)).toBe(0);
    expect(await refundOn(addDaysToDate(due, 1)!, 100_000)).toBe(10_000);
    // Enough is left, so the date of the refund changes nothing.
    expect(await refundOn(addDaysToDate(due, -1)!, 50_000)).toBe(10_000);
  }, 60_000);

  const photoRequest = (token: string, body: Uint8Array, type: string) => routes.photo.POST(new NextRequest(`${ORIGIN}/api/v1/portal/photo`, { method: "POST", headers: { origin: ORIGIN, "content-type": type, cookie: `afhomes_member=${token}` }, body: body as BodyInit }), { params: Promise.resolve({}) });
  const photoFile = (token: string | undefined, fileId: string) => routes.photoFile.GET(new NextRequest(`${ORIGIN}/api/v1/portal/photo/${fileId}`, { headers: token ? { cookie: `afhomes_member=${token}` } : {} }), { params: Promise.resolve({ fileId }) });

  it("keeps a member's picture small, square, without location, and private to that member", async () => {
    const card = await openCard();
    const other = await openCard();
    const original = await sharp({ create: { width: 1200, height: 800, channels: 3, background: "#57AB4B" } }).withExif({ IFD0: { Copyright: "HOME-ADDRESS" } }).jpeg().toBuffer();
    expect(original.includes("HOME-ADDRESS")).toBe(true);
    const saved = await photoRequest(card.token, original, "image/jpeg");
    expect(saved.status).toBe(200);
    const { photoUrl } = await saved.json() as { photoUrl: string };
    expect((await overviewOf(card.token)).member.photoUrl).toBe(photoUrl);
    const fileId = photoUrl.split("/").pop()!;
    const shown = await photoFile(card.token, fileId);
    expect(Object.fromEntries(shown.headers)).toMatchObject({ "content-type": "image/webp", "cache-control": "private, max-age=86400, immutable", "x-content-type-options": "nosniff" });
    const bytes = Buffer.from(await shown.arrayBuffer());
    expect(await sharp(bytes).metadata()).toMatchObject({ format: "webp", width: 512, height: 512 });
    expect(bytes.includes("HOME-ADDRESS")).toBe(false);

    expect((await photoFile(other.token, fileId)).status).toBe(404);
    expect((await photoFile(undefined, fileId)).status).toBe(401);

    // A new picture replaces the old file.
    const firstPath = (await row(card)).photoPath!;
    const png = await sharp({ create: { width: 50, height: 90, channels: 4, background: "#fff" } }).png().toBuffer();
    expect((await photoRequest(card.token, png, "image/png")).status).toBe(200);
    const { readPortalPhoto } = await import("@/server/storage");
    await expect(readPortalPhoto(firstPath)).rejects.toMatchObject({ status: 404 });
    expect((await photoFile(card.token, fileId)).status).toBe(404);

    for (const [body, type, status] of [[Buffer.from("<svg/>"), "image/svg+xml", 422], [Buffer.from("<script>"), "image/png", 422], [original.subarray(0, 60), "image/jpeg", 422], [Buffer.alloc(10 * 1024 * 1024 + 1), "image/jpeg", 413]] as const) {
      expect((await photoRequest(card.token, body, type)).status).toBe(status);
    }
    const removed = await call(routes.photo.DELETE, { path: "/api/v1/portal/photo", method: "DELETE", memberCookie: card.token, key: null });
    expect(removed).toMatchObject({ status: 200, body: { photoUrl: null } });
    expect((await row(card)).photoFileId).toBeNull();
  }, 60_000);

  it("refuses a picture made to use up the server's memory before unpacking it", async () => {
    const card = await openCard();
    const plain = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: "#57AB4B" } });
    const large = await plain(2001, 2000).png().toBuffer();
    const deep = await plain(300, 300).toColourspace("rgb16").png().toBuffer();
    const frames = await sharp(await sharp({ create: { width: 60, height: 120, channels: 3, background: "#fff", noise: { type: "gaussian", mean: 128, sigma: 40 } }, }).raw().toBuffer(), { raw: { width: 60, height: 120, channels: 3, pageHeight: 60 } }).webp({ loop: 0 }).toBuffer();
    expect(await sharp(deep).metadata()).toMatchObject({ depth: "ushort" });
    expect((await sharp(frames).metadata()).pages).toBe(2);
    for (const [body, type] of [[large, "image/png"], [deep, "image/png"], [frames, "image/webp"]] as const) {
      const refused = await photoRequest(card.token, body, type);
      expect(refused.status).toBe(422);
      expect((await refused.json()).error.message).toMatch(/too large|cannot be used/);
    }
    expect((await photoRequest(card.token, await plain(2000, 2000).png().toBuffer(), "image/png")).status).toBe(200);
    expect((await photoRequest(card.token, Buffer.alloc(2 * 1024 * 1024 + 1), "image/jpeg")).status).toBe(413);
  }, 60_000);

  it("unpacks at most two pictures at a time, one per member, and limits a member to 20 an hour", async () => {
    const { savePhoto } = await import("@/server/services/portal-photo");
    const picture = await sharp({ create: { width: 60, height: 60, channels: 3, background: "#123456" } }).jpeg().toBuffer();
    const cards = [await openCard(), await openCard(), await openCard()];
    const open = [];
    for (const card of cards) open.push((await sessionOf(card.token))!);
    const busy = { status: "rejected", reason: expect.objectContaining({ status: 429, code: "photo_busy" }) };
    const three = await Promise.allSettled(open.map((session) => savePhoto(session, picture)));
    expect(three.slice(0, 2).map((item) => item.status)).toEqual(["fulfilled", "fulfilled"]);
    expect(three[2]).toEqual(busy);
    const twice = await Promise.allSettled([savePhoto(open[2], picture), savePhoto(open[2], picture)]);
    expect(twice[0].status).toBe("fulfilled");
    expect(twice[1]).toEqual(busy);
    // One upload is counted; 19 more pass, also when the picture itself is refused, and the slot is free again after each.
    for (let index = 0; index < 19; index += 1) expect((await photoRequest(cards[2].token, Buffer.from("not a picture"), "image/png")).status).toBe(422);
    const refused = await photoRequest(cards[2].token, picture, "image/jpeg");
    expect(refused.status).toBe(429);
    expect((await refused.json()).error.code).toBe("request_limit_reached");
    expect((await photoRequest(cards[0].token, picture, "image/jpeg")).status).toBe(200);
  }, 60_000);

  it("logs a picture that could not be deleted", async () => {
    const { deletePortalFolder, deletePortalPhoto, writePortalPhoto, readPortalPhoto } = await import("@/server/storage");
    const { getStorage } = await import("firebase-admin/storage");
    const { getAdminApp } = await import("@/server/firebase-admin");
    const file = Object.getPrototypeOf(getStorage(getAdminApp()).bucket("demo-afhomes.appspot.com").file("any")) as { delete: () => Promise<unknown> };
    const accessId = uuid();
    const { storagePath } = await writePortalPhoto(accessId, Buffer.from("left behind"));
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const broken = vi.spyOn(file, "delete").mockRejectedValue(new Error("storage is away"));
    onTestFinished(() => { log.mockRestore(); broken.mockRestore(); });
    expect(await deletePortalPhoto(storagePath)).toBe(false);
    expect(await deletePortalFolder(accessId)).toEqual({ removed: 0, failed: 1 });
    expect(JSON.stringify(log.mock.calls)).toContain(storagePath);
    broken.mockRestore();
    expect(await deletePortalFolder(accessId)).toEqual({ removed: 1, failed: 0 });
    await expect(readPortalPhoto(storagePath)).rejects.toMatchObject({ status: 404 });
  }, 60_000);

  it("cuts off the former holder at a transfer and hides their bills from the new holder", async () => {
    const card = await openCard({ ago: 3 });
    await addBill(card, years(-2), 150_000);
    await photoRequest(card.token, await sharp({ create: { width: 60, height: 60, channels: 3, background: "#000" } }).jpeg().toBuffer(), "image/jpeg");
    const { id: accessId, photoPath } = await row(card);
    const { readPortalPhoto, writePortalPhoto } = await import("@/server/storage");
    // As after a failed delete, or a picture saved at the moment of the transfer: the row does not name this one.
    const forgotten = (await writePortalPhoto(accessId, Buffer.from("former face"))).storagePath;
    const heir = await newCustomer("Portal Heir");
    await membership.serviceCard(actors.admin, card.id, { kind: "transfer", requestReference: "REQ", approvalReference: "APR", nextCustomerId: heir, holderNotified: true });
    expect(await sessionOf(card.token)).toBeNull();
    expect((await signIn(card.vip)).status).toBe(401);
    expect(await row(card)).toMatchObject({ codeHash: null, pinHash: null, pinSalt: null, photoFileId: null, photoPath: null });
    for (const path of [photoPath!, forgotten]) await expect(readPortalPhoto(path)).rejects.toMatchObject({ status: 404 });
    expect((await membership.list(actors.finance)).find((item) => item.id === card.id)?.appAccess?.state).toBe("none");

    const code = (await giveCode(card)).body.code;
    const token = tokenOf(await activate(card.vip, code, "518273"))!;
    const seen = await overviewOf(token);
    expect(seen).toMatchObject({ member: { displayName: expect.stringContaining("Portal Heir"), photoUrl: null, activatedOn: today, claimedOn: null }, points: { state: "waiting", total: 0 }, purchases: [], events: [] });
    expect(seen.gifts.every((gift) => gift.arrivesOn > today)).toBe(true);
  }, 60_000);

  it("cuts off the former holder and an unused code even if a transfer forgot to end the access", async () => {
    const card = await openCard();
    const waiting = await newCard();
    const code = (await giveCode(waiting)).body.code;
    for (const item of [card, waiting]) await change(item, { customerId: await newCustomer("Portal Other") });
    expect(await sessionOf(card.token)).toBeNull();
    expect((await signIn(card.vip)).status).toBe(401);
    expect((await activate(waiting.vip, code)).status).toBe(401);
  }, 60_000);

  it("stops a code whose card was transferred or cancelled while it was being used", async () => {
    for (const data of [async () => ({ customerId: await newCustomer("Portal Late") }), async () => ({ status: "cancelled" })]) {
      const card = await newCard();
      const code = (await giveCode(card)).body.code;
      const read = await access.findPortalCard(card.vip);
      await change(card, await data());
      await expect(access.activatePortal(read, code, PIN)).rejects.toMatchObject({ code: "code_failed" });
      expect((await row(card)).pinHash).toBeNull();
    }
  }, 60_000);

  it("ends sessions and asks for a new code when the card is replaced", async () => {
    const card = await openCard();
    await replaceCard(card.id);
    expect(await sessionOf(card.token)).toBeNull();
    expect((await signIn(card.vip)).status).toBe(401);
    expect((await activate(card.vip, (await giveCode(card)).body.code)).status).toBe(200);
  }, 60_000);

  it("refuses an ended or changed session token", async () => {
    const card = await openCard();
    const hash = secrets.sessionTokenHash(card.token);
    await db.dbWrite("mutation($t: String!, $e: Timestamp!) { portalSession_updateMany(where: { tokenHash: { eq: $t } }, data: { expiresAt: $e }) }", { t: hash, e: new Date(Date.now() - 1000).toISOString() });
    expect(await sessionOf(card.token)).toBeNull();
    for (const token of [undefined, "", "x", hash, `${card.token}x`]) expect(await sessionOf(token)).toBeNull();
  }, 60_000);

  it("does not put a hash in the server log when the database fails", async () => {
    const card = await openCard();
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    onTestFinished(() => log.mockRestore());
    const { pinHash, pinSalt } = await row(card);
    // A real one: the same token twice breaks the unique rule of the session table. The member only sees a refused sign-in.
    vi.mocked(secrets.newSessionToken).mockReturnValueOnce(card.token);
    expect((await signIn(card.vip)).status).toBe(401);
    // The worst one: the database repeats every value it was given.
    const real = vi.mocked(db.dbWrite).getMockImplementation()!;
    const given: string[] = [];
    vi.mocked(db.dbWrite).mockImplementation(async (query, variables) => {
      if (!query.includes("portalSession_insert")) return real(query, variables);
      given.push(JSON.stringify(variables));
      throw new Error(`invalid value: ${JSON.stringify(variables)}`);
    });
    const failed = await signIn(card.vip).finally(() => vi.mocked(db.dbWrite).mockImplementation(real));
    expect(failed).toMatchObject({ status: 500, body: { error: { code: "internal_error" } } });
    const newHash = /[0-9a-f]{64}/.exec(given[0])![0];
    expect(log).toHaveBeenCalled();
    const logged = JSON.stringify(log.mock.calls);
    expect(logged).toContain("[removed]");
    for (const secret of [newHash, secrets.sessionTokenHash(card.token), card.token, pinHash!, pinSalt!, PIN]) expect(logged + JSON.stringify(failed.body)).not.toContain(secret);
  }, 60_000);

  it("leaves no code, PIN, token or hash in the audit history or the idempotency table", async () => {
    const card = await openCard();
    const { pinHash, pinSalt } = await row(card)
    for (let index = 0; index < 5; index += 1) await signIn(card.vip, "908172");
    const { auditEvents } = await db.dbRead<{ auditEvents: Array<{ action: string; actorClass: string; actor: unknown; details: unknown }> }>("query($m: String!) { auditEvents(where: { entityId: { eq: $m } }) { action actorClass actor { id } details } }", { m: card.id });
    expect(auditEvents.map((item) => item.action).sort()).toEqual(["MEMBER_APP_CODE_GIVEN", "MEMBER_APP_LOCKED", "MEMBER_APP_OPENED"]);
    for (const item of auditEvents) expect(item).toMatchObject(item.action === "MEMBER_APP_CODE_GIVEN" ? { actorClass: "operator", actor: { id: expect.any(String) } } : { actorClass: "customer", actor: null });
    const { idempotencyRecords } = await db.dbRead<{ idempotencyRecords: unknown[] }>("query { idempotencyRecords(limit: 1000) { operation response } }");
    const stored = JSON.stringify([auditEvents, idempotencyRecords]);
    for (const secret of [card.code, card.token, secrets.sessionTokenHash(card.token), pinHash!, pinSalt!]) expect(stored).not.toContain(secret);
    expect(JSON.stringify(auditEvents)).not.toContain(PIN);
    expect(JSON.stringify(idempotencyRecords)).not.toContain("app-code");
  }, 60_000);
});
