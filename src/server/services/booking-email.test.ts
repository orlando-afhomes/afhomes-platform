// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BookingAction, StayRow, TableRow, WaitRow } from "@/modules/booking/types";
import type { Actor } from "@/server/auth/actor";
import { addDaysToDate, manilaToday } from "@/shared/lib/dates";
import { bookingEmail, tellMember } from "./booking-email";

const fake = vi.hoisted(() => ({ stay: vi.fn(), table: vi.fn(), wait: vi.fn(), membership: vi.fn(), queue: vi.fn(), emailOn: vi.fn() }));
vi.mock("@/server/repositories/booking", () => ({ loadStay: fake.stay, loadTable: fake.table, loadWait: fake.wait }));
vi.mock("@/server/repositories/records", () => ({ loadMembership: fake.membership }));
vi.mock("@/server/services/common", () => ({ today: () => manilaToday() }));
vi.mock("@/server/services/vip-work/email", () => ({ emailOn: fake.emailOn, queueEmail: fake.queue }));
vi.mock("@/server/services/vip-work/store", () => ({ switchedOn: (name: string) => process.env[name] === "true" }));

const day = (count: number) => addDaysToDate(manilaToday(), count)!;
const actor = { userId: "staff-1" } as Actor;
const card = { membershipId: "m1", customerId: "c1" };
const stay = (change: Partial<StayRow> = {}) => ({ ...card, id: "s1", reference: "RDM-1", venueKey: "hotel", checkIn: day(5), checkOut: day(6), status: "confirmed", endedBy: null, endReason: "Private staff reason", moneyCentavos: 123_456, weekdayPoints: 7_777, decidedAt: "2027-01-01T00:00:00Z", ...change }) as StayRow;
const table = (change: Partial<TableRow> = {}) => ({ ...card, id: "t1", reference: "RSV-1", venueKey: "alm", date: day(5), time: "18:00", status: "confirmed", decidedById: "staff-1", endReason: null, ...change }) as TableRow;
const offered = new Date().toISOString();
const wait = (change: Partial<WaitRow> = {}) => ({ ...card, id: "w1", roomKey: "hotel-standard", date: day(5), status: "offered", offeredAt: offered, offeredUntil: new Date(Date.now() + 3_600_000).toISOString(), ...change }) as WaitRow;
const sent = () => fake.queue.mock.calls.map(([, message]) => message.key as string);

beforeEach(() => {
  for (const mock of Object.values(fake)) mock.mockReset();
  fake.emailOn.mockReturnValue(true);
  fake.membership.mockResolvedValue({ id: "m1", customerId: "c1" });
  fake.stay.mockResolvedValue(stay());
  fake.table.mockResolvedValue(table());
  fake.wait.mockResolvedValue(wait());
  vi.stubEnv("AFHOMES_BOOKING_EMAIL_LIVE", "true");
});
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("booking emails", () => {
  it("says the same as the app, in English and Filipino, with the booking number and the phone", () => {
    const { subject, body } = bookingEmail({ kind: "table", status: "confirmed", place: "ALM Japanese Restaurant", date: "2027-06-10", time: "18:00" }, "RSV-1");
    expect(subject).toBe("Your table request");
    expect(body.split("\n\n")).toEqual([
      "Your table at ALM Japanese Restaurant on June 10, 2027, 6:00 PM, is confirmed.",
      "Kumpirmado na po ang mesa ninyo sa ALM Japanese Restaurant sa Hunyo 10, 2027, 6:00 PM.",
      "Reference: RSV-1", "AFhomes: +63 960 431 6867",
    ]);
  });

  it.each<[BookingAction, Partial<StayRow>, string]>([
    [{ action: "stay-accept", id: "s1" }, {}, "email:booking:stay:confirmed:s1"],
    [{ action: "stay-accept", id: "s1" }, { status: "pending_payment" }, "email:booking:stay:pending_payment:s1"],
    [{ action: "stay-payment", id: "s1", reference: "OR 1" }, {}, "email:booking:stay:confirmed:s1"],
    [{ action: "stay-payment", id: "s1", reference: "OR 1" }, { status: "cancelled", endedBy: "afhomes" }, "email:booking:stay:cancelled:s1"],
    [{ action: "stay-decline", id: "s1", reason: "Full" }, { status: "declined" }, "email:booking:stay:declined:s1"],
    [{ action: "stay-cancel", id: "s1", by: "afhomes", reason: "Repair", expected: "free" }, { status: "cancelled", endedBy: "afhomes" }, "email:booking:stay:cancelled:s1"],
  ])("tells the member about $action", async (input, change, key) => {
    fake.stay.mockResolvedValue(stay(change));
    await tellMember(actor, input);
    expect(sent()).toEqual([key]);
    const { body, membershipId } = fake.queue.mock.calls[0][1];
    expect(membershipId).toBe("m1");
    for (const secret of ["Private staff reason", "1,234", "7,777", "http"]) expect(body).not.toContain(secret);
  });

  it("tells about tables and a freed room, once for each offer", async () => {
    await tellMember(actor, { action: "table-confirm", id: "t1" });
    fake.table.mockResolvedValue(table({ status: "declined" }));
    await tellMember(actor, { action: "table-decline", id: "t1", reason: "Full" });
    fake.table.mockResolvedValue(table({ status: "cancelled" }));
    await tellMember(actor, { action: "table-cancel", id: "t1", reason: "Repair" });
    await tellMember(actor, { action: "wait-offer", id: "w1" });
    expect(sent()).toEqual(["email:booking:table:confirmed:t1", "email:booking:table:declined:t1", "email:booking:table:cancelled:t1", `email:booking:offer:w1:${offered}`]);
  });

  it("stays silent about what the member did, about other steps and about an old offer", async () => {
    fake.stay.mockResolvedValue(stay({ status: "cancelled", endedBy: "member" }));
    await tellMember(actor, { action: "stay-cancel", id: "s1", by: "member", reason: "Asked by phone", expected: "free" });
    fake.wait.mockResolvedValue(wait({ offeredUntil: new Date(Date.now() - 1000).toISOString() }));
    await tellMember(actor, { action: "wait-offer", id: "w1" });
    await tellMember(actor, { action: "stay-check-in", id: "s1", holder: "primary", idChecked: true });
    await tellMember(actor, { action: "table-came", id: "t1" });
    expect(fake.queue).not.toHaveBeenCalled();
  });

  it("does nothing, and reads nothing, while either switch is off", async () => {
    vi.stubEnv("AFHOMES_BOOKING_EMAIL_LIVE", "");
    await tellMember(actor, { action: "stay-accept", id: "s1" });
    vi.stubEnv("AFHOMES_BOOKING_EMAIL_LIVE", "true");
    fake.emailOn.mockReturnValue(false);
    await tellMember(actor, { action: "stay-accept", id: "s1" });
    expect(fake.stay).not.toHaveBeenCalled();
    expect(fake.queue).not.toHaveBeenCalled();
  });

  it("never writes to the next holder of a transferred card", async () => {
    fake.membership.mockResolvedValue({ id: "m1", customerId: "c2" });
    await tellMember(actor, { action: "stay-accept", id: "s1" });
    expect(fake.queue).not.toHaveBeenCalled();
  });

  it("does not disturb the staff action when it fails, and logs no address", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    fake.queue.mockRejectedValue(new Error("no answer for ana@example.test"));
    await expect(tellMember(actor, { action: "stay-accept", id: "s1" })).resolves.toBeUndefined();
    expect(log.mock.calls).toEqual([["[booking] the email about s1 was not sent:", "Error"]]);
  });
});
