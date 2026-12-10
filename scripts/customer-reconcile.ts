// Checks (and with --apply repairs) the createdOn and listRank columns the Customers SQL list sorts on.
// Dry run by default and exits 1 when any row is wrong, so it works as a release gate. Local demo projects only.
// Run: npm run db:reconcile:customer-list            (dry run)    npm run db:reconcile:customer-list -- --apply
import { reconcileCustomerListColumns } from "@/server/services/customer-list-columns";

const PROJECT = process.env.FIREBASE_PROJECT_ID ?? "demo-afhomes";
const HOST = process.env.DATA_CONNECT_EMULATOR_HOST ?? "127.0.0.1:9399";
const apply = process.argv.includes("--apply");
const CONFIRM = process.argv.find((argument) => argument.startsWith("--confirm="))?.slice("--confirm=".length);
if (!PROJECT.startsWith("demo-")) throw new Error(`Refusing to reconcile project "${PROJECT}": only demo- projects are allowed.`);
if (!/^(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(HOST)) throw new Error(`Refusing to reconcile host "${HOST}": only the local emulator is allowed.`);
if (apply && CONFIRM !== PROJECT) throw new Error(`Applying requires --confirm=${PROJECT}.`);

const report = await reconcileCustomerListColumns({ apply });
console.log(JSON.stringify({ mode: apply ? "apply" : "dry-run", project: PROJECT, host: HOST, ...report }));
if (report.mismatched > report.repaired) {
  console.log(apply ? "Some rows were skipped because the customer changed; run again." : "Mismatches found. Re-run with --apply to repair them.");
  process.exit(1);
}
