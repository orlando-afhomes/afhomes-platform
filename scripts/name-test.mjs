import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const checker = path.join(repoRoot, "scripts", "check-names.mjs");

function run(names, allow = []) {
  const dir = mkdtempSync(path.join(tmpdir(), "afhomes-name-"));
  try {
    if (allow.length) {
      writeFileSync(
        path.join(dir, "naming-ignore.json"),
        JSON.stringify({ allow: allow.map((entry) => ({ path: entry, reason: "test" })) }),
      );
    }
    for (const name of names) {
      const abs = path.join(dir, name);
      mkdirSync(path.dirname(abs), { recursive: true });
      writeFileSync(abs, "x");
    }
    const result = spawnSync(process.execPath, [checker], { cwd: dir, encoding: "utf8" });
    return { status: result.status, output: `${result.stdout}${result.stderr}` };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("accepts valid two-word names and standard files", () => {
  const result = run([
    "record-dialog.test.tsx",
    "use-confirm.ts",
    "psgc-data.generated.ts",
    "next-env.d.ts",
    "README.md",
    "docs/README.md",
    "SKILL.md",
    "02-full-stack/01-localhost/page.ts",
    "src/app/(public)/experiences/[slug]/page.tsx",
    "src/app/api/v1/customers/[id]/id-image/[fileId]/route.ts",
  ]);
  assert.equal(result.status, 0, result.output);
});

test("rejects camelCase names", () => {
  const result = run(["CustomerDetail.tsx"]);
  assert.equal(result.status, 1, result.output);
  assert.match(result.output, /CustomerDetail\.tsx/);
});

test("rejects underscore names", () => {
  const result = run(["customer_detail.tsx"]);
  assert.equal(result.status, 1, result.output);
  assert.match(result.output, /customer_detail\.tsx/);
});

test("rejects internal dots", () => {
  const result = run(["customer.detail.ts"]);
  assert.equal(result.status, 1, result.output);
  assert.match(result.output, /customer\.detail\.ts/);
});

test("rejects double hyphens and trailing hyphens", () => {
  const doubled = run(["customer--detail.ts"]);
  assert.equal(doubled.status, 1, doubled.output);
  assert.match(doubled.output, /customer--detail\.ts/);
  const trailing = run(["customer-.ts"]);
  assert.equal(trailing.status, 1, trailing.output);
  assert.match(trailing.output, /customer-\.ts/);
});

test("rejects a number in the middle of a name", () => {
  const result = run(["phase-2-review.ts"]);
  assert.equal(result.status, 1, result.output);
  assert.match(result.output, /phase-2-review\.ts/);
});

test("rejects three words and three-word hooks", () => {
  const words = run(["three-word-name.ts"]);
  assert.equal(words.status, 1, words.output);
  assert.match(words.output, /three-word-name\.ts/);
  const hook = run(["use-confirm-run.ts"]);
  assert.equal(hook.status, 1, hook.output);
  assert.match(hook.output, /use-confirm-run\.ts/);
});

test("accepts a leading ordering number", () => {
  const result = run(["02-customer.ts", "02-full-stack/01-localhost/page.ts"]);
  assert.equal(result.status, 0, result.output);
});

test("honors owner-approved allowlist entries", () => {
  const result = run(["allowed/three-word-name.ts"], ["allowed/three-word-name.ts"]);
  assert.equal(result.status, 0, result.output);
});
