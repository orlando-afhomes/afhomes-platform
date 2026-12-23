import type { Contract, GenealogyEntry } from "@/modules/contracts/types";
import { approvedCollectionMilestone, customerCollections, paymentCountedDate } from "@/modules/finance/rules";
import type { Payment } from "@/modules/finance/types";
import type { IgpSale } from "@/modules/igp/types";
import { confirmedValueInPeriod } from "@/modules/sales/rules";
import type { Sale } from "@/modules/sales/types";

/**
 * Monthly team figures for the Teams report (docs 11 and 13, amendments 2026-12-23). A sale-level report: every record goes to
 * the closing seller's team as recorded at the time of the sale, and counts once. It is not the team KPI that pays allowances.
 */
export type TeamMovementInput = {
  from: string;
  to: string;
  sales: readonly Sale[];
  contracts: readonly Contract[];
  /** VIP receipts. */
  payments: readonly Payment[];
  igpSales: readonly IgpSale[];
  /** Approved IGP receipts; contractId is the IGP sale id. */
  igpPayments: readonly Payment[];
};

export type TeamRef = { id: string; name: string; designation: "SVD" | "SSM" | "SM" };
type TeamIds = { svdId: string | null; ssmId: string | null; smId: string | null };
export type TeamMovementRow = TeamIds & {
  month: string;
  closedDealCentavos: number;
  collectionsCentavos: number;
  /** Collections of this month from this month's own sales, and from earlier months' sales. They add up to collectionsCentavos. */
  currentCentavos: number;
  previousCentavos: number;
  reservations: number;
};
export type TeamMovement = {
  from: string;
  to: string;
  teams: TeamRef[];
  /** One row per month and team chain that has a figure. A null svdId is "No team". */
  rows: TeamMovementRow[];
  /** Part of the collections that came from IGP, which the Payments Received report does not include. */
  igpCollectionsCentavos: number;
};

/** Money moved between contracts by a card level change is not new money, and does not undo the original receipt. */
const cashOnly = (payments: readonly Payment[]) => payments
  .filter((payment) => payment.purpose !== "credit_transfer")
  .map((payment) => ({ ...payment, adjustments: payment.adjustments.filter((item) => item.kind !== "transfer_out") }));

function monthsBetween(from: string, to: string) {
  const months: { month: string; from: string; to: string }[] = [];
  let [year, month] = from.split("-").map(Number);
  for (let key = from.slice(0, 7); key <= to.slice(0, 7); key = `${year}-${String(month).padStart(2, "0")}`) {
    const first = `${key}-01`;
    const last = `${key}-${new Date(Date.UTC(year, month, 0)).getUTCDate()}`;
    months.push({ month: key, from: first < from ? from : first, to: last > to ? to : last });
    [year, month] = month === 12 ? [year + 1, 1] : [year, month + 1];
  }
  return months;
}

/** One sale's receipts, with the months that decide whether they are current or previous. */
type Money = { payments: Payment[]; closedMonth: string | null; firstMonth: string };
type Bucket = { ids: TeamIds; sales: { adjustments: Sale["adjustments"] }[]; money: Money[]; reservations: string[] };

/**
 * The month a sale belongs to, followed back through the sales it replaced (card level change, reissued number):
 * the month it first became a Closed Deal, and the month of its first approved receipt.
 */
function saleMonths<T>(
  item: T,
  previous: (item: T) => T | undefined,
  confirmations: (item: T) => readonly { date: string; amountCentavos: number }[],
  receipts: (item: T) => readonly Payment[],
) {
  const chain = new Set<T>();
  for (let current: T | undefined = item; current !== undefined && !chain.has(current); current = previous(current)) chain.add(current);
  const earliest = (dates: readonly (string | null)[]) => dates.filter((date): date is string => Boolean(date)).sort()[0]?.slice(0, 7);
  return {
    closedMonth: earliest([...chain].flatMap((link) => confirmations(link).filter((entry) => entry.amountCentavos > 0).map((entry) => entry.date))) ?? null,
    firstMonth: earliest([...chain].flatMap((link) => receipts(link).map((payment) => paymentCountedDate(payment)))) ?? "9999-12",
  };
}

/** A sale not yet a Closed Deal in `month` belongs to the month of its first receipt. */
const isPrevious = (money: Money, month: string) => (money.closedMonth !== null && money.closedMonth <= month ? money.closedMonth : money.firstMonth) < month;

export function teamMovement(input: TeamMovementInput): TeamMovement {
  const teams = new Map<string, TeamRef>();
  const buckets = new Map<string, Bucket>();
  const bucketOf = (chain: readonly GenealogyEntry[] | undefined) => {
    const pick = (designation: TeamRef["designation"]) => {
      const entry = chain?.find((item) => item.designation === designation);
      if (entry) teams.set(entry.memberId, { id: entry.memberId, name: entry.displayName, designation });
      return entry?.memberId ?? null;
    };
    const ids = { svdId: pick("SVD"), ssmId: pick("SSM"), smId: pick("SM") };
    const key = `${ids.svdId}|${ids.ssmId}|${ids.smId}`;
    let bucket = buckets.get(key);
    if (!bucket) buckets.set(key, (bucket = { ids, sales: [], money: [], reservations: [] }));
    return bucket;
  };
  const byContract = (payments: readonly Payment[]) => {
    const grouped = new Map<string, Payment[]>();
    for (const payment of payments) grouped.set(payment.contractId, [...(grouped.get(payment.contractId) ?? []), payment]);
    return grouped;
  };

  const vipPayments = byContract(cashOnly(input.payments));
  const contracts = new Map(input.contracts.map((contract) => [contract.id, contract]));
  const saleTeams = new Map(input.sales.map((sale) => [sale.contractId, sale.team]));
  const vipTeam = (contractId: string) => saleTeams.get(contractId) ?? contracts.get(contractId)?.genealogy;

  for (const sale of input.sales) bucketOf(sale.team).sales.push(sale);
  const salesByContract = new Map(input.sales.map((sale) => [sale.contractId, sale]));
  for (const [contractId, payments] of vipPayments) {
    bucketOf(vipTeam(contractId)).money.push({
      payments,
      ...saleMonths(
        contractId,
        (id) => contracts.get(id)?.replacesContractId ?? undefined,
        (id) => salesByContract.get(id)?.adjustments ?? [],
        (id) => vipPayments.get(id) ?? [],
      ),
    });
  }
  for (const contract of input.contracts) {
    const fee = contract.schedule.find((line) => line.purpose === "reservation")?.amountCentavos ?? 0;
    // A card level change replaces a contract; its reservation was already counted on the first one.
    if (contract.replacesContractId) continue;
    const covered = approvedCollectionMilestone(fee, vipPayments.get(contract.id) ?? [], 10_000);
    if (covered) bucketOf(vipTeam(contract.id)).reservations.push(covered.countedDate);
  }

  const igpPayments = byContract(cashOnly(input.igpPayments));
  const igpById = new Map(input.igpSales.map((sale) => [sale.id, sale]));
  for (const sale of input.igpSales) {
    const payments = igpPayments.get(sale.id) ?? [];
    bucketOf(sale.genealogy).sales.push(sale);
    bucketOf(sale.genealogy).money.push({
      payments,
      ...saleMonths(sale, (item) => (item.replacesId ? igpById.get(item.replacesId) : undefined), (item) => item.adjustments, (item) => igpPayments.get(item.id) ?? []),
    });
    if (sale.status === "replaced") continue;
    // A reissued Series Number is the same reservation: its date and team come from the first number.
    let first = sale;
    for (const seen = new Set<string>(); first.replacesId && !seen.has(first.id) && igpById.has(first.replacesId); first = igpById.get(first.replacesId)!) seen.add(first.id);
    // Only the approved reservation fee counts; a Contract to Sell start had no reservation.
    const paid = payments.some((payment) => payment.purpose === "reservation" && approvedCollectionMilestone(1, [payment], 10_000));
    if (first.entry === "reservation" && paid) bucketOf(first.genealogy).reservations.push(first.date);
  }

  const igpIds = new Set(input.igpSales.map((sale) => sale.id));
  let igpCollectionsCentavos = 0;
  const rows: TeamMovementRow[] = [];
  for (const period of monthsBetween(input.from, input.to)) {
    for (const bucket of buckets.values()) {
      const closedDealCentavos = confirmedValueInPeriod(bucket.sales, period.from, period.to);
      const reservations = bucket.reservations.filter((date) => date >= period.from && date <= period.to).length;
      let currentCentavos = 0;
      let previousCentavos = 0;
      for (const money of bucket.money) {
        const net = customerCollections(money.payments, period.from, period.to).net;
        if (!net) continue;
        if (isPrevious(money, period.month)) previousCentavos += net;
        else currentCentavos += net;
        if (igpIds.has(money.payments[0].contractId)) igpCollectionsCentavos += net;
      }
      const collectionsCentavos = currentCentavos + previousCentavos;
      if (closedDealCentavos || currentCentavos || previousCentavos || reservations) {
        rows.push({ month: period.month, ...bucket.ids, closedDealCentavos, collectionsCentavos, currentCentavos, previousCentavos, reservations });
      }
    }
  }
  rows.sort((a, b) => a.month.localeCompare(b.month) || (a.svdId ?? "~").localeCompare(b.svdId ?? "~") || (a.ssmId ?? "").localeCompare(b.ssmId ?? "") || (a.smId ?? "").localeCompare(b.smId ?? ""));
  return { from: input.from, to: input.to, teams: [...teams.values()], rows, igpCollectionsCentavos };
}
