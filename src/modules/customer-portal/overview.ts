import type { Membership } from "@/modules/membership/types";
import { isGiftRelease, isPointsCredit } from "@/modules/stay-points/engine";
import type { GiftLedgerEntry, PointsLedger, PointsTranche, ResortSpend, SpendRefund, WaiverRequest } from "@/modules/stay-points/types";
import { addDaysToDate, manilaDateOf } from "@/shared/lib/dates";
import { portalNotice } from "./access";
import type { PointsUse } from "./points-use";
import { RECEIPT_DECLINED_DAYS, type ReceiptDeclineReason } from "./receipts";
import type { PortalCardNotice, PortalClaim, PortalEvent, PortalGift, PortalGiftStatus, PortalNotice, PortalOverview, PortalPurchase, PortalReceipt, PortalTier } from "./types";

export type ReceiptRecord = { id: string; customerId: string; date: string; place: string | null; number: string; grossCentavos: number; status: string; reason: ReceiptDeclineReason | null; decidedAt: string | null };

export type OverviewInput = {
  membership: Membership;
  customer: { displayName: string; firstName: string | null };
  photoUrl: string | null;
  openedAt: string | null;
  tier: { name: string; colorKey: string } | null;
  /** Computed on every bill and entry of the card; null when the contract has no gift terms. */
  ledger: PointsLedger | null;
  /** Every use of points on stays and counter slips of the card, also by a former holder. */
  uses: readonly PointsUse[];
  /** Points of one yearly gift under the contract. */
  giftPoints: { weekday: number; weekend: number } | null;
  spends: readonly ResortSpend[];
  refunds: readonly SpendRefund[];
  waivers: readonly WaiverRequest[];
  places: Readonly<Record<string, string>>;
  receipts: readonly ReceiptRecord[];
  /** The gift years the member already claimed. */
  claimedGifts: readonly number[];
  autoClaim: boolean;
  cardCode: string;
  discountPercent: number | null;
  today: string;
};

const TIERS: readonly PortalTier[] = ["bronze", "silver", "gold"];

/** The card design. A level with its own color falls back to the level's name. */
function tierOf(level: OverviewInput["tier"]): PortalTier {
  return TIERS.find((tier) => tier === level?.colorKey) ?? TIERS.find((tier) => level?.name.toLowerCase().includes(tier)) ?? "bronze";
}

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);
const within = (date: string, gift: { from: string; to: string }) => date >= gift.from && date <= gift.to;
const points = (entries: readonly GiftLedgerEntry[], bucket: GiftLedgerEntry["bucket"]) => sum(entries.filter((entry) => entry.bucket === bucket).map((entry) => entry.points));

/**
 * What a member may see, and nothing else. The ledger arrives already computed on ALL records; hiding the former holder's
 * bills and gift years happens only here, because taking them out earlier would change the numbers staff see.
 */
export function buildOverview(input: OverviewInput): PortalOverview {
  const { membership, ledger, today } = input;
  const notice = portalNotice(membership, today);
  // A stopped card still receives its gifts on time, so only the gift years look at `notice` without it.
  const shownNotice: PortalCardNotice = notice ?? (membership.cardState?.stopped ? "stopped" : null);
  const transferDate = membership.transferDate ?? null;
  const visible = (date: string) => !transferDate || date > transferDate;
  const spends = input.spends.filter((bill) => visible(bill.date));
  const entries = (ledger?.entries ?? []).filter((entry) => visible(entry.date));
  // The last date of the card is still a valid day. A gift that falls after it can never arrive, so it is not promised.
  const tranches = (ledger?.tranches ?? []).filter((tranche) => visible(tranche.dueDate) && !(membership.validityEndDate && tranche.dueDate > membership.validityEndDate));
  const gifts = tranches.map((tranche) => giftOf(tranche, entries, spends, input, notice));

  const arrived = entries.some(isGiftRelease);
  // A gift year that closed below its goal can still have a later date, but spending now cannot earn it.
  const nextGift = arrived ? undefined : gifts.find((gift) => gift.arrivesOn > today && gift.status !== "ended" && gift.status !== "not_received");
  const claim = claimOf(input, entries, shownNotice);
  const weekday = (ledger?.balances.spendableWeekday ?? 0) - claim.weekday;
  const weekend = (ledger?.balances.spendableWeekend ?? 0) - claim.weekend;
  return {
    member: {
      firstName: input.customer.firstName ?? input.customer.displayName.trim().split(/\s+/)[0] ?? "",
      displayName: input.customer.displayName,
      vipNumber: membership.cardId ?? "",
      tier: tierOf(input.tier),
      tierName: input.tier?.name ?? membership.productCode,
      // After a transfer the older dates belong to the former holder.
      activatedOn: transferDate ?? membership.activationDate,
      claimedOn: membership.cardClaimDate && visible(membership.cardClaimDate) ? membership.cardClaimDate : null,
      validUntil: membership.validityEndDate,
      photoUrl: input.photoUrl,
      appOpenedOn: input.openedAt ? manilaDateOf(input.openedAt) : null,
      discountPercent: input.discountPercent,
    },
    notice: shownNotice,
    cardCode: shownNotice ? null : input.cardCode,
    claim,
    points: {
      state: !ledger ? "unavailable" : entries.some(isPointsCredit) ? "ready" : "waiting",
      weekday, weekend, total: weekday + weekend,
      firstPointsOn: nextGift?.arrivesOn ?? null,
      goalNeeded: nextGift?.goalNeeded ?? false,
      estimated: Boolean(nextGift && ledger?.projected),
    },
    gifts,
    currentYear: notice === "expired" ? null : gifts.find((gift) => within(today, gift))?.year ?? null,
    // The next holder never sees what the former holder did, also when it ended after the transfer.
    events: eventsOf(entries, input.uses.filter((use) => (use.customerId ? use.customerId === membership.customerId : visible(use.date)))),
    purchases: purchasesOf(spends, input, gifts),
    receipts: receiptsOf(input),
  };
}

/** The yearly gifts that arrived on this card. Points carried from an old card were already the member's, so they are not claimed again. */
export const receivedGiftYears = (entries: readonly GiftLedgerEntry[]): number[] => [...new Set(entries.filter(isGiftRelease).map((entry) => entry.tranche))].sort((a, b) => a - b);

function claimOf(input: OverviewInput, entries: readonly GiftLedgerEntry[], notice: PortalCardNotice): PortalClaim {
  const none = { weekday: 0, weekend: 0, total: 0, years: [], auto: input.autoClaim };
  if (notice || input.autoClaim || !input.ledger) return none;
  const waiting = entries.filter((entry) => isGiftRelease(entry) && !input.claimedGifts.includes(entry.tranche));
  // Staff may already have used some of them, so never more than what is left.
  const weekday = Math.min(points(waiting, "weekday"), input.ledger.balances.spendableWeekday);
  const weekend = Math.min(points(waiting, "weekend"), input.ledger.balances.spendableWeekend);
  return weekday + weekend > 0 ? { weekday, weekend, total: weekday + weekend, years: receivedGiftYears(waiting), auto: false } : none;
}

function receiptsOf(input: OverviewInput): PortalReceipt[] {
  const oldest = addDaysToDate(input.today, -RECEIPT_DECLINED_DAYS)!;
  return input.receipts
    .filter((row) => row.customerId === input.membership.customerId && (row.status === "sent" || (row.status === "declined" && Boolean(row.decidedAt) && manilaDateOf(row.decidedAt!) >= oldest)))
    .map(({ id, date, place, number, grossCentavos, status, reason }) => ({ id, date, place, number, grossCentavos, status: status as PortalReceipt["status"], reason }))
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
}

/** The date of a granted exception for one gift year, or null. */
const waiverDateOf = (input: OverviewInput, year: number) => input.waivers.find((item) => item.tranche === year && item.decision?.granted)?.decision?.releaseDate ?? null;

function giftOf(tranche: PointsTranche, entries: readonly GiftLedgerEntry[], spends: readonly ResortSpend[], input: OverviewInput, notice: PortalNotice): PortalGift {
  const { today } = input;
  // Each later year starts the day after the previous one ends (doc 09 §8.4), exactly as the engine counts bills.
  const from = tranche.number === 1 ? tranche.startDate : addDaysToDate(tranche.startDate, 1)!;
  const period = { from, to: tranche.endDate };
  const released = entries.filter((entry) => entry.tranche === tranche.number && isGiftRelease(entry));
  const pendingCentavos = sum(spends.filter((bill) => bill.status === "submitted" && within(bill.date, period)).map((bill) => bill.amountCentavos));
  const waiverDate = waiverDateOf(input, tranche.number);
  return {
    year: tranche.number, ...period,
    arrivesOn: tranche.releaseDate ?? (waiverDate && waiverDate > tranche.dueDate ? waiverDate : tranche.dueDate),
    estimated: Boolean(input.ledger?.projected),
    status: statusOf(tranche, { period, pendingCentavos, waiverDate, notice, today }),
    goalNeeded: !tranche.releaseDate && !waiverDate && tranche.qualifyingCentavos < tranche.minimumCentavos,
    minimumCentavos: tranche.minimumCentavos, approvedCentavos: tranche.qualifyingCentavos, pendingCentavos,
    weekdayPoints: released.length ? points(released, "weekday") : input.giftPoints?.weekday ?? 0,
    weekendPoints: released.length ? points(released, "weekend") : input.giftPoints?.weekend ?? 0,
  };
}

function statusOf(tranche: PointsTranche, facts: { period: { from: string; to: string }; pendingCentavos: number; waiverDate: string | null; notice: PortalNotice; today: string }): PortalGiftStatus {
  const { period, today, waiverDate, notice } = facts;
  if (tranche.releaseDate) return "received";
  if (notice === "expired") return "ended";
  const qualified = tranche.qualifyingCentavos >= tranche.minimumCentavos;
  const due = tranche.dueDate <= today;
  // The gift is earned and only waits for the card, so it must not look lost.
  if (due && notice && (qualified || (waiverDate && waiverDate <= today))) return "on_hold";
  if (waiverDate && waiverDate > today) return "later";
  if (within(today, period)) return "current";
  if (today < period.from) return "later";
  if (qualified) return due ? "checking" : "later";
  return tranche.qualifyingCentavos + facts.pendingCentavos >= tranche.minimumCentavos ? "checking" : "not_received";
}

// shortcut: upgrade holds have no member wording yet, so they are left out of this history.
const EVENT_KIND: Partial<Record<GiftLedgerEntry["type"], PortalEvent["kind"]>> = { release: "received", waiver_release: "received", carry_in: "carried", transfer: "transferred", expiry: "expired", correction: "corrected" };
/** Within one day, what happens last comes first. */
const LATEST: readonly PortalEvent["kind"][] = ["expired", "lost", "returned", "used", "reserved", "corrected"];
const dayOrder = (kind: PortalEvent["kind"]) => (LATEST.includes(kind) ? LATEST.indexOf(kind) : LATEST.length);

/** The weekday and weekend halves of one gift, or of one closing day, are one line for the member. */
function eventsOf(entries: readonly GiftLedgerEntry[], uses: readonly PointsUse[]): PortalEvent[] {
  const events = new Map<string, PortalEvent>();
  for (const entry of entries) {
    const kind = EVENT_KIND[entry.type];
    if (!kind) continue;
    // Only a received gift belongs to a year of this card; carried years are the old card's.
    const year = kind === "received" ? entry.tranche : null;
    // A correction can add to one half and take from the other, so each half is its own line.
    const id = [kind, entry.date, year, kind === "corrected" ? entry.bucket : null].filter((part) => part !== null).join("-");
    const event = events.get(id) ?? { id, date: entry.date, kind, weekday: 0, weekend: 0, year };
    event[entry.bucket] += entry.points;
    events.set(id, event);
  }
  return [...events.values(), ...uses.map(({ customerId: _holder, ...use }) => ({ ...use, year: null }))]
    .sort((a, b) => b.date.localeCompare(a.date) || dayOrder(a.kind) - dayOrder(b.kind) || (b.year ?? 0) - (a.year ?? 0));
}

function purchasesOf(spends: readonly ResortSpend[], input: OverviewInput, gifts: readonly PortalGift[]): PortalPurchase[] {
  return spends.map((bill): PortalPurchase => ({
    id: bill.id, date: bill.date, place: input.places[bill.id] ?? null, amountCentavos: bill.amountCentavos,
    reference: bill.verificationRef ?? null, grossCentavos: bill.grossCentavos ?? bill.amountCentavos, excludedCentavos: bill.excludedCentavos ?? 0,
    refundedCentavos: sum(input.refunds.filter((refund) => refund.spendId === bill.id).map((refund) => refund.amountCentavos)),
    status: bill.status === "submitted" ? "checking"
      // An approved bill outside every gift year counts toward nothing. Without gift terms there are no years to compare with.
      : bill.status === "verified" && (!input.ledger || gifts.some((gift) => within(bill.date, gift))) ? "counted" : "not_counted",
  })).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
}
