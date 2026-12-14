import { addMonthsToDate, manilaDateOf, parseManilaDateOnly } from "@/shared/lib/dates";
import { calculateAllowances, SHIPPED_ALLOWANCE_TERMS, type AllowanceStretch, type AllowanceTerms, type AllowanceTotals } from "./allowances";

export type PayrollPosition = keyof typeof SHIPPED_ALLOWANCE_TERMS;
export type PayrollProduct = "VIP" | "IGP";

export type PayrollMember = {
  id: string;
  parentId: string | null;
  position: PayrollPosition | "OST" | null;
  /** Manila date-only. Undefined means unknown; null end/suspension means explicitly none. */
  contractStartDate?: string | null;
  appointmentDate?: string | null;
  engagementEndDate?: string | null;
  /** Legacy open-ended suspension, used only when suspensionPeriods is omitted. */
  suspensionDate?: string | null;
  /** Complete history; endDate is inclusive. An empty array means no suspensions. */
  suspensionPeriods?: readonly { startDate: string; endDate: string | null }[];
  overrides?: Partial<Pick<AllowanceTerms, "ba" | "pa" | "pbRateBp">>;
  withholdingReason?: string;
};

export type PayrollSale = {
  id: string;
  product: PayrollProduct;
  /** Original sale date, NOT the threshold crossing date. */
  saleDate?: string | null;
  /** First counted date at the sale's frozen threshold; null if not a current Closed Deal. */
  closedDealDate: string | null;
  tcpCentavos: number;
  sellerMemberId: string | null;
  referrerMemberId: string | null;
  /** Optional evidence of transferred collection management not represented by the current tree or appointment. */
  inheritedMemberIds?: readonly string[];
};

export type PayrollCollection = {
  /** Unique accounting event ID (a receipt and its adjustments have different IDs). */
  id: string;
  saleId: string;
  /** Counted/accounting date, as a Manila date-only or an ISO instant with offset. */
  date: string;
  /** Signed integer centavos. Supply verified cash collections and signed adjustments only, never new credit-transfer receipts. */
  amountCentavos: number;
};

export type PayrollBlocker = { code: string; sourceId: string };

export type PayrollInput = {
  month: string;
  /** Current genealogy, including non-leader sale parties and any vacant nodes. */
  members: readonly PayrollMember[];
  vacancies: readonly { seatMemberId: string; startDate: string; filledOn: string | null }[];
  sales: readonly PayrollSale[];
  collections: readonly PayrollCollection[];
  terms?: Partial<Record<PayrollPosition, AllowanceTerms>>;
  inheritedRateBp?: Partial<Record<PayrollProduct, number>>;
  /** Adapter blockers for source history that could not be loaded or normalized. */
  blockers?: readonly PayrollBlocker[];
};

export type PayrollStretch = AllowanceStretch & {
  ownTcpCentavos: number;
  ownCollectionsCentavos: number;
  assumedCollectionsCentavos: Record<PayrollProduct, number>;
};
export type PayrollEntry = {
  sourceId: string;
  saleId: string;
  product: PayrollProduct;
  date: string;
  stretch: "qualifying" | "extended";
  kind: "closed_deal" | "collection" | "assumed_collection";
  own: boolean;
  /** Original ledger amount. For assumed collections, apply rateBp to the net per product and stretch. */
  amountCentavos: number;
  rateBp: number;
};

export type PayrollLeader = {
  memberId: string;
  position: PayrollPosition;
  terms: AllowanceTerms;
  qualifying: PayrollStretch;
  extended: PayrollStretch;
  entries: PayrollEntry[];
  eligibleDays: string[];
  withholdingReason: string | null;
  blockers: PayrollBlocker[];
  /** Provisional calculation, never payable if any relevant blocker exists. */
  result: AllowanceTotals | null;
};

export type PayrollResult = { month: string; daysInMonth: number; leaders: PayrollLeader[]; blockers: PayrollBlocker[] };

function businessDate(value: string | null | undefined): string | null {
  if (!value) return null;
  if (parseManilaDateOnly(value)) return value.trim();
  if (!/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value) ||
    !parseManilaDateOnly(value.slice(0, 10)) || !Number.isFinite(Date.parse(value))) return null;
  return manilaDateOf(value);
}

const validAmount = (value: number) => Number.isSafeInteger(value) && value >= 0;
const validRate = (value: number) => validAmount(value) && value <= 10_000;
const isLeader = (position: PayrollMember["position"]): position is PayrollPosition =>
  position === "SM" || position === "SSM" || position === "SVD";

function stretchTotals(days: number, entries: readonly PayrollEntry[], rates: Record<PayrollProduct, number>): PayrollStretch {
  let tcp = BigInt(0), ownTcp = BigInt(0), collections = BigInt(0), ownCollections = BigInt(0);
  const assumed = { VIP: BigInt(0), IGP: BigInt(0) };
  for (const entry of entries) {
    const amount = BigInt(entry.amountCentavos);
    if (entry.kind === "closed_deal") {
      tcp += amount;
      if (entry.own) ownTcp += amount;
    } else if (entry.kind === "collection") {
      collections += amount;
      if (entry.own) ownCollections += amount;
    } else assumed[entry.product] += amount;
  }
  const credit = (product: PayrollProduct) => {
    const scaled = assumed[product] * BigInt(rates[product]);
    // Match the allowance calculator's ties-to-even rounding, after netting each product.
    const unit = BigInt(10_000), magnitude = scaled < 0 ? -scaled : scaled;
    const quotient = magnitude / unit, remainder = (magnitude % unit) * BigInt(2);
    const rounded = quotient + BigInt(remainder > unit || (remainder === unit && quotient % BigInt(2) !== BigInt(0)) ? 1 : 0);
    return scaled < 0 ? -rounded : rounded;
  };
  return { days, teamTcpCentavos: Number(tcp), ownTcpCentavos: Number(ownTcp), collectionsCentavos: Number(collections),
    ownCollectionsCentavos: Number(ownCollections), assumedCreditCentavos: Number(credit("VIP") + credit("IGP")),
    assumedCollectionsCentavos: { VIP: Number(assumed.VIP), IGP: Number(assumed.IGP) } };
}

export function calculatePayroll(input: PayrollInput): PayrollResult {
  const { month } = input;
  const first = businessDate(`${month}-01`);
  if (!first || !/^\d{4}-\d{2}$/.test(month)) throw new Error("Enter a valid payroll month.");
  const { year, month: monthNumber } = parseManilaDateOnly(first)!;
  const daysInMonth = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const dates = Array.from({ length: daysInMonth }, (_, day) => `${month}-${String(day + 1).padStart(2, "0")}`);
  const inMonth = (date: string | null): date is string => date !== null && date.startsWith(`${month}-`);
  const blockers = [...(input.blockers ?? [])];
  const block = (code: string, sourceId: string) => blockers.push({ code, sourceId });
  const rates = { VIP: 4_000, IGP: 2_000, ...input.inheritedRateBp };
  for (const product of ["VIP", "IGP"] as const) {
    if (!validRate(rates[product])) {
      block("invalid_inherited_rate", product);
      rates[product] = 0;
    }
  }

  const members = new Map<string, PayrollMember>();
  for (const member of input.members) {
    if (members.has(member.id)) block("duplicate_member", member.id);
    else members.set(member.id, member);
  }
  const vacancies = input.vacancies.flatMap((vacancy) => {
    const start = businessDate(vacancy.startDate), filled = businessDate(vacancy.filledOn);
    if (!members.has(vacancy.seatMemberId) || !start || (vacancy.filledOn !== null && (!filled || filled < start))) {
      block("invalid_vacancy", vacancy.seatMemberId);
      return [];
    }
    return [{ ...vacancy, start, filled }];
  });
  const vacant = (id: string, date: string) => vacancies.some(({ seatMemberId, start, filled }) =>
    id === seatMemberId && start <= date && (filled === null || date < filled));

  const sales = new Map<string, PayrollSale>();
  for (const sale of input.sales) {
    if (sales.has(sale.id)) block("duplicate_sale", sale.id);
    else sales.set(sale.id, sale);
  }
  const receipts = new Map<string, { entry: PayrollCollection; date: string }[]>();
  const seenReceipts = new Set<string>();
  for (const entry of input.collections) {
    const date = businessDate(entry.date);
    if (!date) block("invalid_collection_date", entry.id);
    else if (inMonth(date)) {
      if (seenReceipts.has(entry.id)) block("duplicate_collection", entry.id);
      else if (!Number.isSafeInteger(entry.amountCentavos)) block("invalid_collection_amount", entry.id);
      else if (!sales.has(entry.saleId)) block("missing_sale", entry.id);
      else {
        const list = receipts.get(entry.saleId) ?? [];
        list.push({ entry, date });
        receipts.set(entry.saleId, list);
      }
      seenReceipts.add(entry.id);
    }
  }

  const sources = [...sales.values()].flatMap((sale) => {
    const closed = businessDate(sale.closedDealDate), collections = receipts.get(sale.id) ?? [];
    if (sale.closedDealDate !== null && !closed) block("invalid_closed_date", sale.id);
    if (!inMonth(closed) && collections.length === 0) return [];
    const originated = businessDate(sale.saleDate);
    if (!originated) {
      block("missing_sale_date", sale.id);
      return [];
    }
    if (!validAmount(sale.tcpCentavos) || sale.tcpCentavos === 0) {
      block("invalid_tcp", sale.id);
      return [];
    }
    const parties = [...new Set([sale.sellerMemberId, sale.referrerMemberId].filter((id): id is string => id !== null))];
    if (parties.length === 0 && !sale.inheritedMemberIds?.length) block("missing_sale_parties", sale.id);
    for (const id of sale.inheritedMemberIds ?? []) if (!isLeader(members.get(id)?.position ?? null)) block("invalid_inherited_member", id);
    const paths = parties.map((id) => {
      const path = new Set<string>();
      let next: string | null = id;
      while (next !== null) {
        const member: PayrollMember | undefined = members.get(next);
        if (!member || path.has(next)) {
          block(member ? "genealogy_cycle" : "missing_genealogy_member", next);
          break;
        }
        path.add(next);
        next = member.parentId;
      }
      return [...path];
    });
    return [{ sale, originated, closed, paths, collections }];
  });

  const leaders = [...members.values()].flatMap((member): PayrollLeader[] => {
    if (!isLeader(member.position)) return [];
    const local: PayrollBlocker[] = [];
    const flag = (code: string) => local.push({ code, sourceId: member.id });
    const start = businessDate(member.contractStartDate), appointed = businessDate(member.appointmentDate);
    const end = businessDate(member.engagementEndDate);
    if (!start) flag("missing_contract_start");
    if (!appointed) flag("missing_appointment");
    if (member.engagementEndDate !== null && !end) flag("unknown_engagement_end");
    const legacySuspension = businessDate(member.suspensionDate);
    if (member.suspensionPeriods === undefined && member.suspensionDate !== null && !legacySuspension) flag("unknown_suspension");
    const periods = (member.suspensionPeriods ?? (legacySuspension ? [{ startDate: legacySuspension, endDate: null }] : [])).flatMap((period) => {
      const from = businessDate(period.startDate), to = businessDate(period.endDate);
      if (!from || (period.endDate !== null && (!to || to < from))) {
        flag("invalid_suspension_period");
        return [];
      }
      return [{ from, to }];
    });
    const terms = { ...(input.terms?.[member.position] ?? SHIPPED_ALLOWANCE_TERMS[member.position]), ...member.overrides };
    if (!Object.values(terms).every(validAmount) || !validRate(terms.pbRateBp)) flag("invalid_terms");
    const qpEnd = start && addMonthsToDate(start, 1);
    const stretchFor = (date: string) => qpEnd && date < qpEnd ? "qualifying" as const : "extended" as const;
    const eligibleDays = dates.filter((date) => start && appointed && date >= start && date >= appointed &&
      (!end || date <= end) && !periods.some(({ from, to }) => date >= from && (!to || date <= to)) && !vacant(member.id, date));
    const eligible = new Set(eligibleDays);
    const entries: PayrollEntry[] = [];
    for (const { sale, originated, closed, paths, collections } of sources) {
      const matching = paths.filter((path) => path.includes(member.id));
      const explicitlyInherited = sale.inheritedMemberIds?.includes(member.id);
      if (matching.length === 0 && !explicitlyInherited) continue;
      const own = matching.some((path) => path[0] === member.id);
      const inWindow = Boolean(start && appointed && originated >= start && originated >= appointed);
      const record = (sourceId: string, date: string, amountCentavos: number, kind: PayrollEntry["kind"], rateBp: number) => {
        entries.push({ sourceId, saleId: sale.id, product: sale.product, date, stretch: stretchFor(date), kind, own, amountCentavos, rateBp });
      };
      if (inMonth(closed) && eligible.has(closed) && inWindow && matching.length > 0 && !explicitlyInherited) {
        record(sale.id, closed, sale.tcpCentavos, "closed_deal", 10_000);
      }
      for (const { entry, date } of collections) {
        if (!eligible.has(date)) continue;
        // A departed originator's old account rolls to the first occupied parent, not every higher leader's window.
        const rolledUp = matching.length > 0 && matching.every((path) => {
          const origin = members.get(path[0]);
          const departed = businessDate(origin?.engagementEndDate);
          return path[0] !== member.id && (vacant(path[0], date) || (departed && originated <= departed && date > departed)) &&
            path.slice(1).find((id) => !vacant(id, date)) === member.id;
        });
        const assumed = !inWindow || explicitlyInherited || rolledUp;
        record(entry.id, date, entry.amountCentavos, assumed ? "assumed_collection" : "collection", assumed ? rates[sale.product] : 10_000);
      }
    }
    const qualifying = stretchTotals(eligibleDays.filter((date) => stretchFor(date) === "qualifying").length,
      entries.filter((entry) => entry.stretch === "qualifying"), rates);
    const extended = stretchTotals(eligibleDays.length - qualifying.days, entries.filter((entry) => entry.stretch === "extended"), rates);
    const stretches = [qualifying, extended];
    if (stretches.some(({ assumedCollectionsCentavos, ...totals }) =>
      [...Object.values(totals), ...Object.values(assumedCollectionsCentavos)].some((amount) => !Number.isSafeInteger(amount)))) flag("amount_out_of_range");
    if (stretches.some((stretch) => stretch.collectionsCentavos < 0 || stretch.ownCollectionsCentavos < 0 ||
      Object.values(stretch.assumedCollectionsCentavos).some((amount) => amount < 0))) flag("negative_net_collections");
    const withholdingReason = member.withholdingReason?.trim() || null;
    let result: AllowanceTotals | null = null;
    if (!blockers.length && !local.length) {
      try {
        result = calculateAllowances({ daysInMonth, terms, qualifying: {
          days: qualifying.days, teamTcpCentavos: qualifying.teamTcpCentavos, collectionsCentavos: qualifying.collectionsCentavos,
          assumedCreditCentavos: qualifying.assumedCreditCentavos,
        }, extended: { days: extended.days, teamTcpCentavos: extended.teamTcpCentavos, collectionsCentavos: extended.collectionsCentavos,
          assumedCreditCentavos: extended.assumedCreditCentavos }, withholdBa: Boolean(withholdingReason) });
      } catch {
        flag("unsupported_allowance_amount");
      }
    }
    return [{ memberId: member.id, position: member.position, terms, qualifying, extended, entries, eligibleDays,
      withholdingReason, blockers: local, result }];
  });
  return { month, daysInMonth, leaders, blockers };
}
