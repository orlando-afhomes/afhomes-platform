import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Per-request timings for the `Server-Timing` response header (performance investigation, Phase 0).
 * Only fixed stage names, durations and a call count leave the server: no route values, ids, bodies or personal data.
 */
type RequestTiming = { started: number; stages: Map<string, number>; dbCalls: number; dbActive: number; dbSince: number; dbWall: number };

const store = new AsyncLocalStorage<RequestTiming>();

/** Runs one API request with its own timing record. */
export function withRequestTiming<T>(work: () => Promise<T>): Promise<T> {
  return store.run({ started: performance.now(), stages: new Map(), dbCalls: 0, dbActive: 0, dbSince: 0, dbWall: 0 }, work);
}

/** Adds the duration of `work` to a named stage (repeated or nested calls add up). Outside a request it only runs `work`. */
export async function timed<T>(stage: string, work: () => Promise<T>): Promise<T> {
  const timing = store.getStore();
  if (!timing) return work();
  const started = performance.now();
  try {
    return await work();
  } finally {
    timing.stages.set(stage, (timing.stages.get(stage) ?? 0) + performance.now() - started);
  }
}

/** Counts one SQL Connect call. `db` is wall time with at least one call in flight, so parallel reads are not counted twice. */
export async function timedDb<T>(work: () => Promise<T>): Promise<T> {
  const timing = store.getStore();
  if (!timing) return work();
  timing.dbCalls += 1;
  if (timing.dbActive === 0) timing.dbSince = performance.now();
  timing.dbActive += 1;
  try {
    return await work();
  } finally {
    timing.dbActive -= 1;
    if (timing.dbActive === 0) timing.dbWall += performance.now() - timing.dbSince;
  }
}

/** Reads a stage already recorded for this request (0 when none). */
export function stageDuration(stage: string): number {
  return store.getStore()?.stages.get(stage) ?? 0;
}

/** Records a duration computed by the caller. */
export function recordStage(stage: string, duration: number): void {
  store.getStore()?.stages.set(stage, Math.max(0, duration));
}

const ms = (value: number) => Math.round(value * 10) / 10;

/** The header value, e.g. `auth;dur=412.3, app;dur=901.2, db;dur=1100.4;desc="calls=9", total;dur=1504.8`. Null outside a request. */
export function serverTimingValue(): string | null {
  const timing = store.getStore();
  if (!timing) return null;
  const parts = [...timing.stages].map(([stage, duration]) => `${stage};dur=${ms(duration)}`);
  parts.push(`db;dur=${ms(timing.dbWall)};desc="calls=${timing.dbCalls}"`, `total;dur=${ms(performance.now() - timing.started)}`);
  return parts.join(", ");
}
