import { publicRoute } from "@/server/api/public-route";
import { dbRead } from "@/server/db";

const LIMIT_MS = 5_000;
const KEEP_MS = 10_000;

let last: { at: number; result: Promise<boolean> } | null = null;

async function check(): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      dbRead("query { userAccounts(limit: 1) { id } }"),
      new Promise((_, reject) => { timer = setTimeout(() => reject(Object.assign(new Error("No answer"), { name: "TimeoutError" })), LIMIT_MS); }),
    ]);
    return true;
  } catch (error) {
    console.error("Health check failed:", error instanceof Error ? error.name : "Error");
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/** For an uptime monitor: does the site reach its database? It answers only yes or no, and many calls share one check. */
export const GET = publicRoute({ write: false, template: "GET /health" }, async () => {
  if (!last || Date.now() - last.at > KEEP_MS) last = { at: Date.now(), result: check() };
  const healthy = await last.result;
  return healthy ? { body: { status: "ok" } } : { status: 503, body: { status: "unavailable" } };
});
