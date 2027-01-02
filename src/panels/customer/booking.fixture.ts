import type { MemberBookings } from "@/modules/booking/types";

/** Both places open, points for weekdays and weekends, one stay, one table and one wait. Tests change only what they check. */
export function sampleBookings(change: Partial<MemberBookings> = {}): MemberBookings {
  const venue = { open: true, closedDates: [], closedWeekdays: [], cutoffHours: 48, checkInTime: "14:00", tableTimes: [] as string[] };
  return {
    blocked: null,
    window: { from: "2027-06-02", to: "2027-07-01", lastDay: "2027-07-01" },
    venues: [
      { ...venue, key: "hotel", kind: "rooms", name: "AFhomes Smart Wellness Hotel" },
      { ...venue, key: "alm", kind: "tables", name: "ALM Japanese Restaurant", closedWeekdays: [1], tableTimes: ["12:00", "18:00"] },
    ],
    rooms: [{ key: "hotel-standard", venueKey: "hotel", name: "Standard Room", maxGuests: 3, prices: [{ priceCentavos: 300_000, from: "2027-01-01" }], fullNights: ["2027-06-20"] }],
    discountPercent: 0,
    holidays: [{ date: "2027-06-12", name: "Independence Day" }],
    points: { weekday: 20000, weekend: 5000, firstStay: false },
    firstStayNeedsCentavos: null,
    stays: [{
      id: "s1", reference: "RDM-20270601-0001", venueKey: "hotel", roomKey: "hotel-standard", roomName: "Standard Room", checkIn: "2027-06-15", checkOut: "2027-06-16", guests: 2, note: null, nights: [],
      weekdayPoints: 1000, weekendPoints: 0, moneyNights: 0, moneyCentavos: 0, provisional: false, status: "confirmed", cutoffAt: "2027-06-13T06:00:00.000Z", createdAt: "2027-06-01T00:00:00Z",
      moneyPaid: false, endedByStaff: false, cancel: "free",
    }],
    tables: [{ id: "t1", reference: "RSV-20270601-0001", venueKey: "alm", date: "2027-06-10", time: "18:00", people: 4, occasion: null, note: null, status: "requested", createdAt: "2027-06-01T00:00:00Z", canCancel: true }],
    waits: [{ id: "w1", roomKey: "hotel-standard", roomName: "Standard Room", venueKey: "hotel", date: "2027-06-20", status: "waiting", offeredUntil: null }],
    ...change,
  };
}
