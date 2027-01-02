import type { Repositories } from "@/data/contracts/repositories";
import { isSellerOnly } from "../pages/staff-rows";

/** Use the same scoped repositories as the tables, independently of their filters or mount state. */
export async function loadActionableIds(type: string, ids: readonly string[], r: Repositories, signal: AbortSignal): Promise<string[]> {
  const options = { signal };
  const keys = <T extends { id: string }>(rows: T[]) => rows.map(({ id }) => id);
  const details = async (get: (id: string) => Promise<{ id: string } | null>) => {
    const found: string[] = [];
    // Bound parallel detail reads for large feeds. A denied or failed read is not proof of an actionable row.
    for (let start = 0; start < ids.length; start += 8) {
      const results = await Promise.allSettled(ids.slice(start, start + 8).map(get));
      for (const result of results) if (result.status === "fulfilled" && result.value) found.push(result.value.id);
    }
    return found;
  };
  switch (type) {
    case "customer": return details((id) => r.customers.getById(id, options));
    case "contract": return details((id) => r.contracts.getById(id, options));
    case "sale": return details((id) => r.sales.getById(id, options));
    case "igp-sale": return keys((await r.igp.list(options)).sales);
    case "payment": return details((id) => r.payments.getById(id, options));
    case "unmatched-receipt": return keys((await r.payments.listUnmatched(options)).filter(({ status }) => status === "unmatched"));
    case "member": return details((id) => r.members.getById(id, options));
    case "registration": return keys(await r.registrations.list(options));
    case "staff": return keys(await r.staff.list(options));
    case "account": {
      // A seller's login has no row on the Staff page unless the seller is also an employee.
      const [accounts, staff] = await Promise.all([r.accounts.list(options), r.staff.list(options)]);
      const linked = new Set(staff.map(({ accountId }) => accountId));
      return keys(accounts.filter((account) => linked.has(account.id) || !isSellerOnly(account)));
    }
    case "department": return keys(await r.departments.list(options));
    case "custom-role": return keys((await r.customRoles.list(options)).roles);
    case "system-role": return (await r.roleAccess.list(options)).roles.map(({ role }) => role);
    case "commission-rate-period": return (await r.commissions.rateDirectory(options)).periods.map(({ id }) => id);
    case "membership": return keys(await r.memberships.list(options));
    case "resort-spend": return keys((await r.stayPoints.list(options)).flatMap(({ spends }) => spends));
    case "member-receipt": return keys(await r.stayPoints.memberReceipts(options));
    case "redemption-booking": return keys((await r.bookings.list(options)).stays);
    case "restaurant-reservation": return keys((await r.bookings.list(options)).tables);
    case "stay-wait": return keys((await r.bookings.list(options)).waits);
    case "product": return (await r.products.list(options)).map(({ code }) => code);
    case "payment-scheme": return keys(await r.products.listSchemes(options));
    case "tier-level": return (await r.tierLevels.list(options)).map(({ id }) => id);
    case "reference-entry": return keys(await r.referenceLists.list(options));
    case "outlet": return keys(await r.outlets.list(options));
    case "experience": return keys(await r.experiences.list(options));
    case "closed-month": return (await r.sales.listClosedMonths(options)).map(({ month }) => month);
    case "reconciliation": return keys(await r.reconciliation.listEntries(options));
    case "igp-project": return keys((await r.igpCatalog.list(options)).projects);
    case "igp-unit": return keys((await r.igpCatalog.list(options)).units);
    default: return [];
  }
}
