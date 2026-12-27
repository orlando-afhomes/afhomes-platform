/** All amounts are whole centavos. */
export type BillParts = {
  /** The whole bill before any discount. */
  totalCentavos: number;
  /** Taxes, service charge and tips: no discount, and they do not count (doc 09 §10). */
  excludedCentavos: number;
  /** Items already on sale: no VIP discount, but the member paid for them, so they do count. */
  saleCentavos: number;
};

export type BillPrice = { discountCentavos: number; payCentavos: number; countsCentavos: number };

const amount = (value: number) => (Number.isSafeInteger(value) && value > 0 ? value : 0);

/** What a member pays with the card and what counts toward the yearly goal. An estimate: the cashier's bill is final. */
export function priceBill(parts: BillParts, discountPercent: number): BillPrice {
  const total = amount(parts.totalCentavos);
  const excluded = Math.min(total, amount(parts.excludedCentavos));
  const counts = total - excluded;
  const sale = Math.min(counts, amount(parts.saleCentavos));
  const percent = Math.min(100, Math.max(0, discountPercent));
  const discount = Math.round(((counts - sale) * percent) / 100);
  return { discountCentavos: discount, payCentavos: total - discount, countsCentavos: counts };
}
