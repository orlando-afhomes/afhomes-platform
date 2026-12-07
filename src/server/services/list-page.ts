/**
 * Search, status filter, sort and paging for the directory lists (IR-4B0E). Pure and shared by the customers, contracts, sales
 * and payments lists.
 *
 * Two modes, chosen by the query:
 * - No `page`: the id-ordered cursor read that `fetchAllPages` and the reports still use (nothing else changes).
 * - `page` (1-based): offset paging over the searched, filtered and sorted rows, for the table pages.
 *
 * shortcut: the caller has already read every visible row from the database, so this filters in memory. It moves the transfer and
 * memory off the browser; query-level filtering in SQL is the next step if the tables grow past tens of thousands of rows.
 */
export type ListQuery = {
  limit: number; afterId?: string; page?: number; q?: string; status?: string; sort?: string; dir?: "asc" | "desc";
  /** Record filters from the request (the contract, the customer, "mine" and the sales scope). */
  contractId?: string; customerId?: string; submittedBy?: "me"; owner?: "me"; seller?: "me"; scope?: "all" | "mine" | "referred" | "team";
  /** The reports list only the rows that belong to a period; each list says what that means. */
  from?: string; to?: string;
  /** Set by the server from the signed-in person, never read from the request. */
  memberId?: string | null; userId?: string;
};

export type ListConfig<T> = {
  id: (row: T) => string;
  /** Text a search term is matched against (case-insensitive substring). */
  text?: (row: T) => ReadonlyArray<string | null | undefined>;
  /** Record filters (contract, customer, mine, scope); a row that fails stays out of the list and its total. */
  filter?: (row: T, query: ListQuery) => boolean;
  /** True when the row belongs to the named status filter; "all" or no status never reaches it. */
  status?: (row: T, status: string) => boolean;
  /** Named sort keys; an unknown key falls back to id order. */
  sorts?: Record<string, (row: T) => string | number>;
  /** Order used in page mode when the query names none (the tables' newest-first rule, owner ruling 2026-11-20). */
  defaultSort?: { key: string; dir: "asc" | "desc" };
  /** Counts over the rows that passed search and status, for the page's summary cards. */
  counts?: (rows: T[]) => Record<string, number>;
};

export type ListResult<T> = { items: T[]; total: number; nextCursor: string | null; counts?: Record<string, number> };

const byId = <T>(config: ListConfig<T>) => (a: T, b: T) => (config.id(a) < config.id(b) ? -1 : config.id(a) > config.id(b) ? 1 : 0);

export function listPage<T>(rows: readonly T[], query: ListQuery, config: ListConfig<T>): ListResult<T> {
  const term = query.q?.trim().toLowerCase() ?? "";
  const status = query.status && query.status !== "all" ? query.status : null;
  const matched = rows.filter((row) => {
    if (config.filter && !config.filter(row, query)) return false;
    if (status && config.status && !config.status(row, status)) return false;
    if (term && !(config.text?.(row) ?? []).some((part) => part?.toLowerCase().includes(term))) return false;
    return true;
  });
  const counts = config.counts?.(matched);
  const useDefault = !query.sort && query.page !== undefined;
  const sortKey = useDefault && config.defaultSort ? config.sorts?.[config.defaultSort.key] : query.sort ? config.sorts?.[query.sort] : undefined;
  const direction = (useDefault ? config.defaultSort?.dir : query.dir) === "desc" ? -1 : 1;
  const sorted = [...matched].sort(
    sortKey
      ? (a, b) => {
          const left = sortKey(a);
          const right = sortKey(b);
          const order = typeof left === "number" && typeof right === "number" ? left - right : String(left).localeCompare(String(right));
          return order !== 0 ? order * direction : byId(config)(a, b);
        }
      : byId(config),
  );
  const withCounts = (result: ListResult<T>): ListResult<T> => (counts ? { ...result, counts } : result);
  if (query.page !== undefined) {
    const start = (query.page - 1) * query.limit;
    const items = sorted.slice(start, start + query.limit);
    return withCounts({ items, total: sorted.length, nextCursor: start + items.length < sorted.length ? String(query.page + 1) : null });
  }
  const remaining = query.afterId === undefined ? sorted : sorted.filter((item) => config.id(item) > query.afterId!);
  const items = remaining.slice(0, query.limit);
  return withCounts({ items, total: sorted.length, nextCursor: remaining.length > items.length ? config.id(items.at(-1)!) : null });
}
