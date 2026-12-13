// @vitest-environment node
// F4: property sales (IGP) entry, approval, document signing, catalog and register.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { configureEmulatorEnv, emulatorsUp, sessionCookieFor } from "@/server/testing/emulator";
import { manilaToday } from "@/shared/lib/dates";

import { testCustomers } from "@/server/testing/sample-customers";

configureEmulatorEnv();
const up = await emulatorsUp();
const { account } = await import("@/server/testing/sample-accounts");

describe.skipIf(!up)("property sales (IGP) on the emulators", () => {
  const buyers = testCustomers();
  let igp: typeof import("@/server/services/igp");
  let igpCatalogService: typeof import("@/server/services/igp-catalog");
  let db: typeof import("@/server/db");
  let auth: typeof import("@/server/auth/actor");
  let admin: Awaited<ReturnType<typeof import("@/server/auth/actor").requireActor>>;
  let clerk: typeof admin;
  const suffix = Date.now();
  let projectId: string | null = null;
  let unitId: string | null = null;
  let saleId: string | null = null;
  let saleSeriesNumber: string | null = null;
  let jadNumber: string | null = null;
  let referrerJadNumber: string | null = null;
  let referrerMemberId: string;

  beforeAll(async () => {
    igp = await import("@/server/services/igp");
    igpCatalogService = await import("@/server/services/igp-catalog");
    db = await import("@/server/db");
    auth = await import("@/server/auth/actor");
    const session = await import("@/app/api/v1/session/route");
    const cookie = async (identityId: string) => (await auth.resolveActorFromSessionCookie(await sessionCookieFor(session.POST, account(identityId).email, account(identityId).password)))!;
    admin = await cookie("sample-admin");
    clerk = await cookie("sample-clerk");
  }, 60_000);

  afterAll(async () => {
    if (saleId) await db.dbWrite(`mutation($id: UUID!) { igpSale_delete(id: $id) }`, { id: saleId }).catch(() => undefined);
    const numbers = [jadNumber, referrerJadNumber].filter(Boolean);
    if (numbers.length) await db.dbWrite(`mutation($n: [String!]!) { igpAccreditation_deleteMany(where: { number: { in: $n } }) }`, { n: numbers });
    if (unitId) await db.dbWrite(`mutation($id: UUID!) { igpUnit_delete(id: $id) }`, { id: unitId }).catch(() => undefined);
    if (projectId) await db.dbWrite(`mutation($id: UUID!) { igpProject_delete(id: $id) }`, { id: projectId }).catch(() => undefined);
    await buyers.remove();
  });

  it("enters, approves and signs a property sale with a unique Series Number", async () => {
    const project = await igpCatalogService.createIgpProject(admin, { name: `IGP Test Project ${suffix}`, location: "Test City" });
    projectId = project.id;
    const unit = await igpCatalogService.createIgpUnit(admin, { projectId: project.id, unitOrLot: `Unit T-${suffix}`, propertyOwner: "Test Owner Corporation" });
    unitId = unit.id;
    const categories = await igp.listIgpCatalogFor(admin);
    expect(categories.projects.some((item) => item.id === project.id)).toBe(true);

    const { loadScopeMembers } = await import("@/server/auth/authorize");
    const members = await loadScopeMembers();
    const seller = members.find((member) => member.designation === "SM")!;
    const today = manilaToday();
    const yymm = `${today.slice(2, 4)}${today.slice(5, 7)}`;
    const sequence = String(suffix).slice(-4);
    jadNumber = `JAI${yymm}${sequence}`;
    await igp.actIgp(admin, { type: "accredit", memberId: seller.id, number: jadNumber, approvedDate: today });
    referrerMemberId = members.find((member) => member.designation === "SSM")!.id;
    referrerJadNumber = `JAI${yymm}${String((Number(sequence) % 9999) + 1).padStart(4, "0")}`;
    await igp.actIgp(admin, { type: "accredit", memberId: referrerMemberId, number: referrerJadNumber, approvedDate: today });

    const buyer = await buyers.create();

    const sale = await igp.actIgp(clerk, {
      type: "record",
      input: {
        customerId: buyer.id, projectId: project.id, unitId: unit.id, priceCentavos: 200_000_000, scheme: "T", termMonths: 12,
        clauses: "S", sellerMemberId: seller.id, referrerMemberId: null, entry: "reservation", date: today,
        payment: { amountCentavos: 5_000_000, method: "Cash", paidDate: today, documentNo: null },
      },
    });
    expect(sale?.seriesNumber).toMatch(/^A\d{6}\d{4}\d[CT]\d{2}[SN]$/);
    expect(sale?.status).toBe("pending");
    expect(sale?.documents.map((document) => document.key)).toContain("cts");
    saleId = sale!.id;
    saleSeriesNumber = sale!.seriesNumber;

    const approved = await igp.actIgp(admin, { type: "approve", id: sale!.id });
    expect(approved?.status).toBe("approved");

    const register = await igp.igpRegister(admin);
    expect(register.sales.some((item) => item.id === sale!.id)).toBe(true);
    expect(register.accreditations.some((item) => item.number === jadNumber)).toBe(true);

    const signed = await igp.actIgp(clerk, { type: "document", id: sale!.id, key: "reservation", signedDate: today, signers: "Buyer, JA&D" });
    expect(signed?.documents.find((document) => document.key === "reservation")?.status).toBe("signed");
  }, 60_000);

  it("refuses a corrected referrer without a JA&D accreditation", async () => {
    const { loadScopeMembers } = await import("@/server/auth/authorize");
    const members = await loadScopeMembers();
    const ostWithoutJad = members.find((member) => member.designation === "OST")!;
    await expect(igp.actIgp(admin, { type: "correct", id: saleId!, input: { priceCentavos: 200_000_000, referrerMemberId: ostWithoutJad.id, reason: "Test referrer" } })).rejects.toMatchObject({ status: 422 });
  }, 60_000);

  it("persists a TCP and referrer correction", async () => {
    const corrected = await igp.actIgp(admin, { type: "correct", id: saleId!, input: { priceCentavos: 199_000_000, referrerMemberId, reason: "Corrected within the same band." } });
    expect(corrected?.priceCentavos).toBe(199_000_000);
    const reloaded = (await igp.igpRegister(admin)).sales.find((item) => item.id === saleId)!;
    expect(reloaded.priceCentavos).toBe(199_000_000);
    expect(reloaded.referrerMemberId).toBe(referrerMemberId);
    await igp.actIgp(admin, { type: "correct", id: saleId!, input: { priceCentavos: 199_000_000, referrerMemberId: null, reason: "Remove the referrer." } });
    const cleared = (await igp.igpRegister(admin)).sales.find((item) => item.id === saleId)!;
    expect(cleared.referrerMemberId).toBeNull();
  }, 60_000);

  it("keeps another seller's property sale out of an OST seller's register", async () => {
    const ost = await auth.resolveActorFromSessionCookie(
      await sessionCookieFor((await import("@/app/api/v1/session/route")).POST, account("sample-ost").email, account("sample-ost").password),
    );
    const register = await igp.igpRegister(ost!);
    expect(register.sales.some((item) => item.id === saleId)).toBe(false);
  }, 60_000);

  it("lets only one of two simultaneous cancellations of the same sale through", async () => {
    const attempts = await Promise.allSettled([
      igp.actIgp(admin, { type: "cancel", id: saleId!, reason: "Buyer withdrew (first).", refundCentavos: 0, refundDate: null }),
      igp.actIgp(admin, { type: "cancel", id: saleId!, reason: "Buyer withdrew (second).", refundCentavos: 0, refundDate: null }),
    ]);
    expect(attempts.filter((attempt) => attempt.status === "fulfilled")).toHaveLength(1);
    expect((attempts.find((attempt) => attempt.status === "rejected") as PromiseRejectedResult).reason).toMatchObject({ status: 409 });
    expect((await igp.igpRegister(admin)).sales.find((item) => item.id === saleId)?.status).toBe("cancelled");
  }, 60_000);

  it("keeps a cancelled sale's Series Number reserved (doc 14 §5)", async () => {
    const reserved = await db.dbRead<{ issuedNumberReservations: Array<{ numberType: string; number: string; month: string; sequence: number }> }>(
      `query($number: String!) { issuedNumberReservations(where: { number: { eq: $number } }) { numberType number month sequence } }`,
      { number: saleSeriesNumber },
    );
    expect(reserved.issuedNumberReservations).toEqual([
      expect.objectContaining({ numberType: "IGP", number: saleSeriesNumber, sequence: Number(saleSeriesNumber!.slice(7, 11)) }),
    ]);
  }, 60_000);
});
