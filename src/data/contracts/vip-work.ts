export const VIP_AREAS = ["stays", "messages", "entrance", "counter", "cases", "reports", "settings"] as const;
export type VipArea = (typeof VIP_AREAS)[number];

/** Ad blockers drop addresses with "counter" in them, so the API calls that area "outlet". */
export const vipAreaPath = (area: VipArea) => (area === "counter" ? "outlet" : area);
export const vipAreaFromPath = (path: string | undefined) => VIP_AREAS.find((area) => vipAreaPath(area) === path);

export type VipField = {
  name: string;
  label: string;
  type: "text" | "number" | "date" | "textarea" | "checkbox" | "select" | "file";
  required?: boolean;
  options?: { value: string; label: string }[];
  initial?: string;
  placeholder?: string;
  /** The card can also be found by scanning its QR code. */
  scan?: boolean;
};

/** A form the server offers; the screen only draws it and sends the values back. */
export type VipForm = { key: string; label: string; description?: string; danger?: boolean; fields: VipField[] };

/** The printed entrance slip, as data. */
export type EntranceTicket = { slip: string; date: string; time: string; name: string; vipNumber: string; level: string; holders: number; companions: number; feeCentavos: number; departure?: string; originalSlip?: string };

export type VipRow = {
  id: string;
  title: string;
  kind: string;
  date: string;
  status: string;
  summary: string;
  details: { label: string; value: string; qr?: boolean }[];
  actions: VipForm[];
  /** Plain text of a numbered slip that staff can print. */
  slip?: string;
  ticket?: EntranceTicket;
};

/** One card as the entrance desk needs it; `problem` says why it cannot be used today. */
export type EntranceCard = {
  membershipId: string; name: string; level: string; vipNumber: string;
  holders: { name: string; born: string | null }[];
  validUntil: string | null; problem: string | null; discountPercent: number;
  /** The overnight visit a free re-entry would be recorded against. */
  stay?: { until: string; holders: number; companions: number };
};
/** What the app already knows about a day that is still open. Cash is left out, so it is counted for real. */
export type EntranceDay = { date: string; tickets: number; cardCentavos: number; ewalletCentavos: number; unpaid: { slip: string; name: string; feeCentavos: number }[] };
/** `feeCentavos` is today's full fee per person, or null until it is set. `today` is the server's Manila date. `days` are the open days, oldest first, for supervisors. */
export type EntranceDesk = { today: string; feeCentavos: number | null; cards: EntranceCard[]; days: EntranceDay[] };

/** VIP Settings as data; the screen lays them out one group at a time. `today` is the server's Manila date. */
export type VipSettings = {
  today: string;
  rooms: { name: string; priceCentavos: number; from: string; units?: number }[];
  holidays: { date: string; name: string }[];
  cancelDays: number;
  fees: { weekdayCentavos: number; weekendCentavos: number; from: string }[];
  /** `hotelDesk`: the counter may take Stay Points, which pay for rooms only. */
  counters: { name: string; hasOfficer: boolean; hotelDesk?: boolean }[];
  officers: string[];
  limits: { visitsPerMonth: number; companionsPerVisit: number; minutesBetween: number; repeatsSameCashier: number };
  /** How the cashier system writes dates in its files. */
  posDateFormat: string;
};

export type VipView = { enabled: boolean; notice?: string; forms: VipForm[]; rows: VipRow[]; desk?: EntranceDesk; settings?: VipSettings };

export type VipActionInput = { action: string; id: string | null; values: Record<string, string> };

export type VipActionResult = { message: string; slip?: string; file?: { name: string; content: string }; card?: string; ticket?: EntranceTicket; expected?: { cashCentavos: number } };
