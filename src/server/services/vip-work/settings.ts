import "server-only";
import type { VipActionInput, VipActionResult, VipView } from "@/data/contracts/vip-work";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import type { Actor } from "@/server/auth/actor";
import { POS_DATE_FORMATS, POS_DEFAULT } from "@/modules/stay-points/pos-csv";
import { loadBookingSetup } from "@/server/repositories/booking";
import { invalid, today } from "@/server/services/common";
import { COUNTER_DEFAULT } from "@/server/services/vip-work/counter";
import { FEE_DEFAULT } from "@/server/services/vip-work/entrance";
import { LIMIT_DEFAULT } from "@/server/services/vip-work/reports";
import { HOTEL_DEFAULT } from "@/server/services/vip-work/stays";
import { audit, count, dateValue, insertFx, loadSetting, money, save, text, updateFx, type Fx } from "@/server/services/vip-work/store";

export async function view(): Promise<VipView> {
  const [{ value: hotel }, { value: fees }, { value: counter }, { value: limits }, { value: pos }, { holidays }] = await Promise.all([
    loadSetting("hotel", HOTEL_DEFAULT), loadSetting("entrance", FEE_DEFAULT), loadSetting("counter", COUNTER_DEFAULT), loadSetting("limits", LIMIT_DEFAULT), loadSetting("pos", POS_DEFAULT), loadBookingSetup(),
  ]);
  return {
    enabled: true, forms: [], rows: [],
    settings: { today: today(), rooms: hotel.rooms, holidays: holidays.map(({ date, name }) => ({ date, name })), cancelDays: hotel.cancelDays, fees: fees.fees, counters: counter.counters, officers: counter.officers ?? [], limits, posDateFormat: pos.dateFormat },
  };
}

async function put<T>(actor: Actor, name: string, fallback: T, change: (value: T) => T, extra: Fx[] = [], said?: string): Promise<VipActionResult> {
  const { record, value } = await loadSetting(name, fallback);
  const next = change(value);
  const part = record ? updateFx("row", record, "set", next) : insertFx("row", actor, { kind: "setting", key: `setting:${name}`, status: "set", data: next });
  await save(actor, [part, ...extra], [audit(BUSINESS_AUDIT_ACTIONS.VIP_SETTING_CHANGED, name, "membership", said ? { newValue: said } : { previousValue: JSON.stringify(value).slice(0, 500), newValue: JSON.stringify(next).slice(0, 500) })], "Try again.");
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
      // A day taken off the holiday list in Bookings comes back.
      const back: Fx = { definition: "$holiday: Date!", field: "holiday: bookingHoliday_updateMany(where: { date: { eq: $holiday } }, data: { removed: false })", variables: { holiday: date } };
      return put(actor, "hotel", HOTEL_DEFAULT, (value) => ({ ...value, holidays: [...new Set([...value.holidays, date])].sort() }), [back], `Holiday added: ${date}`);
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
      const item = { name: text(input, "name", "the counter"), hasOfficer: input.values["hasOfficer"] === "true", hotelDesk: input.values["hotelDesk"] === "true" };
      // `previous` is the old name when a counter is renamed.
      const previous = text(input, "previous", "the old name", false);
      return put(actor, "counter", COUNTER_DEFAULT, (value) => ({ ...value, counters: [...value.counters.filter((other) => other.name !== item.name && other.name !== previous), item] }));
    }
    case "officer": {
      const name = text(input, "name", "the name");
      const previous = text(input, "previous", "the old name", false);
      return put(actor, "counter", COUNTER_DEFAULT, (value) => ({ ...value, officers: [...new Set([...(value.officers ?? []).filter((other) => other !== previous), name])] }));
    }
    case "pos": {
      const dateFormat = POS_DATE_FORMATS.find((value) => value === input.values["format"]);
      if (!dateFormat) throw invalid("Choose a date format.", { format: "Choose one." });
      return put(actor, "pos", POS_DEFAULT, () => ({ dateFormat }));
    }
    case "limits": {
      const next = { visitsPerMonth: count(input, "visitsPerMonth", "the visits", 1), companionsPerVisit: count(input, "companionsPerVisit", "the companions", 1), minutesBetween: count(input, "minutesBetween", "the minutes", 1, 600), repeatsSameCashier: count(input, "repeatsSameCashier", "the slips", 1) };
      return put(actor, "limits", LIMIT_DEFAULT, () => next);
    }
    // Saved bookings, visits and slips keep their own copy of names and prices.
    case "remove": {
      const what = text(input, "what", "what to remove");
      const key = text(input, "key", "what to remove");
      if (what === "room") return put(actor, "hotel", HOTEL_DEFAULT, (value) => ({ ...value, rooms: value.rooms.filter((item) => item.name !== key) }));
      if (what === "holiday") {
        const holiday = (await loadBookingSetup()).holidays.find((item) => item.date === key);
        if (!holiday) throw invalid("That day is not a holiday.");
        // The holidays are one list with Bookings, so the day is taken off there too.
        const off: Fx = { definition: "$day: BookingHoliday_Data!", field: "day: bookingHoliday_upsert(data: $day)", variables: { day: { date: key, name: holiday.name, removed: true } } };
        return put(actor, "hotel", HOTEL_DEFAULT, (value) => ({ ...value, holidays: value.holidays.filter((item) => item !== key) }), [off], `Holiday removed: ${key}, ${holiday.name}`);
      }
      if (what === "counter") return put(actor, "counter", COUNTER_DEFAULT, (value) => ({ ...value, counters: value.counters.filter((item) => item.name !== key) }));
      if (what === "officer") return put(actor, "counter", COUNTER_DEFAULT, (value) => ({ ...value, officers: (value.officers ?? []).filter((item) => item !== key) }));
      throw invalid("Choose a valid setting.");
    }
    default: throw invalid("Choose a valid setting.");
  }
}
