// @vitest-environment node
// The Teams report endpoint. Runs against the disposable emulators (npm run emulators:test, then npm run db:seed:test).
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it, onTestFinished } from "vitest";
import type { CommissionMovement } from "@/modules/reports/commission-movement";
import type { TeamMovement } from "@/modules/reports/team-movement";
import { manilaDateOf } from "@/shared/lib/dates";
import { call, configureEmulatorEnv, emulatorsUp, sessionCookieFor } from "@/server/testing/emulator";

configureEmulatorEnv();
const up = await emulatorsUp();
const { account } = await import("@/server/testing/sample-accounts");

const FROM = "2026-01-01";
const TO = "2027-12-31";

describe.skipIf(!up)("teams report (emulators)", () => {
  let teams: typeof import("@/app/api/v1/reports/teams/route");
  let summaries: typeof import("@/app/api/v1/summaries/[kind]/route");
  let collections: typeof import("@/app/api/v1/reports/collections/route");
  let graphs: typeof import("@/app/api/v1/reports/commissions/route");
  let commissions: typeof import("@/app/api/v1/commissions/route");
  const cookies: Record<string, string> = {};

  const read = (identity: string, query = `from=${FROM}&to=${TO}`) =>
    call(teams.GET as never, { method: "GET", path: `/api/v1/reports/teams?${query}`, cookie: cookies[identity] });

  beforeAll(async () => {
    const session = await import("@/app/api/v1/session/route");
    teams = await import("@/app/api/v1/reports/teams/route");
    collections = await import("@/app/api/v1/reports/collections/route");
    summaries = await import("@/app/api/v1/summaries/[kind]/route");
    graphs = await import("@/app/api/v1/reports/commissions/route");
    commissions = await import("@/app/api/v1/commissions/route");
    for (const identity of ["sample-admin", "sample-finance", "sample-clerk", "sample-svd", "sample-ost"]) {
      cookies[identity] = await sessionCookieFor(session.POST, account(identity).email, account(identity).password);
    }
  }, 90_000);

  it("refuses everyone but management", async () => {
    for (const identity of ["sample-clerk", "sample-svd", "sample-ost"]) expect((await read(identity)).status, identity).toBe(403);
  }, 60_000);

  it("rejects a bad or oversized range", async () => {
    expect((await read("sample-admin", "from=2026-02-01&to=2026-01-01")).status).toBe(422);
    expect((await read("sample-admin", "from=1900-01-01&to=2026-01-01")).status).toBe(422);
  }, 30_000);

  it("totals to the Payments Received report once the IGP part is set aside", async () => {
    for (const identity of ["sample-admin", "sample-finance"]) {
      const response = await read(identity);
      expect(response.status).toBe(200);
      const report = response.body as unknown as TeamMovement;
      expect(report.rows.length).toBeGreaterThan(0);
      const received = (await call(collections.GET as never, { method: "GET", path: `/api/v1/reports/collections?from=${FROM}&to=${TO}`, cookie: cookies[identity] })).body as unknown as { netCentavos: number };
      expect(report.rows.reduce((sum, row) => sum + row.collectionsCentavos, 0) - report.igpCollectionsCentavos).toBe(received.netCentavos);
      for (const row of report.rows) expect(row.currentCentavos + row.previousCentavos).toBe(row.collectionsCentavos);
    }
  }, 60_000);

  // The sample data has no IGP sales, so the VIP summary is the whole Sales report.
  it("totals to the Sales figures for the same dates", async () => {
    const report = (await read("sample-admin")).body as unknown as TeamMovement;
    const sales = (await call(summaries.GET as never, { method: "GET", path: `/api/v1/summaries/sales?from=${FROM}&to=${TO}`, cookie: cookies["sample-admin"], params: { kind: "sales" } })).body as unknown as { inPeriod: number };
    expect(sales.inPeriod).toBeGreaterThan(0);
    expect(report.rows.reduce((sum, row) => sum + row.closedDealCentavos, 0)).toBe(sales.inPeriod);
  }, 60_000);

  it("gives commission graph totals to management only, equal to the commission list", async () => {
    const get = (identity: string) => call(graphs.GET as never, { method: "GET", path: `/api/v1/reports/commissions?from=${FROM}&to=${TO}`, cookie: cookies[identity] });
    for (const identity of ["sample-clerk", "sample-svd", "sample-ost"]) expect((await get(identity)).status, identity).toBe(403);
    // The sample data has no approved commission, so this test adds one approved and paid row of its own.
    const db = await import("@/server/db");
    const { sales: [sale] } = await db.dbRead<{ sales: { id: string; contract: { id: string }; sellerMember: { id: string } }[] }>("query { sales(limit: 1) { id contract { id } sellerMember { id } } }");
    const id = randomUUID().replaceAll("-", "");
    onTestFinished(async () => { await db.dbWrite("mutation($id: UUID!) { commission_delete(id: $id) }", { id }); });
    await db.dbWrite("mutation($d: Commission_Data!) { commission_insert(data: $d) }", { d: {
      id, saleId: sale.id, contractId: sale.contract.id, recipientMemberId: sale.sellerMember.id, recipientName: "Report Test", recipientDesignation: "OST",
      product: "VIP", role: "DSC", stage: "stage1", basisCentavos: "1000000", percentBp: 1000, amountCentavos: "100000", releaseDate: "2027-06-10", status: "paid",
      approvedAt: "2027-06-11T00:00:00Z", payoutReference: "TEST-1", payoutDate: "2027-07-01", payoutConfirmedAt: "2027-07-01T00:00:00Z",
    } });
    const response = await get("sample-admin");
    expect(response.status).toBe(200);
    const report = response.body as unknown as CommissionMovement;
    expect(report.rows.filter((row) => row.position === "OST" && row.recipientId === sale.sellerMember.id && row.month === "2027-07")).toMatchObject([{ approvedCentavos: 0, paidCentavos: 100_000 }]);
    const list = (await call(commissions.GET as never, { method: "GET", path: "/api/v1/commissions", cookie: cookies["sample-admin"] })).body as unknown as { items: { approvedAt: string; product?: string; amountCentavos: number }[] };
    const approved = list.items.filter((item) => {
      const date = item.approvedAt ? manilaDateOf(item.approvedAt) : "";
      return item.product !== "IGP" && date >= FROM && date <= TO;
    });
    expect(approved.length).toBeGreaterThan(0);
    expect(report.rows.reduce((sum, row) => sum + row.approvedCentavos, 0)).toBe(approved.reduce((sum, item) => sum + item.amountCentavos, 0));
  }, 60_000);
});
