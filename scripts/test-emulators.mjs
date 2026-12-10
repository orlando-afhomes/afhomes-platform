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

async function checkEmulators() {
  const down = [];
  for (const [name, host] of Object.entries(HOSTS)) {
    if (!(await answers(`http://${host}`))) down.push(`${name} (${host})`);
  }
  if (down.length) {
    console.error(`The disposable test emulators are not running: ${down.join(", ")}.`);
    console.error("Start them with `npm run emulators:test`, wait until they are ready, then run `npm run db:seed:test` and this command again.");
    return false;
  }

  // Require the sample roster and membership, even if a different seed has data.
  const query = await answers(`http://${HOSTS["SQL Connect"]}/v1/projects/demo-afhomes/locations/asia-southeast1/services/afhomes:executeGraphqlRead`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer owner" },
    body: JSON.stringify({ query: `query {
      userAccounts(where: { firebaseUid: { eq: "sample-ost" } }, limit: 1) { id }
      memberships(where: { customer: { normalizedEmail: { eq: "patricia.bautista@sample.afhomes.test" } }, status: { eq: "active" } }, limit: 1) { id }
    }` }),
  });
  const loaded = query?.ok && await query.json().then((body) => body?.data?.userAccounts?.length === 1 && body?.data?.memberships?.length === 1, () => false);
  if (!loaded) {
    console.error("The disposable test database is missing the sample baseline. Run `npm run db:seed:test` and this command again.");
    return false;
  }
  return true;
}

async function run() {
  // Each run writes its result to its own temporary folder, so two commands never overwrite one file.
  // shortcut: runs still share one disposable database; start them one after another, not at the same time.
  const { mkdtemp, rm: removePath } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const reportDir = await mkdtemp(join(tmpdir(), "afhomes-emulators-"));
  const reportFile = join(reportDir, "report.json");
  const finish = async (code) => {
    await removePath(reportDir, { recursive: true, force: true });
    process.exit(code);
  };

  const vitest = new URL("../node_modules/vitest/vitest.mjs", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
  const child = spawn(process.execPath, [vitest, "run", "--no-file-parallelism", "--reporter=default", "--reporter=json", `--outputFile.json=${reportFile}`, "src/server", "src/app"], {
    stdio: "inherit",
    env: { ...process.env, AFHOMES_REQUIRE_TEST_EMULATORS: "1" },
  });
  child.on("exit", async (code) => {
    if (code !== 0) await finish(code ?? 1);
    // A passing run that skipped emulator suites would be a false pass: count what ran.
    const { readFile } = await import("node:fs/promises");
    const report = JSON.parse(await readFile(reportFile, "utf8"));
    if (report.numTotalTests === 0 || report.numPendingTests > 0 || report.numTodoTests > 0) {
      console.error(`The run passed but ${report.numPendingTests} tests were skipped and ${report.numTotalTests} ran. A required test did not run.`);
      await finish(1);
    }
    console.log(`Emulator suites ran in full: ${report.numPassedTests} tests passed, none skipped.`);
    await finish(0);
  });
}

if (await checkEmulators()) await run();
else process.exitCode = 1;
