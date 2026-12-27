import type { PortalTextKey } from "@/modules/customer-portal/text";

/** The words of "What will I pay?". The ones with places are filled on the phone while the member types. */
export const BUY_KEYS = [
  "billTotal", "billMore", "billExcluded", "billExcludedHint", "billSale", "billSaleHint", "amountWrong", "amountOver", "youPay", "countsToward", "buySpoken",
  "buyGoalNow", "buyGoalAfter", "buyGoalEnough", "buyWithChecking", "buyEstimate",
] as const satisfies readonly PortalTextKey[];
export type BuyText = Record<(typeof BUY_KEYS)[number] | "yourDiscount", string>;
