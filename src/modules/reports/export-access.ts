import type { AdminOperation } from "@/modules/identity/permissions";

/** Downloads that need more than the Reports module: the same permission as the work they come from. Other report names stay as they are. */
export const EXPORT_OPERATION: Readonly<Record<string, AdminOperation>> = {
  "Payout List": "commission.payout",
  "Payment Status": "finance.reports.view",
  "Commission Paybacks": "commission.approve",
  "Sales Network Members": "sales-network.oversight",
  "Property Payments": "finance.reports.view",
};
