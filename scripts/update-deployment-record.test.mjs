import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { CONFIG_MARKERS, LOG_MARKERS, RECORD, appendLogRow, buildConfigSnapshot, classifyCommand, handleHook, logRow, outcomeOf } from "./update-deployment-record.mjs";

test("classifyCommand keeps state-changing Firebase commands and drops file paths", () => {
  assert.equal(
    classifyCommand("cd x && node_modules/.bin/firebase deploy --only apphosting --config firebase.production.json --project afhomes-platform --non-interactive 2>&1 | tail -6"),
    "firebase deploy --only apphosting --config firebase.production.json --project afhomes-platform",
  );
  assert.equal(
    classifyCommand('firebase apphosting:secrets:set turnstile-secret-key --data-file "C:/tmp/secret.txt" --project afhomes-platform'),
    "firebase apphosting:secrets:set turnstile-secret-key --project afhomes-platform",
  );
  assert.equal(classifyCommand("firebase projects:list"), null);
  assert.equal(classifyCommand("firebase dataconnect:execute q.graphql --project afhomes-platform"), null);
  assert.equal(classifyCommand("npm run build"), null);
});

test("outcomeOf lets a failure win over a success marker", () => {
  assert.equal(outcomeOf("+ Deploy complete!"), "succeeded");
  assert.equal(outcomeOf("Rollout for backend afhomes failed.\nError: One or more rollouts failed"), "failed");
  assert.equal(outcomeOf("Rollout for backend afhomes complete!\nError: later problem"), "failed");
  assert.equal(outcomeOf("nothing recognisable"), "unknown");
});

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "afhomes-record-"));
  const write = (file, content) => {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), content);
  };
  write(RECORD, `# Record\n${CONFIG_MARKERS[0]}\nold\n${CONFIG_MARKERS[1]}\n${LOG_MARKERS[0]}\n${LOG_MARKERS[1]}\n`);
  write("package.json", JSON.stringify({ engines: { node: "24.x" }, dependencies: { next: "16.4.5" } }));
  write("firebase.production.json", JSON.stringify({ apphosting: { backendId: "afhomes", rootDir: "./" } }));
  write("dataconnect-production/dataconnect.yaml", 'serviceId: "afhomes"\nlocation: "asia-southeast1"\nschema:\n  datasource:\n    postgresql:\n      database: "afhomes"\n      cloudSql:\n        instanceId: "afhomes-prod"\n');
  write("dataconnect/schema/schema.gql", "type A @table { id: String }");
  write("dataconnect-production/schema/schema.gql", "type A @table { id: String }");
  write("apphosting.yaml", "runConfig:\n  cpu: 1\n  memoryMiB: 1024\n  minInstances: 0\n  maxInstances: 2\n  concurrency: 80\nenv:\n  - variable: FIREBASE_PROJECT_ID\n    value: afhomes-platform\n    availability: [ RUNTIME ]\n  - variable: NEXT_PUBLIC_FIREBASE_API_KEY\n    value: AIzaSecretLookingValue\n  - variable: TURNSTILE_SECRET_KEY\n    secret: turnstile-secret-key\n");
  return { root, record: () => fs.readFileSync(path.join(root, RECORD), "utf8") };
}

test("the snapshot shows settings and secret names, never key values, and flags schema drift", () => {
  const { root } = fixture();
  let snapshot = buildConfigSnapshot(root);
  assert.match(snapshot, /instance `afhomes-prod`/);
  assert.match(snapshot, /\| `TURNSTILE_SECRET_KEY` \| secret \| `turnstile-secret-key`/);
  assert.doesNotMatch(snapshot, /AIzaSecretLookingValue/);
  assert.match(snapshot, /Restricted mode \| off/);
  assert.match(snapshot, /Production schema copy \| in sync/);
  fs.writeFileSync(path.join(root, "dataconnect/schema/schema.gql"), "type B @table { id: String }");
  snapshot = buildConfigSnapshot(root);
  assert.match(snapshot, /OUT OF SYNC with `dataconnect\/schema`/);
});

test("the log is newest first and bounded", () => {
  const empty = `${LOG_MARKERS[0]}\n${LOG_MARKERS[1]}`;
  const rows = ["one", "two", "three"].map((action) => logRow({ when: "t", action, result: "ok", revision: "r", source: "s" }));
  let text = empty;
  for (const row of rows) text = appendLogRow(text, row, 2);
  const lines = text.split("\n").filter((line) => line.startsWith("| ") && !line.startsWith("| ---") && !line.startsWith("| When"));
  assert.equal(lines.length, 2);
  assert.match(lines[0], /three/);
  assert.match(lines[1], /two/);
});

test("the hook logs a deploy, refreshes on a config edit, and ignores everything else", () => {
  const { root, record } = fixture();
  assert.equal(handleHook(root, { tool_name: "Bash", tool_input: { command: "firebase projects:list" } }), false);
  assert.equal(handleHook(root, { tool_name: "Edit", tool_input: { file_path: path.join(root, "src", "a.ts") } }), false);
  assert.equal(handleHook(root, { tool_name: "Bash", tool_input: { command: "firebase deploy --only apphosting --project afhomes-platform" }, tool_response: { stdout: "+ Deploy complete!" } }), true);
  assert.match(record(), /firebase deploy --only apphosting --project afhomes-platform \| succeeded/);
  fs.writeFileSync(path.join(root, "apphosting.yaml"), fs.readFileSync(path.join(root, "apphosting.yaml"), "utf8") + "  - variable: RESTRICTED_ACCESS\n    value: \"1\"\n");
  assert.equal(handleHook(root, { tool_name: "Edit", tool_input: { file_path: "apphosting.yaml" } }), true);
  assert.match(record(), /Restricted mode \| \*\*ON\*\*/);
});
