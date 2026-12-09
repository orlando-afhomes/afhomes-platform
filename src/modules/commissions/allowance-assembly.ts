import { approvedCollectionMilestone, periodCollections } from "@/modules/finance/rules";
import type { Payment } from "@/modules/finance/types";
import type { IgpSale } from "@/modules/igp/types";
import type { OrgMember } from "@/modules/organization/types";
import type { Sale } from "@/modules/sales/types";
import { VIP_CLOSED_DEAL_THRESHOLD_BP } from "@/modules/sales/rules";
import { isSeatVacantOn, type SeatVacancy } from "@/modules/sales-network/vacancy";
import { addDaysToDate, addMonthsToDate } from "@/shared/lib/dates";

/**
 * Assembly of BA, PA and PB review inputs from a month's business data
 * (doc 08 section 15; F8.6). The assembled month figures feed the allowance
 * review form; the existing `calculateAllowances` builder still computes the
 * allowances and the saved review keeps the company-spreadsheet comparison.
 *
 * Faithful readings applied here, each quoted from doc 08:
 * - A sale counts only once it is a Closed Deal: VIP at 25% collected, IGP at
 *   10%, each at the threshold frozen on the sale (section 15.2).
 * - A sale counts in a leader's own figures when the leader is its seller or
 *   its referrer, and in Team Closed Deal TCP once for every leader strictly
 *   above either of them (OCT I1). The team rule runs on both legs, so a sale
 *   a leader closed can still appear in their team figure through the
 *   referrer leg; each sale counts once per leader.
 * - Team credit follows the current upline chain when the month is built
 *   (AUG R23, OCT I4); a vacant seat earns nothing and its downline rolls up
 *   to the next active level (AUG R1).
 * - Collections are verified receipts on those Closed Deal sales, counted in
 *   the month by accounting date.
 *
 * The month is split into the Qualifying and Extended stretches (AUG R11) at
 * the leader's service contract start date: the Qualifying Period is the start
 * date to one month later, less a day (IST service contracts v2.4; allowance
 * workbook RevE, R18). Days before the start date belong to neither stretch.
 * Without a start date the whole month is the Extended stretch, which never
 * pays BA without its production test, and the row says so.
 *
 * Genuinely undecided inputs the platform holds no source records for, so the
 * reviewer still supplies them and they are listed on every assembled row:
 * assumed collection credit (VIP 40%, IGP 20%;
 * no inherited-account records exist), the appointment-to-post filter
 * (OCT I2; members carry no appointment dates), the in-window test (OCT I3;
 * no window definition is on record), and engagement-end or suspension dates
 * (section 15.5, OCT I9; members carry only a current status).
 */

export type AllowanceAssemblyData = {
  members: readonly OrgMember[];
  vacancies: readonly SeatVacancy[];
  /** VIP sales. Closed Deal is tested at the threshold frozen on each sale. */
  sales: readonly Sale[];
  /** IGP sales. A set closedDealDate is the Closed Deal (10% at the frozen threshold). */
  igpSales: readonly IgpSale[];
  /** Both VIP payments (contractId = contract) and IGP payments (contractId = sale). */
  payments: readonly Payment[];
};

/** One stretch of the month (Qualifying or Extended) with the figures the allowance tests use. */
export type StretchFigures = {
  /** Days in the stretch when the seat was not vacant. */
  days: number;
  teamTcpCentavos: number;
  teamCollectionsCentavos: number;
};

export type LeaderAllowanceAssembly = {
  memberId: string;
  memberName: string;
  position: "SM" | "SSM" | "SVD";
  /** The service contract start date the split used. Null: none on record, so the whole month is Extended. */
  contractStartDate: string | null;
  qualifying: StretchFigures;
  extended: StretchFigures;
  /** Days in the month the seat was not vacant. A wholly vacant seat earns nothing (doc 08 section 15.2). */
  eligibleDays: number;
  vacantWholeMonth: boolean;
  /** Closed Deal TCP and month collections on sales the leader closed or referred (OCT I1, own figures). */
  ownTcpCentavos: number;
  ownCollectionsCentavos: number;
  /** Closed Deal TCP and month collections for every leader strictly above the seller or referrer (OCT I1). */
  teamTcpCentavos: number;
  teamCollectionsCentavos: number;
  /** Always zero: assumed credit has no source records, so the reviewer enters it. */
  assumedCreditCentavos: number;
  /** Rule inputs the reviewer must still supply or confirm, with the reason. */
  unapplied: string[];
};

export type AllowanceAssembly = {
  month: string;
  daysInMonth: number;
  leaders: LeaderAllowanceAssembly[];
};

const MONTH_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/;

const NO_START_DATE =
  "No service contract start date is on record, so the whole month is in the Extended Period. Record the start date to split the Qualifying and Extended Periods.";

const UNAPPLIED_ALL = [
  "Enter assumed collection credit (VIP 40%, IGP 20% on inherited or rolled-up accounts): no inherited-account records exist.",
  "Confirm the appointment-to-post filter (OCT I2): members carry no appointment dates.",
  "Confirm engagement-end and suspension limits (doc 08 section 15.5): members carry only a current status.",
];

type CountedSale = {
  tcpCentavos: number;
  parties: string[];
  collectionsCentavos: number;
  /** The Closed Deal date (VIP: the date the threshold was reached; IGP: its Closed Deal date). */
  closedDate: string;
  payments: readonly Payment[];
};

type DateRange = { from: string; to: string };

/** The Qualifying and Extended ranges inside the month for a start date. A null range means that stretch has no days. */
function stretchRanges(startDate: string | null, from: string, monthEnd: string): { qualifying: DateRange | null; extended: DateRange | null } {
  const range = (a: string, b: string): DateRange | null => (a <= b ? { from: a, to: b } : null);
  if (!startDate) return { qualifying: null, extended: { from, to: monthEnd } };
  const end = addMonthsToDate(startDate, 1);
  const qualifyingEnd = end ? addDaysToDate(end, -1) : null;
  const afterQualifying = qualifyingEnd ? addDaysToDate(qualifyingEnd, 1) : null;
  if (!qualifyingEnd || !afterQualifying) return { qualifying: null, extended: { from, to: monthEnd } };
  return {
    qualifying: range(startDate > from ? startDate : from, qualifyingEnd < monthEnd ? qualifyingEnd : monthEnd),
    extended: range(afterQualifying > from ? afterQualifying : from, monthEnd),
  };
}

function daysInMonthOf(month: string): number | null {
  const match = MONTH_PATTERN.exec(month);
  if (!match) return null;
  return new Date(Date.UTC(Number(match[1]), Number(match[2]), 0)).getUTCDate();
}

/** Leaders strictly above a member on the current upline chain, skipping vacant seats (AUG R23, AUG R1). */
function uplineLeaders(
  memberId: string,
  members: readonly OrgMember[],
  vacancies: AllowanceAssemblyData["vacancies"],
  monthEnd: string,
): string[] {
  const byId = new Map(members.map((item) => [item.id, item]));
  const leaders: string[] = [];
  const visited = new Set<string>([memberId]);
  let current = byId.get(memberId);
  for (let depth = 0; depth < 32 && current?.parentId; depth += 1) {
    const parent = byId.get(current.parentId);
    if (!parent || visited.has(parent.id)) break;
    visited.add(parent.id);
    if ((parent.designation === "SM" || parent.designation === "SSM" || parent.designation === "SVD") &&
      !isSeatVacantOn(vacancies, parent.id, monthEnd)) {
      leaders.push(parent.id);
    }
    current = parent;
  }
  return leaders;
}

/** Net verified collections on one sale's payments counted inside the month (existing periodCollections builder).
 *  The carried credit of a replacement sale is not new money collected in the month, so it never counts again
 *  for leader allowances; it still counts toward the replacement sale's own Closed Deal thresholds. */
function monthCollections(payments: readonly Payment[], from: string, to: string): number {
  return periodCollections(payments.filter((payment) => payment.purpose !== "credit_transfer"), from, to).net;
}

export function assembleAllowanceInputs(data: AllowanceAssemblyData, month: string): AllowanceAssembly {
  const daysInMonth = daysInMonthOf(month);
  if (daysInMonth === null) throw new Error("Enter a valid month.");
  const from = `${month}-01`;
  const monthEnd = `${month}-${String(daysInMonth).padStart(2, "0")}`;

  const paymentsByContract = new Map<string, Payment[]>();
  for (const payment of data.payments) {
    const list = paymentsByContract.get(payment.contractId) ?? [];
    list.push(payment);
    paymentsByContract.set(payment.contractId, list);
  }

  // Closed Deal sales whose Closed Deal date falls in the month (doc 08 section 15.2).
  const counted: CountedSale[] = [];
  for (const sale of data.sales) {
    if (sale.status !== "confirmed") continue;
    const milestone = approvedCollectionMilestone(
      sale.valueCentavos, paymentsByContract.get(sale.contractId) ?? [], sale.closedDealThresholdBp ?? VIP_CLOSED_DEAL_THRESHOLD_BP,
    );
    if (!milestone || milestone.countedDate < from || milestone.countedDate > monthEnd) continue;
    const parties = [sale.sellerMemberId, sale.referrerMemberId].filter((id): id is string => Boolean(id));
    if (parties.length === 0) continue;
    counted.push({
      tcpCentavos: sale.valueCentavos,
      parties,
      collectionsCentavos: monthCollections(paymentsByContract.get(sale.contractId) ?? [], from, monthEnd),
      closedDate: milestone.countedDate,
      payments: paymentsByContract.get(sale.contractId) ?? [],
    });
  }
  for (const sale of data.igpSales) {
    if (sale.status !== "approved" || !sale.closedDealDate || sale.closedDealDate < from || sale.closedDealDate > monthEnd) continue;
    const parties = [sale.sellerMemberId, sale.referrerMemberId].filter((id): id is string => Boolean(id));
    if (parties.length === 0) continue;
    counted.push({
      tcpCentavos: sale.priceCentavos,
      parties,
      collectionsCentavos: monthCollections(paymentsByContract.get(sale.id) ?? [], from, monthEnd),
      closedDate: sale.closedDealDate,
      payments: paymentsByContract.get(sale.id) ?? [],
    });
  }

  const leaders = data.members
    .filter((member): member is OrgMember & { designation: "SM" | "SSM" | "SVD" } =>
      member.designation === "SM" || member.designation === "SSM" || member.designation === "SVD")
    .map((leader) => {
      let eligibleDays = 0;
      for (let day = 1; day <= daysInMonth; day += 1) {
        const date = `${month}-${String(day).padStart(2, "0")}`;
        if (!isSeatVacantOn(data.vacancies, leader.id, date)) eligibleDays += 1;
      }
      const startDate = leader.contractStartDate ?? null;
      const ranges = stretchRanges(startDate, from, monthEnd);
      const assembly: LeaderAllowanceAssembly = {
        memberId: leader.id,
        memberName: leader.displayName,
        position: leader.designation,
        contractStartDate: startDate,
        qualifying: { days: 0, teamTcpCentavos: 0, teamCollectionsCentavos: 0 },
        extended: { days: 0, teamTcpCentavos: 0, teamCollectionsCentavos: 0 },
        eligibleDays,
        vacantWholeMonth: eligibleDays === 0,
        ownTcpCentavos: 0,
        ownCollectionsCentavos: 0,
        teamTcpCentavos: 0,
        teamCollectionsCentavos: 0,
        assumedCreditCentavos: 0,
        unapplied: [...(startDate ? [] : [NO_START_DATE]), ...UNAPPLIED_ALL],
      };
      if (assembly.vacantWholeMonth) {
        assembly.unapplied.unshift("Seat vacant the whole month: earns no allowance (doc 08 section 15.2).");
        return assembly;
      }
      const own = new Set<string>();
      const team = new Set<string>();
      for (let index = 0; index < counted.length; index += 1) {
        const sale = counted[index];
        if (sale.parties.includes(leader.id)) own.add(`${index}`);
        for (const party of sale.parties) {
          if (uplineLeaders(party, data.members, data.vacancies, monthEnd).includes(leader.id)) team.add(`${index}`);
        }
      }
      for (const key of own) {
        assembly.ownTcpCentavos += counted[Number(key)].tcpCentavos;
        assembly.ownCollectionsCentavos += counted[Number(key)].collectionsCentavos;
      }
      for (const key of team) {
        assembly.teamTcpCentavos += counted[Number(key)].tcpCentavos;
        assembly.teamCollectionsCentavos += counted[Number(key)].collectionsCentavos;
      }
      // Each stretch counts the Closed Deals dated inside it and the collections counted inside it.
      for (const [name, range] of [["qualifying", ranges.qualifying], ["extended", ranges.extended]] as const) {
        if (!range) continue;
        const figures = assembly[name];
        for (let day = Number(range.from.slice(8)); day <= Number(range.to.slice(8)); day += 1) {
          if (!isSeatVacantOn(data.vacancies, leader.id, `${month}-${String(day).padStart(2, "0")}`)) figures.days += 1;
        }
        for (const key of team) {
          const sale = counted[Number(key)];
          if (sale.closedDate >= range.from && sale.closedDate <= range.to) figures.teamTcpCentavos += sale.tcpCentavos;
          figures.teamCollectionsCentavos += monthCollections(sale.payments, range.from, range.to);
        }
      }
      return assembly;
    });

  return { month, daysInMonth, leaders };
}
