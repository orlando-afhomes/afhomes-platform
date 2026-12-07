/**
 * IR-4B0E: one page of a directory list, searched, filtered and sorted by the server. Without `page` the server answers the id-ordered
 * cursor read that reports and `fetchAllPages` use. `page` is 1-based; a sort of `recent` is the tables' newest-first order.
 */
export type ListPageQuery = { limit: number; afterId?: string; page?: number; q?: string; status?: string; sort?: string; dir?: "asc" | "desc" };
export type ListPageResult<T> = { items: T[]; total: number; nextCursor: string | null; counts?: Record<string, number> };
