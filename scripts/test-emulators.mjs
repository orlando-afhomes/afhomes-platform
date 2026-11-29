// Runs the emulator-backed server suites against the DISPOSABLE test emulators and fails when they cannot run.
// Usage: npm run test:emulators   (start them first: npm run emulators:test, then npm run db:seed:test)
//
// A plain `vitest run` skips the emulator suites when the emulators are down and still exits 0. This command never
// does: it checks every required emulator first, sets AFHOMES_REQUIRE_TEST_EMULATORS so a missing emulator throws
// inside the suites too, and fails when no suite actually ran. It never talks to the ordinary emulators (9099, 9399, 9199).
import { spawn } from "node:child_process";

const HOSTS = {
  "Auth": "127.0.0.1:9296",
  "SQL Connect": "127.0.0.1:9596",
  "Storage": "127.0.0.1:9297",
};

async function answers(url, init) {
  try {
    const response = await fetch(url, { ...init, signal: AbortSignal.timeout(2000) });
    return response;
  } catch {
    return null;
  }
}

const down = [];
for (const [name, host] of Object.entries(HOSTS)) {
  if (!(await answers(`http://${host}`))) down.push(`${name} (${host})`);
}
if (down.length) {
  console.error(`The disposable test emulators are not running: ${down.join(", ")}.`);
  console.error("Start them with `npm run emulators:test`, wait until they are ready, then run `npm run db:seed:test` and this command again.");
  process.exit(1);
}

// The fixtures must be loaded: without them the suites fail for a reason that is easy to misread.
const query = await answers(`http://${HOSTS["SQL Connect"]}/v1/projects/demo-afhomes/locations/asia-southeast1/services/afhomes:executeGraphqlRead`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ query: "query { contracts(limit: 1) { id } }" }),
});
const loaded = query ? await query.json().then((body) => (body?.data?.contracts?.length ?? 0) > 0, () => false) : false;
if (!loaded) {
  console.error("The disposable test database has no fixtures. Run `npm run db:seed:test` and this command again.");
  process.exit(1);
}

const vitest = new URL("../node_modules/vitest/vitest.mjs", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const child = spawn(process.execPath, [vitest, "run", "--no-file-parallelism", "--reporter=default", "--reporter=json", "--outputFile.json=.test-emulators-report.json", "src/server", "src/app"], {
  stdio: "inherit",
  env: { ...process.env, AFHOMES_REQUIRE_TEST_EMULATORS: "1" },
});
child.on("exit", async (code) => {
  if (code !== 0) process.exit(code ?? 1);
  // A passing run that skipped emulator suites would be a false pass: count what ran.
  const { readFile, rm } = await import("node:fs/promises");
  const report = JSON.parse(await readFile(".test-emulators-report.json", "utf8"));
  await rm(".test-emulators-report.json", { force: true });
  if (report.numTotalTests === 0 || report.numPendingTests > 0 || report.numTodoTests > 0) {
    console.error(`The run passed but ${report.numPendingTests} tests were skipped and ${report.numTotalTests} ran. A required test did not run.`);
    process.exit(1);
  }
  console.log(`Emulator suites ran in full: ${report.numPassedTests} tests passed, none skipped.`);
  process.exit(0);
});
