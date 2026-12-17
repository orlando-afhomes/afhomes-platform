// Runs `next` (dev by default) with settings from an env file. The default is the local
// emulator file; staging passes --env .env.staging. Node's --env-file flag cannot be used
// because Next re-launches itself and rejects it.
// Usage: npm run dev [-- --port 3100]      or: npm run dev:staging
//        node scripts/dev-api.mjs --env .env.staging [build|start] [--port 3100]
// Next allows only one `next dev` per project folder, so stop other dev servers first.
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";

const args = process.argv.slice(2);
const envFlag = args.indexOf("--env");
const envFile = envFlag >= 0 ? args.splice(envFlag, 2)[1] : "scripts/local-api.env";
if (!envFile) throw new Error("--env needs a file path.");
const settings = parseEnv(readFileSync(resolve(process.cwd(), envFile), "utf8"));
const next = new URL("../node_modules/next/dist/bin/next", import.meta.url);
const command = args[0] && !args[0].startsWith("-") ? args.shift() : "dev";
// Next's default Node source-map flag crashes the Turbopack CSS worker on Windows.
if (process.platform === "win32" && command === "dev" && !args.includes("--webpack") && !args.includes("--disable-source-maps")) {
  args.push("--disable-source-maps");
}
const child = spawn(process.execPath, [next.pathname.replace(/^\/([A-Za-z]:)/, "$1"), command, ...args], {
  stdio: "inherit",
  env: { ...process.env, ...settings },
});
child.on("exit", (code) => process.exit(code ?? 0));
