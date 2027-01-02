import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { json, renderWithApi } from "@/test/api-harness";
import { manilaToday } from "@/shared/lib/dates";
import { SalesReportPanel } from "./sales-report";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const today = manilaToday();
const ana = "mem-ost-a1"; // dev-ost-a1
const ramon = "mem-svd-a"; // dev-svd-a
const vip = (id: string, customerName: string, sellerMemberId: string, referrerMemberId: string | null, team: string[]) => ({
  id, customerName, sellerMemberId, referrerMemberId, team: team.map((memberId) => ({ memberId })), sellerName: sellerMemberId, productCode: "B1", recordedDate: today, status: "confirmed",
  valueCentavos: 5_400_000, adjustments: [{ date: today, amountCentavos: 5_400_000 }], confirmedDate: today,
});
const igp = (id: string, buyerName: string, sellerMemberId: string, referrerMemberId: string | null, genealogy: string[]) => ({
  id, buyerName, sellerMemberId, referrerMemberId, genealogy: genealogy.map((memberId) => ({ memberId, displayName: memberId })), seriesNumber: id, date: today, status: "approved",
  closedDealDate: today, priceCentavos: 100_000_000, adjustments: [{ date: today, amountCentavos: 100_000_000 }], receipts: [],
});
const vipSales = [vip("v1", "Own Customer", ana, null, [ana, ramon]), vip("v2", "Referred Customer", "mem-ost-b1", ana, ["mem-ost-b1"]), vip("v3", "Ramon Referred", "mem-ost-b1", ramon, ["mem-ost-b1"])];
const igpSales = [igp("IGP-1", "Own Buyer", ana, null, [ana, ramon]), igp("IGP-2", "Referred Buyer", "mem-ost-b1", ana, ["mem-ost-b1"])];

function open(identity: string, seen: (id: string) => boolean) {
  const asked: string[] = [];
  renderWithApi(<SalesReportPanel />, identity, (url) => {
    if (url.pathname === "/api/v1/summaries/sales") {
      asked.push(url.searchParams.get("scope") ?? "office");
      return json({ totals: { confirmed: 5_400_000, pending: 0, overall: 5_400_000, confirmedCount: 1, pendingCount: 0 }, inPeriod: 5_400_000, periodCount: 1 });
    }
    if (url.pathname === "/api/v1/sales") return json({ items: vipSales.filter((sale) => seen(sale.id)), nextCursor: null });
    if (url.pathname === "/api/v1/igp") return json({ sales: igpSales.filter((sale) => seen(sale.id)), buyers: [], sellers: [], accreditations: [], thresholdBp: 0, grantTierRules: [], buyerMemberships: [] });
    return undefined;
  });
  return asked;
}

it("leaves sales a seller only referred out of their totals and lists them apart", async () => {
  const asked = open("dev-ost-a1", (id) => id !== "v3");
  const referred = await screen.findByRole("table", { name: "Referred by Me" });
  expect(within(referred).getByText("Referred Customer")).toBeInTheDocument();
  expect(within(referred).getByText("Referred Buyer")).toBeInTheDocument();
  const own = screen.getByRole("table", { name: "Sales Performance" });
  expect(within(own).getByText("Own Customer")).toBeInTheDocument();
  expect(within(own).getByText("Own Buyer")).toBeInTheDocument();
  expect(within(own).queryByText(/^Referred/)).not.toBeInTheDocument();
  expect(asked.at(-1)).toBe("mine");
  // One VIP sale from the server plus the seller's own property sale; the referred property sale adds nothing.
  expect(screen.getAllByText("₱1,054,000.00").length).toBeGreaterThan(0);
  expect(screen.queryByText("₱2,054,000.00")).not.toBeInTheDocument();
});

it("counts a team manager's team sales, not the ones they only referred", async () => {
  const asked = open("dev-svd-a", (id) => id !== "v2" && id !== "IGP-2");
  const referred = await screen.findByRole("table", { name: "Referred by Me" });
  expect(within(referred).getByText("Ramon Referred")).toBeInTheDocument();
  const own = screen.getByRole("table", { name: "Sales Performance" });
  expect(within(own).getByText("Own Customer")).toBeInTheDocument();
  expect(within(own).getByText("Own Buyer")).toBeInTheDocument();
  expect(asked.at(-1)).toBe("team");
});

it("keeps every sale in the office's totals", async () => {
  const asked = open("dev-admin", () => true);
  const all = await screen.findByRole("table", { name: "Sales Performance" });
  expect(await within(all).findByText("Referred Customer")).toBeInTheDocument();
  expect(within(all).getByText("Referred Buyer")).toBeInTheDocument();
  expect(screen.queryByRole("table", { name: "Referred by Me" })).not.toBeInTheDocument();
  expect(asked.at(-1)).toBe("office");
  expect(screen.getAllByText("₱2,054,000.00").length).toBeGreaterThan(0);
});
