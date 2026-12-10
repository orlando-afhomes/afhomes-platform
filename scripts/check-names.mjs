// Enforces the file and folder naming rule in AGENTS.md section 8:
// project-authored files and folders use lowercase kebab-case with at most two words.
// Usage: node scripts/check-names.mjs
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const skip = /^(node_modules|\.git|\.next|dist|coverage|\.firebase|emulator-data|public\/images)(\/|$)/;
const allowFile = path.join(root, "naming-ignore.json");

let allow = [];
if (fs.existsSync(allowFile)) {
  const parsed = JSON.parse(fs.readFileSync(allowFile, "utf8"));
  allow = Array.isArray(parsed.allow) ? parsed.allow : [];
}
const allowed = new Map(allow.filter((entry) => entry && entry.path).map((entry) => [entry.path, entry]));
const used = new Set();

const markers = /\.(test|spec|generated|config|fixture|stories)$/i;
const standard = new Set([
  "README.md",
  "AGENTS.md",
  "CLAUDE.md",
  "SKILL.md",
  "LICENSE",
  "LICENSE.md",
  "CHANGELOG.md",
  "CONTRIBUTING.md",
  "SECURITY.md",
]);
const format = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function baseName(name, isDirectory) {
  let base = name;
  if (!isDirectory) {
    base = base.replace(/\.[^.]*$/, "");
    base = base.replace(/\.d$/i, "");
    while (markers.test(base)) base = base.replace(markers, "");
  }
  return base;
}

function routeSyntax(name) {
  return /^\[.+\]$/.test(name) || /^\(.+\)$/.test(name);
}

const violations = [];
const entries = [];

function walk(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const abs = path.join(directory, entry.name);
    const rel = path.relative(root, abs).replace(/\\/g, "/");
    if (skip.test(rel)) continue;
    const isDirectory = entry.isDirectory();
    entries.push({ rel, name: entry.name, isDirectory });
    if (isDirectory) walk(abs);
  }
}

walk(root);

for (const { rel, name, isDirectory } of entries) {
  if (allowed.has(rel)) {
    used.add(rel);
    continue;
  }
  if (standard.has(name)) continue;
  if (name.startsWith(".")) continue;

  const base = baseName(name, isDirectory);
  if (!base || routeSyntax(base)) continue;

  const raw = base.split(/[-_.\s]+/).filter(Boolean);
  const tokens = raw.filter((token, index) => !(index === 0 && /^\d+$/.test(token)));
  const problems = [];
  if (tokens.length > 2) problems.push(`too many words: ${tokens.join("-")}`);
  if (!format.test(base)) problems.push("not lowercase kebab-case");
  if (problems.length) violations.push({ rel, reason: problems.join("; ") });
}

for (const { rel, reason } of violations) {
  console.log(`${rel}: ${reason}`);
}

for (const rel of allowed.keys()) {
  if (used.has(rel)) continue;
  const entry = allowed.get(rel);
  const reason = entry.reason ? ` (${entry.reason})` : "";
  console.warn(`warning: stale allowlist entry, not currently a violation: ${rel}${reason}`);
}

if (violations.length) {
  console.error(
    `check-names: ${violations.length} name violation(s). Rename to one or two lowercase kebab-case words, or add an owner-approved entry to naming-ignore.json.`,
  );
  process.exit(1);
}

console.log("check-names: no violations.");
