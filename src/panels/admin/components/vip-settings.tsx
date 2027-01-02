"use client";

import { useState } from "react";
import { BedDouble, CalendarDays, CalendarX, FileText, ChevronLeft, ChevronRight, CreditCard, DoorOpen, Hotel, Pencil, Plus, Store, Ticket, Trash2, TriangleAlert, UserRound, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { useVipAct } from "@/data/business-queries";
import type { VipActionInput, VipField, VipSettings } from "@/data/contracts/vip-work";
import { ConfirmDialog } from "@/shared/components/modern/confirm-dialog";
import { FormDialog } from "@/shared/components/modern/form-dialog";
import { POS_DATE_FORMATS } from "@/modules/stay-points/pos-csv";
import { CheckboxField, SelectField, TextField } from "@/shared/forms/modern";
import { StandardDateField } from "@/shared/forms/modern/date-field";
import { formatDate } from "@/shared/lib/format-date";
import { centavosToInputText, formatPeso } from "@/shared/lib/money";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";

const PAGE = 6;
type Kind = "rooms" | "holidays" | "cancel" | "fees" | "counters" | "officers" | "limits" | "pos";
type Edit = { action: string; title: string; description?: string; fields: VipField[]; values: Record<string, string> };
type Removal = { what: "room" | "holiday" | "counter" | "officer"; key: string; label: string };
type Row = { key: string; name: string; note?: string; value?: string; edit?: Edit; remove?: Removal };

const KINDS: Record<Kind, { title: string; help: string; icon: LucideIcon; search?: string }> = {
  rooms: { title: "Room Prices", help: "The price a night, today.", icon: BedDouble, search: "Search a room" },
  holidays: { title: "Holidays", help: "These days use the weekend price.", icon: CalendarDays, search: "Search a date" },
  cancel: { title: "Free Cancellation", help: "How late a guest can cancel and keep their points.", icon: CalendarX },
  fees: { title: "Entrance Fees", help: "What each companion pays, before the card discount.", icon: Ticket },
  counters: { title: "Counters", help: "Places where members use their card.", icon: Store, search: "Search a counter" },
  officers: { title: "VIP Officers", help: "Names as printed by the cashier system.", icon: UserRound, search: "Search a name" },
  limits: { title: "Unusual Use Limits", help: "The app flags a card that goes over these.", icon: TriangleAlert },
  pos: { title: "Cashier File Dates", help: "How the cashier system writes dates in its files.", icon: FileText },
};
const GROUPS: { title: string; icon: LucideIcon; kinds: Kind[] }[] = [
  { title: "Hotel", icon: Hotel, kinds: ["rooms", "holidays", "cancel"] },
  { title: "Entrance", icon: DoorOpen, kinds: ["fees"] },
  { title: "Counter And Card Use", icon: CreditCard, kinds: ["counters", "officers", "limits", "pos"] },
];

const many = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
/** The price in force today, and the next one that is coming. */
function timeline<T extends { from: string }>(items: T[], today: string) {
  const sorted = [...items].sort((a, b) => a.from.localeCompare(b.from));
  return { now: sorted.filter((item) => item.from <= today).at(-1), next: sorted.find((item) => item.from > today) };
}
const field = (name: string, label: string, type: VipField["type"] = "text", placeholder?: string): VipField => ({ name, label, type, required: type !== "checkbox", placeholder });

/** VIP Settings: a short list first, then one setting at a time. */
export function VipSettingsPanel({ settings }: { settings: VipSettings }) {
  const action = useVipAct("settings");
  const [kind, setKind] = useState<Kind | null>(null);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [removal, setRemoval] = useState<Removal | null>(null);
  const [error, setError] = useState<string>();
  const { today } = settings;

  const open = (next: Kind | null) => { setKind(next); setQuery(""); setPage(0); };
  const start = (next: Edit) => { setError(undefined); setEdit(next); };

  const roomNames = [...new Set(settings.rooms.map((item) => item.name))].sort((a, b) => a.localeCompare(b));
  const fees = timeline(settings.fees, today);
  const fee = fees.now ?? fees.next;
  const limits = settings.limits;

  const addRoom: Edit = { action: "room", title: "Add Room", values: { units: "1", from: today }, fields: [field("name", "Room Name", "text", "Deluxe Suite"), field("units", "Number Of Rooms", "number"), field("price", "Price Per Night", "number"), field("from", "Starts On", "date")] };
  const changeFees: Edit = { action: "fees", title: "Change Fees", description: "The old fees are used until the new ones start.", values: { weekday: centavosToInputText(fee?.weekdayCentavos), weekend: centavosToInputText(fee?.weekendCentavos), from: today }, fields: [field("weekday", "Weekday", "number"), field("weekend", "Weekend And Holiday", "number"), field("from", "Starts On", "date")] };
  const counterFields = [field("name", "Counter Name", "text", "Front Desk"), field("hasOfficer", "This counter has a VIP Officer", "checkbox"), field("hotelDesk", "Hotel or resort front desk: may take Stay Points for rooms", "checkbox")];
  const officerFields = [field("name", "Officer Name")];
  const limitFields = [field("visitsPerMonth", "Visits A Month", "number"), field("companionsPerVisit", "Companions A Visit", "number"), field("minutesBetween", "Minutes Between Two Counters", "number"), field("repeatsSameCashier", "Slips With The Same Cashier", "number")];

  const main: Record<Kind, { label: string; icon: LucideIcon; edit: Edit }> = {
    rooms: { label: "Add Room", icon: Plus, edit: addRoom },
    holidays: { label: "Add Holiday", icon: Plus, edit: { action: "holiday", title: "Add Holiday", values: {}, fields: [field("date", "Date", "date")] } },
    cancel: { label: "Edit Days", icon: Pencil, edit: { action: "cutoff", title: "Free Cancellation", values: { days: String(settings.cancelDays) }, fields: [field("days", "Days Before Check-in", "number")] } },
    fees: { label: "Change Fees", icon: Pencil, edit: changeFees },
    counters: { label: "Add Counter", icon: Plus, edit: { action: "counter", title: "Add Counter", values: {}, fields: counterFields } },
    officers: { label: "Add Officer", icon: Plus, edit: { action: "officer", title: "Add Officer", values: {}, fields: officerFields } },
    limits: { label: "Edit Limits", icon: Pencil, edit: { action: "limits", title: "Edit Limits", values: Object.fromEntries(Object.entries(limits).map(([key, value]) => [key, String(value)])), fields: limitFields } },
    pos: { label: "Change Format", icon: Pencil, edit: { action: "pos", title: "Cashier File Dates", description: "YYYY-MM-DD is always read.", values: { format: settings.posDateFormat }, fields: [{ ...field("format", "Date Format", "select"), options: POS_DATE_FORMATS.map((value) => ({ value, label: value })) }] } },
  };

  const rowsOf: Record<Kind, () => Row[]> = {
    rooms: () => roomNames.map((name) => {
      const prices = settings.rooms.filter((item) => item.name === name);
      const { now, next } = timeline(prices, today);
      const shown = now ?? next!;
      const units = prices.at(-1)?.units;
      return {
        key: name, name,
        note: [units ? many(units, "room") : "", next ? `${formatPeso(next.priceCentavos)} starting ${formatDate(next.from)}` : ""].filter(Boolean).join(" · "),
        value: now ? formatPeso(shown.priceCentavos) : "",
        edit: { action: "room", title: `${name} Price`, description: "The old price is used until the new one starts.", values: { name, units: String(units ?? 1), price: centavosToInputText(shown.priceCentavos), from: today }, fields: [field("price", "Price Per Night", "number"), field("units", "Number Of Rooms", "number"), field("from", "Starts On", "date")] },
        remove: { what: "room", key: name, label: name },
      };
    }),
    holidays: () => [...settings.holidays].sort((a, b) => a.date.localeCompare(b.date)).map(({ date, name }) => ({ key: date, name: formatDate(date), note: name, remove: { what: "holiday", key: date, label: name ? `${name}, ${formatDate(date)}` : formatDate(date) } })),
    cancel: () => [{ key: "cancel", name: "Free Until", value: `${many(settings.cancelDays, "day")} before check-in` }],
    fees: () => (fee ? ([["Weekday", "weekdayCentavos"], ["Weekend And Holiday", "weekendCentavos"]] as const).map(([name, key]) => ({
      key, name,
      note: fees.next && fees.next !== fee ? `${formatPeso(fees.next[key])} starting ${formatDate(fees.next.from)}` : `${fee.from > today ? "Starts" : "Since"} ${formatDate(fee.from)}`,
      value: formatPeso(fee[key]),
    })) : []),
    counters: () => settings.counters.map((item) => ({ key: item.name, name: item.name, note: [item.hasOfficer ? "Has a VIP Officer" : "No VIP Officer", item.hotelDesk ? "Takes Stay Points" : ""].filter(Boolean).join(" · "), edit: { action: "counter", title: "Edit Counter", values: { previous: item.name, name: item.name, hasOfficer: item.hasOfficer ? "true" : "", hotelDesk: item.hotelDesk ? "true" : "" }, fields: counterFields }, remove: { what: "counter", key: item.name, label: item.name } })),
    officers: () => settings.officers.map((name) => ({ key: name, name, edit: { action: "officer", title: "Edit Officer", values: { previous: name, name }, fields: officerFields }, remove: { what: "officer", key: name, label: name } })),
    limits: () => ([["Visits A Month", String(limits.visitsPerMonth)], ["Companions A Visit", String(limits.companionsPerVisit)], ["Minutes Between Two Counters", `${limits.minutesBetween} min`], ["Slips With The Same Cashier", String(limits.repeatsSameCashier)]] as const).map(([name, value]) => ({ key: name, name, value })),
    pos: () => [{ key: "pos", name: "Date Format", value: settings.posDateFormat }],
  };

  const summary: Record<Kind, string> = {
    rooms: many(roomNames.length, "room"), holidays: many(settings.holidays.length, "day"), cancel: `${many(settings.cancelDays, "day")} before`,
    fees: fee ? `${formatPeso(fee.weekdayCentavos)} and ${formatPeso(fee.weekendCentavos)}` : "Not set",
    counters: many(settings.counters.length, "counter"), officers: many(settings.officers.length, "officer"), limits: "4 limits", pos: settings.posDateFormat,
  };

  const send = async (input: VipActionInput) => {
    setError(undefined);
    try {
      const result = await action.mutateAsync(input);
      toast.success(result.message);
      setEdit(null);
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : "Could not save.";
      if (input.action === "remove") toast.error(message);
      else setError(message);
    }
  };
  const set = (name: string) => (value: string) => setEdit((current) => (current ? { ...current, values: { ...current.values, [name]: value } } : current));

  const found = kind ? rowsOf[kind]().filter((row) => row.name.toLowerCase().includes(query.trim().toLowerCase())) : [];
  const pages = Math.max(1, Math.ceil(found.length / PAGE));
  const at = Math.min(page, pages - 1);
  const Main = kind ? main[kind].icon : Plus;

  return (
    <div className="vip-settings tw:mx-auto tw:flex tw:w-full tw:max-w-3xl tw:flex-col tw:gap-5">
      {!kind ? (
        <>
          <div>
            <h2 className="tw:m-0 tw:text-2xl tw:font-bold">VIP Settings</h2>
            <p className="tw:m-0 tw:text-muted-foreground">Choose what you want to change.</p>
          </div>
          {GROUPS.map((group) => (
            <section key={group.title} aria-label={group.title} className="vip-settings__group tw:flex tw:flex-col tw:gap-2">
              <h3 className="tw:m-0 tw:flex tw:items-center tw:gap-2 tw:text-base tw:font-semibold tw:text-muted-foreground"><group.icon aria-hidden="true" className="tw:size-5" />{group.title}</h3>
              <div className="tw:divide-y tw:divide-border tw:overflow-hidden tw:rounded-2xl tw:border tw:border-border tw:bg-card">
                {group.kinds.map((item) => {
                  const Icon = KINDS[item].icon;
                  return (
                    <Button key={item} type="button" variant="ghost" className="tw:h-auto tw:min-h-16 tw:w-full tw:justify-start tw:gap-4 tw:rounded-none tw:px-5 tw:py-3 tw:text-left tw:normal-case tw:whitespace-normal" onClick={() => open(item)}>
                      <span aria-hidden="true" className="tw:grid tw:size-11 tw:shrink-0 tw:place-items-center tw:rounded-xl tw:bg-primary/10 tw:text-primary"><Icon className="tw:size-5" /></span>
                      <span className="tw:flex-1 tw:text-lg tw:font-semibold">{KINDS[item].title}</span>
                      <span className="tw:text-right tw:text-sm tw:font-normal tw:text-muted-foreground">{summary[item]}</span>
                      <ChevronRight aria-hidden="true" />
                    </Button>
                  );
                })}
              </div>
            </section>
          ))}
        </>
      ) : (
        <>
          <Button type="button" variant="link" className="tw:self-start tw:px-0" onClick={() => open(null)}><ChevronLeft aria-hidden="true" />All Settings</Button>
          <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-3">
            <div>
              <h2 className="tw:m-0 tw:text-2xl tw:font-bold">{KINDS[kind].title}</h2>
              <p className="tw:m-0 tw:text-muted-foreground">{KINDS[kind].help}</p>
            </div>
            <Button type="button" size="lg" onClick={() => start(main[kind].edit)}><Main aria-hidden="true" />{main[kind].label}</Button>
          </div>
          {KINDS[kind].search && rowsOf[kind]().length > PAGE ? <Input type="search" aria-label="Search" placeholder={KINDS[kind].search} value={query} onChange={(event) => { setQuery(event.target.value); setPage(0); }} /> : null}
          <div className="vip-settings__list tw:overflow-hidden tw:rounded-2xl tw:border tw:border-border tw:bg-card">
            <ul className="tw:m-0 tw:list-none tw:divide-y tw:divide-border tw:p-0">
              {found.slice(at * PAGE, at * PAGE + PAGE).map((row) => (
                <li key={row.key} className="tw:flex tw:min-h-16 tw:items-center tw:gap-4 tw:px-5 tw:py-3">
                  <div className="tw:min-w-0 tw:flex-1">
                    <div className="tw:font-semibold tw:wrap-anywhere">{row.name}</div>
                    {row.note ? <div className="tw:text-sm tw:text-muted-foreground">{row.note}</div> : null}
                  </div>
                  {row.value ? <div className="tw:text-right tw:font-bold tw:tabular-nums">{row.value}</div> : null}
                  {row.edit || row.remove ? (
                    <div className="tw:flex tw:w-24 tw:shrink-0 tw:justify-end tw:gap-2">
                      {row.edit ? <Button type="button" variant="outline" size="icon-lg" aria-label={`Edit ${row.name}`} onClick={() => start(row.edit!)}><Pencil aria-hidden="true" /></Button> : null}
                      {row.remove ? <Button type="button" variant="rose" size="icon-lg" aria-label={`Remove ${row.name}`} onClick={() => setRemoval(row.remove!)}><Trash2 aria-hidden="true" /></Button> : null}
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
            {found.length ? null : <p className="tw:m-0 tw:p-8 tw:text-center tw:text-muted-foreground">{query ? "Nothing found." : "Nothing added yet."}</p>}
            {pages > 1 ? (
              <div className="tw:flex tw:items-center tw:justify-between tw:border-t tw:border-border tw:px-5 tw:py-3">
                <span className="tw:text-muted-foreground">Page {at + 1} of {pages}</span>
                <span className="tw:flex tw:gap-2">
                  <Button type="button" variant="outline" size="icon-lg" aria-label="Previous page" disabled={at === 0} onClick={() => setPage(at - 1)}><ChevronLeft aria-hidden="true" /></Button>
                  <Button type="button" variant="outline" size="icon-lg" aria-label="Next page" disabled={at === pages - 1} onClick={() => setPage(at + 1)}><ChevronRight aria-hidden="true" /></Button>
                </span>
              </div>
            ) : null}
          </div>
        </>
      )}
      {edit ? (
        <FormDialog open title={edit.title} description={edit.description} submitText="Save" pending={action.isPending} error={error}
          onClose={() => setEdit(null)} onSubmit={() => void send({ action: edit.action, id: null, values: edit.values })}>
          {edit.fields.map((item) => {
            const props = { label: item.label, required: item.required, value: edit.values[item.name] ?? "", onChange: set(item.name) };
            if (item.type === "select") return <SelectField key={item.name} {...props} options={item.options ?? []} />;
            if (item.type === "date") return <StandardDateField key={item.name} {...props} />;
            if (item.type === "checkbox") return <CheckboxField key={item.name} label={item.label} checked={edit.values[item.name] === "true"} onChange={(checked) => set(item.name)(checked ? "true" : "")} />;
            return <TextField key={item.name} {...props} placeholder={item.placeholder} inputMode={item.type === "number" ? "decimal" : undefined} />;
          })}
        </FormDialog>
      ) : null}
      <ConfirmDialog open={removal !== null} danger title={`Remove ${removal?.label ?? ""}?`} description="Saved bookings and visits stay the same." confirmText="Remove"
        onClose={() => setRemoval(null)} onConfirm={() => { const gone = removal; setRemoval(null); if (gone) void send({ action: "remove", id: null, values: { what: gone.what, key: gone.key } }); }} />
    </div>
  );
}
