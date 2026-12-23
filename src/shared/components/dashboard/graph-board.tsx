"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { useDevIdentity } from "@/shared/providers/identity-provider";
import { hasValues, viewOf, type GraphType, type GraphViews, type PrintGraph } from "./graph-model";
import { ReportGraph } from "./report-graph";

/** One graph of a report, written once and used for both the screen and the PDF. */
export type GraphSpec = GraphViews & {
  id: string;
  title: string;
  /** Explanation shown from an info button beside the title. */
  help?: string;
  /** Spans the whole row. */
  wide?: boolean;
  first?: Exclude<GraphType, "table">;
  stacked?: boolean;
  loading: boolean;
  error: unknown;
  lineState?: { loading: boolean; error: unknown };
  emptyText: string;
};

type Types = Record<string, GraphType>;

const listeners = new Set<() => void>();
/** Used when the browser refuses storage, so the choices still hold while the page is open. */
const memory = new Map<string, string>();

function read(key: string): string {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return memory.get(key) ?? "";
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    memory.set(key, value);
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Only the chosen views are read; anything else an older version saved is ignored. */
function parse(raw: string): Types {
  try {
    return (raw ? (JSON.parse(raw) as { types?: Types }).types : null) ?? {};
  } catch {
    return {};
  }
}

/** The view a person last chose for each graph, kept on this browser per account. */
export function useGraphViews(name: string) {
  const { identity } = useDevIdentity();
  const key = `afhomes-graphs:${identity.id}:${name}`;
  const raw = useSyncExternalStore(subscribe, () => read(key), () => "");
  const types = useMemo(() => parse(raw), [raw]);
  const setType = useCallback((id: string, type: GraphType) => write(key, JSON.stringify({ types: { ...parse(read(key)), [id]: type } })), [key]);
  return { types, setType };
}

/** The graphs a PDF can take: ready, in the view the person chose. */
export function printableGraphs(specs: readonly GraphSpec[], types: Types): PrintGraph[] {
  return specs.flatMap((spec) => {
    const type = types[spec.id] ?? spec.first ?? "bar";
    const state = type === "line" && spec.lineState ? spec.lineState : spec;
    const { data, description } = viewOf(spec, type);
    if (state.loading || state.error || !hasValues(data) || (type === "line" && data.categories.length === 1)) return [];
    return [{ id: spec.id, title: spec.title, description, data, stacked: spec.stacked && type !== "line", type }];
  });
}

export function GraphBoard({ specs, board }: { specs: readonly GraphSpec[]; board: ReturnType<typeof useGraphViews> }) {
  return (
    <div className="graph-board tw:grid tw:min-w-0 tw:grid-cols-1 tw:gap-4 tw:xl:grid-cols-2">
      {specs.map(({ id, wide, ...graph }) => (
        <div key={id} className={wide ? "tw:min-w-0 tw:xl:col-span-2" : "tw:min-w-0"}>
          <ReportGraph {...graph} type={board.types[id]} onTypeChange={(type) => board.setType(id, type)} />
        </div>
      ))}
    </div>
  );
}
