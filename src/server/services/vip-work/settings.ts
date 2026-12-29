import "server-only";
import type { VipActionInput, VipActionResult, VipRow, VipView } from "@/data/contracts/vip-work";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import { formatDate } from "@/shared/lib/format-date";
import { formatPeso } from "@/shared/lib/money";
import type { Actor } from "@/server/auth/actor";
import { invalid, today } from "@/server/services/common";
import { COUNTER_DEFAULT } from "@/server/services/vip-work/counter";
import { FEE_DEFAULT } from "@/server/services/vip-work/entrance";
import { LIMIT_DEFAULT } from "@/server/services/vip-work/reports";
import { HOTEL_DEFAULT } from "@/server/services/vip-work/stays";
import { audit, count, dateValue, insertFx, loadSetting, money, save, text, updateFx } from "@/server/services/vip-work/store";

export async function view(): Promise<VipView> {
  const [{ value: hotel }, { value: fees }, { value: counter }, { value: limits }] = await Promise.all([
    loadSetting("hotel", HOTEL_DEFAULT), loadSetting("entrance", FEE_DEFAULT), loadSetting("counter", COUNTER_DEFAULT), loadSetting("limits", LIMIT_DEFAULT),
  ]);
  const row = (id: string, kind: string, title: string, summary: string, date = today()): VipRow => ({ id, kind, title, summary, date, status: "Set", details: [], actions: [] });
  const number = (name: string, label: string, initial: number) => ({ name, label, type: "number" as const, required: true, initial: String(initial) });
  return {
    enabled: true,
    forms: [
      { key: "room", label: "Add Room Price", fields: [{ name: "name", label: "Room", placeholder: "Deluxe Suite", type: "text", required: true }, { name: "price", label: "Price Per Night (pesos)", type: "number", required: true }, { name: "from", label: "Price Starts", type: "date", required: true, initial: today() }, { name: "units", label: "Number Of Rooms", type: "number", required: true, initial: "1" }] },
      { key: "holiday", label: "Add Holiday", fields: [{ name: "date", label: "Date", type: "date", required: true }] },
      { key: "cutoff", label: "Cancellation Cut-off", fields: [number("days", "Days Before Check-in", hotel.cancelDays)] },
      { key: "fees", label: "Entrance Fees", description: "Companions get the card's VIP discount on these fees. Holidays use the weekend fee.", fields: [{ name: "weekday", label: "Weekday Fee (pesos)", type: "number", required: true }, { name: "weekend", label: "Weekend Fee (pesos)", type: "number", required: true }, { name: "from", label: "Starts", type: "date", required: true, initial: today() }] },
      { key: "counter", label: "Add Counter", fields: [{ name: "name", label: "Counter", placeholder: "Front Desk", type: "text", required: true }, { name: "hasOfficer", label: "This counter has a VIP Officer", type: "checkbox" }] },
      { key: "officer", label: "Add VIP Officer Name", description: "The name as the POS prints it.", fields: [{ name: "name", label: "Name", placeholder: "Officer name as printed by the POS", type: "text", required: true }] },
      { key: "limits", label: "Unusual Use Limits", fields: [number("visitsPerMonth", "Visits A Month", limits.visitsPerMonth), number("companionsPerVisit", "Companions A Visit", limits.companionsPerVisit), number("minutesBetween", "Minutes Between Two Counters", limits.minutesBetween), number("repeatsSameCashier", "Slips With The Same Cashier", limits.repeatsSameCashier)] },
    ],
    rows: [
      ...hotel.rooms.map((item, index) => row(`room-${index}`, "Room Price", item.name, `${formatPeso(item.priceCentavos)} from ${formatDate(item.from)}${item.units ? `, ${item.units} room(s)` : ""}`, item.from)),
      ...hotel.holidays.map((date) => row(`holiday-${date}`, "Holiday", formatDate(date), "Weekend points", date)),
      row("cutoff", "Cancellation", "Cut-off", `${hotel.cancelDays} day(s) before check-in`),
      ...fees.fees.map((item, index) => row(`fee-${index}`, "Entrance Fee", `From ${formatDate(item.from)}`, `Weekday ${formatPeso(item.weekdayCentavos)}, weekend ${formatPeso(item.weekendCentavos)}`, item.from)),
      ...(counter.officers ?? []).map((name) => row(`officer-${name}`, "VIP Officer", name, "Name on POS lines")),
      ...counter.counters.map((item) => row(`counter-${item.name}`, "Counter", item.name, item.hasOfficer ? "Has a VIP Officer" : "No VIP Officer")),
    ],
  };
}

async function put<T>(actor: Actor, name: string, fallback: T, change: (value: T) => T): Promise<VipActionResult> {
  const { record, value } = await loadSetting(name, fallback);
  const next = change(value);
  const part = record ? updateFx("row", record, "set", next) : insertFx("row", actor, { kind: "setting", key: `setting:${name}`, status: "set", data: next });
  await save(actor, [part], [audit(BUSINESS_AUDIT_ACTIONS.VIP_SETTING_CHANGED, name, "membership", { previousValue: JSON.stringify(value).slice(0, 500), newValue: JSON.stringify(next).slice(0, 500) })], "Try again.");
  return { message: "Saved." };
}

export async function act(actor: Actor, input: VipActionInput): Promise<VipActionResult> {
  switch (input.action) {
    case "room": {
      const room = { name: text(input, "name", "the room"), priceCentavos: money(input, "price", "the price"), from: dateValue(input, "from", "the start date"), units: count(input, "units", "the number of rooms", 1, 500) };
      if (!room.priceCentavos) throw invalid("Enter a price above zero.", { price: "Above zero." });
      return put(actor, "hotel", HOTEL_DEFAULT, (value) => ({ ...value, rooms: [...value.rooms.filter((item) => item.name !== room.name || item.from !== room.from), room] }));
    }
    case "holiday": {
      const date = dateValue(input, "date", "the date");
      return put(actor, "hotel", HOTEL_DEFAULT, (value) => ({ ...value, holidays: [...new Set([...value.holidays, date])].sort() }));
    }
    case "cutoff": {
      const cancelDays = count(input, "days", "the days", 0, 60);
      return put(actor, "hotel", HOTEL_DEFAULT, (value) => ({ ...value, cancelDays }));
    }
    case "fees": {
      const fee = { weekdayCentavos: money(input, "weekday", "the weekday fee"), weekendCentavos: money(input, "weekend", "the weekend fee"), from: dateValue(input, "from", "the start date") };
      return put(actor, "entrance", FEE_DEFAULT, (value) => ({ fees: [...value.fees.filter((item) => item.from !== fee.from), fee] }));
    }
    case "counter": {
      const item = { name: text(input, "name", "the counter"), hasOfficer: input.values["hasOfficer"] === "true" };
      return put(actor, "counter", COUNTER_DEFAULT, (value) => ({ ...value, counters: [...value.counters.filter((other) => other.name !== item.name), item] }));
    }
    case "officer": {
      const name = text(input, "name", "the name");
      return put(actor, "counter", COUNTER_DEFAULT, (value) => ({ ...value, officers: [...new Set([...(value.officers ?? []), name])] }));
    }
    case "limits": {
      const next = { visitsPerMonth: count(input, "visitsPerMonth", "the visits", 1), companionsPerVisit: count(input, "companionsPerVisit", "the companions", 1), minutesBetween: count(input, "minutesBetween", "the minutes", 1, 600), repeatsSameCashier: count(input, "repeatsSameCashier", "the slips", 1) };
      return put(actor, "limits", LIMIT_DEFAULT, () => next);
    }
    default: throw invalid("Choose a valid setting.");
  }
}
