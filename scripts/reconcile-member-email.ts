// Checks (and with --apply repairs) Member.normalizedEmail, the column the duplicate-seller-email check reads.
// Dry run by default and exits 1 when any row is wrong. Local demo project by default; --staging for the approved staging project.
// Run: npm run db:reconcile:member-email            (dry run)    npm run db:reconcile:member-email -- --apply
// shortcut: the target guard repeats reconcile-customer-list.ts; share it if a third reconcile script appears.
import { reconcileMemberEmails } from "@/server/services/member-email-column";

const STAGING_PROJECT = "afhomes-staging";
const STAGING = process.argv.includes("--staging");
const PROJECT = process.env.FIREBASE_PROJECT_ID ?? "demo-afhomes";
const HOST = process.env.DATA_CONNECT_EMULATOR_HOST ?? "127.0.0.1:9399";
const apply = process.argv.includes("--apply");
const CONFIRM = process.argv.find((argument) => argument.startsWith("--confirm="))?.slice("--confirm=".length);
if (STAGING) {
  if (PROJECT !== STAGING_PROJECT || process.env.STAGING_PROJECT_ID !== STAGING_PROJECT) throw new Error("Staging reconcile requires the approved staging project.");
  if (process.env.DATA_CONNECT_LOCATION !== "asia-east1" || process.env.DATA_CONNECT_SERVICE_ID !== "afhomes") throw new Error("Staging reconcile requires the approved SQL Connect service.");
  if (process.env.DATA_CONNECT_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST) throw new Error("Staging reconcile cannot use an emulator.");
} else {
  if (!PROJECT.startsWith("demo-")) throw new Error(`Refusing to reconcile project "${PROJECT}": only demo- projects are allowed.`);
  if (!/^(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(HOST)) throw new Error(`Refusing to reconcile host "${HOST}": only the local emulator is allowed.`);
}
if (apply && CONFIRM !== PROJECT) throw new Error(`Applying requires --confirm=${PROJECT}.`);

const report = await reconcileMemberEmails({ apply });
console.log(JSON.stringify({ mode: apply ? "apply" : "dry-run", project: PROJECT, host: STAGING ? "hosted" : HOST, ...report }));
if (report.mismatched > report.repaired) {
  console.log(apply ? "Some rows were skipped because the member changed; run again." : "Mismatches found. Re-run with --apply to repair them.");
  process.exit(1);
}
