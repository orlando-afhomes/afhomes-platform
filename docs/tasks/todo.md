# Current implementation tasks

How this file works: it holds the latest implementation plan and only the work that is not finished. When a task is finished it is removed from this file, and when a new plan is approved it is added here. Last updated: 2026-12-08.

Rules that apply to every phase (`AGENTS.md`): each phase starts only on the owner's yes. Commit, push, release, production migration, deletion and any cloud change each need the owner's direct command. Check read-only first. Report real results.

Releases: Phase 3, Phase 5 fixes and Phase 5b go live together in one release at the end (PR into `release/v1.0`, merged on the owner's command, then production smoke checks).

## Phase 1: Housekeeping (in progress)

Done by OpenCode and waiting for review: `develop` was fast-forwarded to the release merge `5cad7d0`, and the docs commit `38ec8e2` records the pilot retirement and rollout evidence. Not pushed.

- [ ] Optional small docs fix (found in review): `03-production/README.md:16` still says "retire the pilot after cutover approval", and the root roadmap line 3 still says production launch is pending. Update both.
- [ ] Push `develop` to GitHub, on the owner's command after the review.

## Phase 2: Production safety (planned, not started)

Decisions made with the owner:
- Maintenance window: Sunday 1:00 to 5:00 AM Manila.
- Owners: Dos (Orlando Dela Cruz) for database, storage, hosting, deployment, backups, staff access, and outages. Dan Conner (primary, his card pays the Blaze plan) and Ruben Conner for billing.
- Cost control: email alerts only, no spend cap. Budget US$25 per month, set by Dan.
- Deleted-file recovery: 30 days on the private bucket, proven with a test file in a separate folder.

Steps (cloud changes only on the owner's direct command, in the owner's Chrome on project `afhomes-platform`):
- [ ] Cloud SQL `afhomes-prod`: read the 2026-12-11 maintenance notice (date, time, expected downtime). Set the maintenance window to Sunday 1:00 AM Manila. If 2026-12-11 falls in office hours, move it to the next window (Sunday 2026-12-13, 1:00 AM) if Google allows it. After the maintenance, run the production smoke checks and one signed-in read.
- [ ] Budget alerts: find the existing US$25 budget in Cloud Billing (read-only first). Confirm it covers `afhomes-platform`. Set alerts at 50%, 90% and 100% of actual spend, emailed to Dan, Ruben and Dos. No spend cap.
- [ ] File recovery on `afhomes-platform-private`: read the current soft-delete setting, set retention to 30 days, then prove it. Upload a tiny fake file to a `recovery-test/` folder, delete it, restore it, check size and checksum, and remove it again. No app records are touched.
- [ ] Record the results in `docs/implementation/02-full-stack/03-production/06-operations.md` (owners by name and area only, window, budget, 30-day recovery, test result) and in `docs/deployment/deployment-record.md` section 3 item 4. Add `npm run deployment:record` notes for each console change.
- [ ] Owner to provide: Dan's and Ruben's email addresses (not written into the repo) and the correct spelling of their surname for the docs ("Conner" or "Coner").

## Phase 3: Remove dead pilot code (planned)

- [ ] Remove the code that only served the deleted pilot: `src/server/supabase-storage.ts`; the `afhomes-staging`, `AFHOMES_RECEIPT_STORAGE === "supabase"` and `storageProvider: "supabase"` branches in `src/server/storage.ts`, `src/server/services/common.ts` and `src/server/repositories/records.ts`; the Vercel staging block in `src/server/firebase-admin.ts`; `vercel.json`; and their tests. Keep everything production uses.
- [ ] Delete the staging-only scripts (`cleanup-qa1202*`, `qa1203-*`, `perf-fixtures-staging` and similar). Keep the written QA records as history.
- [ ] Verify: `npx tsc --noEmit`, `npm run lint`, `npm run build`, client and module tests, emulator suites. Production behavior unchanged.

## Phase 4: Legacy cloud items (planned)

- [ ] Inspect the original Storage bucket `afhomes-platform.firebasestorage.app` and the isolated Cloud SQL restore instance. Check that nothing production uses references them.
- [ ] If they hold nothing production needs, delete them directly on the owner's command (no export, owner decision).

## Phase 5: Workflow testing on local emulators (planned)

- [ ] Browser checks as all roles (Clerk, Finance, Administrator, Super Admin, HR, sellers): receipts, month close, payouts, Allowance Review, PDF printing, keyboard use, unsaved-changes prompts.
- [ ] Report totals checked against hand-worked test cases built from the business-rule examples.
- [ ] Two hosted database checks (many requests at once, and rejecting a token from another Firebase project) as a short, off-hours production test that the owner approves.
- [ ] Fix what fails, one small task at a time.
- [ ] Record the clawback addendum as approved by the company president (no date given) in doc 08, the decision register and `deployment-record.md` section 3 item 3. Real payouts are not blocked by Legal.

## Phase 5b: Early commission payout button (new feature, after Phase 5)

- [ ] Add a button to pay a commission that has already been released by the 40% rule, at any time, without waiting for the month-end payout list. Automatic release at 40% stays unchanged. Unreleased commissions cannot be paid early.
- [ ] Who can use it: Finance, Administrator, Super Admin and any role the owner grants a new permission (for example `commission.payout.early`).
- [ ] One step: the button records the payment (date, method, reference, optional proof, reason) and marks it Paid at once.
- [ ] Open clawback balances of that seller are deducted first, same rule as the month-end list.
- [ ] Safety: audit entry, duplicate-payout protection, and an early-paid commission is excluded from later month-end payout lists.
- [ ] Update doc 08 with a dated owner amendment.
- [ ] Tests: permission, unreleased commission refused, offset math, no double payment, list exclusion.

## Phase 6: Excel workbook replacement (on hold, waits for the owner's company consultation)

- [ ] Remove all Excel imports from the app later (customer import, receipt-history import, property-sales history import). Exports stay. Database import tables (`ReceiptImportBatch`, `CustomerImportJob`, `CustomerImportRow`, `IgpHistoryBatch`) are dropped only by a separately approved production migration. The Monthly Check loses its `imported_receipts` measure. Rulings R11 (2026-11-12) must be superseded in docs 07, 11, 12, 06, 09 and 14.
- [ ] Bring in old data in two ways: an owner-only Claude loader skill that loads batch by batch and can be repeated and resumed, and a fast staff history-entry screen with one approval per batch.
- [ ] Scope: IST and OST accreditation and VIP sales with their existing card numbers, from January 2025 to the newest row. No old commissions, payouts or allowances. App totals must match the workbooks.
- [ ] Open: how much receipt detail to bring in (every receipt, total paid only, or none).
- [ ] Gaps to weigh then: later IGP receipts and IGP commissions are not built; allowance payout, ledger and payroll; reviews-due list; IST monthly summary; exports for payout list, roster, IGP, clawbacks and allowances; scheduled jobs and reminders; a management dashboard.

## Phase 7: Custom domain (last, separate task)

- [ ] Follow the procedure in `docs/deployment/deployment-record.md` section 3 item 1 for `platform.afhomes.com.ph`. Only the owner can sign in to Hostinger to add the DNS records.
