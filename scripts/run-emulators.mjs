// Starts the local Firebase emulators and keeps their data in .firebase/local-baseline.
// The baseline is imported when it exists and saved when the emulators stop, so records
// entered in the app survive a normal Ctrl+C stop. Use `npm run emulators:fresh` for an
// empty start, for example before running a seed command.
// Usage: npm run emulators [-- extra firebase arguments]
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

const baseline = resolve(process.cwd(), ".firebase", "local-baseline");
const args = ["emulators:start", "--only", "auth,dataconnect,storage", "--project", "demo-afhomes"];

if (existsSync(baseline)) args.push(`--import=${baseline}`);
args.push(...process.argv.slice(2), `--export-on-exit=${baseline}`);

const firebase = new URL("../node_modules/firebase-tools/lib/bin/firebase.js", import.meta.url);
const child = spawn(process.execPath, [firebase.pathname.replace(/^\/([A-Za-z]:)/, "$1"), ...args], {
  stdio: "inherit",
});

child.on("exit", (code) => process.exit(code ?? 0));
