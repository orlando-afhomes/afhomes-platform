// Keeps docs/deployment/deployment-record.md current.
//
//   node scripts/update-deployment-record.mjs --refresh          regenerate the configuration snapshot
//   node scripts/update-deployment-record.mjs --note "text"      add a manual row to the activity log
//                                                                (for console steps no command can capture)
//   node scripts/update-deployment-record.mjs --hook             Claude Code hook: reads the tool call as JSON
//                                                                on stdin, logs state-changing Firebase commands
//                                                                and refreshes the snapshot when deployment
//                                                                config files are edited
//
// Only the text between the DEPLOYMENT_CONFIG and DEPLOYMENT_LOG markers is ever rewritten. Secret values are
// never read into the record: commands are reduced to a safe summary and secrets only appear by name.
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const RECORD = "docs/deployment/deployment-record.md";
export const CONFIG_MARKERS = ["<!-- DEPLOYMENT_CONFIG_START -->", "<!-- DEPLOYMENT_CONFIG_END -->"];
export const LOG_MARKERS = ["<!-- DEPLOYMENT_LOG_START -->", "<!-- DEPLOYMENT_LOG_END -->"];
const LOG_HEADER = ["| When (Manila) | Action | Result | Revision | Source |", "| --- | --- | --- | --- | --- |"];
const MAX_LOG_ROWS = 300;
const CONFIG_FILES = /(^|[\\/])(apphosting\.yaml|firebase\.production\.json|dataconnect-production[\\/].+|dataconnect[\\/](schema|connector)[\\/].+)$/;

// Commands that change the cloud. Read-only commands (list, get, compile, diff, execute) are not logged.
const CHANGING = [
  /^deploy$/,
  /^apphosting:backends:(create|delete)$/,
  /^apphosting:rollouts:create$/,
  /^apphosting:secrets:(set|grantaccess|destroy)$/,
  /^dataconnect:sql:(migrate|grant)$/,
  /^dataconnect:services:delete$/,
];
const SAFE_FLAGS = ["--only", "--config", "--project", "--backend", "--primary-region", "--runtime", "--location", "--service", "--git-branch", "--git-commit"];

/** Reduces a shell command to a safe one-line summary, or null when it is not a state-changing Firebase command. */
export function classifyCommand(command) {
  const match = /\bfirebase(?:\.cmd|\.js)?\s+([a-z][a-z:-]*)((?:\s+[^\n;&|]+)*)/.exec(command ?? "");
  if (!match) return null;
  const [, sub, rest] = match;
  if (!CHANGING.some((pattern) => pattern.test(sub))) return null;
  const tokens = rest.trim().split(/\s+/).filter(Boolean);
  const parts = ["firebase", sub];
  if (sub.startsWith("apphosting:secrets:") && tokens[0] && !tokens[0].startsWith("-")) parts.push(tokens[0]);
  for (let index = 0; index < tokens.length; index += 1) {
    const flag = tokens[index];
    if (SAFE_FLAGS.includes(flag) && tokens[index + 1]) parts.push(flag, tokens[index + 1]);
  }
  return parts.join(" ");
}

/** succeeded, failed or unknown, from the command output. A failure marker wins over a success marker. */
export function outcomeOf(output) {
  const text = String(output ?? "");
  if (/\bError:|FirebaseError|rollouts? (?:for backend \S+ )?failed|Rollout for backend \S+ failed|Command aborted/i.test(text)) return "failed";
  if (/Deploy complete|Rollout for backend \S+ complete|Successfully (?:created backend|set IAM|migrated)|sucessfully migrated|Created secret|Created new secret version/i.test(text)) return "succeeded";
  return "unknown";
}

export function replaceBetween(text, [start, end], body) {
  const from = text.indexOf(start);
  const to = text.indexOf(end);
  if (from < 0 || to < from) throw new Error(`Markers ${start} / ${end} are missing from the record.`);
  return `${text.slice(0, from + start.length)}\n${body.trim()}\n${text.slice(to)}`;
}

export function appendLogRow(text, row, keep = MAX_LOG_ROWS) {
  const [start, end] = LOG_MARKERS;
  const from = text.indexOf(start);
  const to = text.indexOf(end);
  if (from < 0 || to < from) throw new Error("Log markers are missing from the record.");
  const existing = text.slice(from + start.length, to).split("\n").filter((line) => line.startsWith("| ") && !LOG_HEADER.includes(line) && !line.startsWith("| ---"));
  const rows = [row, ...existing].slice(0, keep);
  return replaceBetween(text, LOG_MARKERS, [...LOG_HEADER, ...rows].join("\n"));
}

const cell = (value) => String(value).replace(/\|/g, "\\|").replace(/\s+/g, " ").trim();
export function logRow({ when, action, result, revision, source }) {
  return `| ${cell(when)} | ${cell(action)} | ${cell(result)} | ${cell(revision)} | ${cell(source)} |`;
}

export function manilaNow(date = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(date).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour === "24" ? "00" : parts.hour}:${parts.minute}`;
}

function git(root, args) {
  try {
    return execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "";
  }
}

export function revisionOf(root) {
  const head = git(root, ["rev-parse", "--short", "HEAD"]) || "unknown";
  const branch = git(root, ["branch", "--show-current"]);
  const dirty = git(root, ["status", "--porcelain"]) ? " + uncommitted changes" : "";
  return `${branch ? `${branch} ` : ""}${head}${dirty}`;
}

const read = (root, file) => {
  try {
    return fs.readFileSync(path.join(root, file), "utf8");
  } catch {
    return null;
  }
};
const pick = (text, pattern) => pattern.exec(text ?? "")?.[1]?.trim().replace(/^["']|["']$/g, "") ?? "not set";

function hashTree(root, dir) {
  const base = path.join(root, dir);
  if (!fs.existsSync(base)) return null;
  const files = fs.readdirSync(base, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => path.join(entry.parentPath ?? entry.path, entry.name)).sort();
  const hash = crypto.createHash("sha256");
  for (const file of files) hash.update(path.relative(base, file).replace(/\\/g, "/")).update(fs.readFileSync(file));
  return hash.digest("hex");
}

/** The env list of apphosting.yaml as { name, kind, availability }. Values are shown only when they are plain, non-key settings. */
export function readEnv(yamlText) {
  const entries = [];
  let current = null;
  for (const line of (yamlText ?? "").split("\n")) {
    const variable = /^\s*-\s*variable:\s*(\S+)/.exec(line);
    if (variable) {
      current = { name: variable[1], kind: "value", detail: "", availability: "" };
      entries.push(current);
      continue;
    }
    if (!current) continue;
    const value = /^\s+value:\s*(.+?)\s*$/.exec(line);
    const secret = /^\s+secret:\s*(\S+)/.exec(line);
    const availability = /^\s+availability:\s*\[(.*)\]/.exec(line);
    if (secret) {
      current.kind = "secret";
      current.detail = secret[1];
    } else if (value) {
      const text = value[1].replace(/^["']|["']$/g, "");
      current.detail = /(KEY|TOKEN|SECRET|PASSWORD)/i.test(current.name) ? "set (public client key, not shown)" : text;
    } else if (availability) {
      current.availability = availability[1].replace(/\s+/g, " ").trim();
    }
  }
  return entries;
}

export function buildConfigSnapshot(root) {
  const app = read(root, "apphosting.yaml");
  const firebase = read(root, "firebase.production.json");
  const dc = read(root, "dataconnect-production/dataconnect.yaml");
  const pkg = JSON.parse(read(root, "package.json") ?? "{}");
  const env = readEnv(app);
  const schemaSync = hashTree(root, "dataconnect/schema") === hashTree(root, "dataconnect-production/schema");
  const connectorSync = hashTree(root, "dataconnect/connector") === hashTree(root, "dataconnect-production/connector");
  const lines = [
    `Generated ${manilaNow()} (Manila) from the files in this repository at ${revisionOf(root)}. Do not edit this section by hand.`,
    "",
    "| Setting | Value |",
    "| --- | --- |",
    `| App Hosting backend | \`${pick(firebase, /"backendId":\s*"([^"]+)"/)}\`, root \`${pick(firebase, /"rootDir":\s*"([^"]+)"/)}\` (\`firebase.production.json\`) |`,
    `| Runtime sizing | cpu ${pick(app, /cpu:\s*(\S+)/)}, memory ${pick(app, /memoryMiB:\s*(\S+)/)} MiB, instances ${pick(app, /minInstances:\s*(\S+)/)} to ${pick(app, /maxInstances:\s*(\S+)/)}, concurrency ${pick(app, /concurrency:\s*(\S+)/)} (\`apphosting.yaml\`) |`,
    `| Node and Next.js | Node ${pkg.engines?.node ?? "not set"}, Next.js ${pkg.dependencies?.next ?? "not set"} (\`package.json\`) |`,
    `| SQL Connect | service \`${pick(dc, /serviceId:\s*(\S+)/)}\`, location \`${pick(dc, /location:\s*(\S+)/)}\`, Cloud SQL instance \`${pick(dc, /instanceId:\s*(\S+)/)}\`, database \`${pick(dc, /database:\s*(\S+)/)}\` |`,
    `| Production schema copy | ${schemaSync ? "in sync with `dataconnect/schema`" : "**OUT OF SYNC with `dataconnect/schema`: re-copy and review the diff before a production deploy**"} |`,
    `| Production connector copy | ${connectorSync ? "in sync with `dataconnect/connector`" : "**OUT OF SYNC with `dataconnect/connector`: re-copy before a production deploy**"} |`,
    `| Restricted mode | ${env.some((item) => item.name === "RESTRICTED_ACCESS") ? "**ON** (\`RESTRICTED_ACCESS\` is set; the site needs a sign-in everywhere)" : "off (public pages are open, protected areas need a sign-in)"} |`,
    "",
    "Environment variables in `apphosting.yaml` (secrets show their Secret Manager name only):",
    "",
    "| Variable | Kind | Value or secret name | Available |",
    "| --- | --- | --- | --- |",
    ...env.map((item) => `| \`${item.name}\` | ${item.kind} | ${item.kind === "secret" ? `\`${item.detail}\`` : item.detail ? `\`${item.detail}\`` : "not set"} | ${item.availability || "default"} |`),
  ];
  return lines.join("\n");
}

export function refreshRecord(root) {
  const file = path.join(root, RECORD);
  const text = fs.readFileSync(file, "utf8");
  fs.writeFileSync(file, replaceBetween(text, CONFIG_MARKERS, buildConfigSnapshot(root)));
}

export function addLogEntry(root, { action, result, source }) {
  const file = path.join(root, RECORD);
  const text = fs.readFileSync(file, "utf8");
  const row = logRow({ when: manilaNow(), action, result, revision: revisionOf(root), source });
  fs.writeFileSync(file, appendLogRow(text, row));
}

function outputOf(response) {
  if (typeof response === "string") return response;
  if (!response || typeof response !== "object") return "";
  return [response.stdout, response.stderr, response.output, response.content].filter((part) => typeof part === "string").join("\n");
}

/** Handles one Claude Code hook call. Never throws, so it can never block a tool. */
export function handleHook(root, payload) {
  const input = payload?.tool_input ?? {};
  if (payload?.tool_name === "Bash") {
    const summary = classifyCommand(input.command);
    if (!summary) return false;
    addLogEntry(root, { action: summary, result: outcomeOf(outputOf(payload.tool_response)), source: "Claude Code session" });
    refreshRecord(root);
    return true;
  }
  if (["Edit", "Write", "MultiEdit"].includes(payload?.tool_name) && CONFIG_FILES.test(String(input.file_path ?? ""))) {
    refreshRecord(root);
    return true;
  }
  return false;
}

function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const args = process.argv.slice(2);
  if (args.includes("--hook")) {
    try {
      handleHook(root, JSON.parse(fs.readFileSync(0, "utf8")));
    } catch (error) {
      process.stderr.write(`deployment record not updated: ${error.message}\n`);
    }
    return;
  }
  const note = args.indexOf("--note");
  if (note >= 0) {
    if (!args[note + 1]) throw new Error('--note needs text, for example --note "Added DNS records at the registrar".');
    addLogEntry(root, { action: args[note + 1], result: "noted", source: "Manual note" });
  }
  refreshRecord(root);
  process.stdout.write(`Updated ${RECORD}\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
