import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const configFiles = [".claude/settings.json", ".claude/launch.json"];

function collectScriptPaths(value, found) {
  if (typeof value === "string") {
    for (const match of value.matchAll(/scripts\/[A-Za-z0-9._-]+/g)) found.add(match[0]);
  } else if (Array.isArray(value)) {
    for (const item of value) collectScriptPaths(item, found);
  } else if (value && typeof value === "object") {
    for (const item of Object.values(value)) collectScriptPaths(item, found);
  }
}

test("Claude config references existing scripts", () => {
  let checked = 0;
  for (const relative of configFiles) {
    const found = new Set();
    collectScriptPaths(JSON.parse(fs.readFileSync(path.join(root, relative), "utf8")), found);
    for (const script of found) {
      checked += 1;
      assert.ok(fs.existsSync(path.join(root, script)), `${relative} references a missing script: ${script}`);
    }
  }
  assert.ok(checked > 0, "expected at least one script reference");
});
