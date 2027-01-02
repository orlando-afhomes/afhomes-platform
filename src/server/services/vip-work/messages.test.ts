// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fake = vi.hoisted(() => ({ memberships: vi.fn(), entries: vi.fn(), ledger: vi.fn(), records: vi.fn(), tryEmail: vi.fn(), record: vi.fn() }));
vi.mock("@/server/repositories/records", () => ({
  loadMemberships: fake.memberships, loadMembership: async (id: string) => (await fake.memberships()).find((item: { id: string }) => item.id === id) ?? null,
  loadContract: async () => ({ contract: { id: "k" } }), loadLedgerEntries: fake.entries, loadMembershipRecord: fake.record,
}));
vi.mock("@/server/services/stay-ledger", () => ({ ledgerOf: fake.ledger, computeLedger: () => null }));
vi.mock("@/server/services/vip-work/email", () => ({ emailOn: () => true, settled: (row: { status: string }) => row.status === "sent", isStuck: () => false, tryEmail: fake.tryEmail, queueEmail: vi.fn(), sendAgain: vi.fn() }));
vi.mock("@/server/services/vip-work/store", () => ({ loadRecords: fake.records, card: vi.fn(), findRecord: vi.fn(), text: vi.fn(), visibleCards: vi.fn() }));

import { runNotices, runScheduled } from "./messages";

const at = (date: string) => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(`${date}T09:00:00+08:00`)); };
const cards = (count: number) => Array.from({ length: count }, (_, index) => ({ id: `m${index}`, status: "active", cardId: `V${index}`, contractId: "k", productCode: "B1", customerId: "c", activationDate: "2026-01-01", validityEndDate: "2033-01-01", transferDate: null }));
const keys = () => fake.tryEmail.mock.calls.map(([, message]) => message.key as string);

beforeEach(() => {
  for (const mock of Object.values(fake)) mock.mockReset();
  fake.memberships.mockResolvedValue(cards(3));
  fake.entries.mockResolvedValue([]);
  fake.records.mockResolvedValue([]);
  fake.record.mockResolvedValue({ contract: null, movements: [], desk: [] });
  fake.tryEmail.mockResolvedValue("sent");
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe("the daily messages run", () => {
  it("records due gifts for the schedule too, before it reads them", async () => {
    at("2026-12-20");
    const order: string[] = [];
    fake.ledger.mockImplementation(async (actor: unknown) => { order.push(`gifts:${String(actor)}`); });
    fake.entries.mockImplementation(async () => { order.push("read"); return []; });
    fake.memberships.mockResolvedValue(cards(1));
    await runNotices(null);
    expect(order).toEqual(["gifts:null", "read"]);
  });

  it("sends a fixed number of emails, says how many remain, and continues on the next run", async () => {
    at("2027-01-03");
    fake.memberships.mockResolvedValue(cards(70));
    expect(await runScheduled()).toEqual({ sent: 60, failed: 0, skipped: 0, remaining: 10 });
    fake.records.mockResolvedValue(keys().map((key) => ({ key, status: "sent", data: {} })));
    fake.tryEmail.mockClear();
    expect(await runScheduled()).toEqual({ sent: 10, failed: 0, skipped: 0, remaining: 0 });
    expect(keys()[0]).toBe("email:monthly:m60:2026-12");
  });

  it("sends statements only in the first three weeks, and not to a card that started later", async () => {
    fake.memberships.mockResolvedValue([...cards(1), { ...cards(1)[0], id: "late", activationDate: "2027-01-02" }]);
    at("2027-01-21");
    expect((await runScheduled()).sent).toBe(1);
    at("2027-01-22");
    expect((await runScheduled()).sent).toBe(0);
  });

  it("goes on when one card cannot be read, and logs no name", async () => {
    at("2026-12-20");
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    fake.ledger.mockImplementation(async (_: unknown, membership: { id: string }) => { if (membership.id === "m0") throw new Error("Juan Dela Cruz"); });
    fake.entries.mockImplementation(async (id: string) => [{ membershipId: id, tranche: 1, type: "release", date: "2026-12-19" }]);
    expect(await runNotices(null)).toEqual({ sent: 2, failed: 0, skipped: 1, remaining: 0 });
    expect(JSON.stringify(log.mock.calls)).not.toContain("Juan");
  });

  it("does not tell the new holder about the former holder's gift", async () => {
    at("2026-12-20");
    fake.memberships.mockResolvedValue([{ ...cards(1)[0], transferDate: "2026-12-19" }]);
    fake.entries.mockResolvedValue([{ membershipId: "m0", tranche: 1, type: "release", date: "2026-12-19" }]);
    expect((await runNotices(null)).sent).toBe(0);
  });
});
