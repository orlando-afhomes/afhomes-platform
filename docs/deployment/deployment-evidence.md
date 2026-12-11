# AFHomes Deployment Evidence

The production release procedure is in the [deployment runbook](deployment-record.md).

## Generated configuration


<!-- DEPLOYMENT_CONFIG_START -->
Generated 2026-12-08 20:09 (Manila) from the files in this repository at develop ecab3d4 + uncommitted changes. Do not edit this section by hand.

| Setting | Value |
| --- | --- |
| Runtime sizing | cpu 1, memory 1024 MiB, instances 0 to 2, concurrency 80 (`apphosting.yaml`) |
| Node and Next.js | Node 24.x, Next.js 16.4.5 (`package.json`) |
| SQL Connect | service `afhomes`, location `asia-southeast1`, Cloud SQL instance `afhomes-prod`, database `afhomes` |
| Production schema copy | in sync with `dataconnect/schema` |
| Production connector copy | in sync with `dataconnect/connector` |
| Restricted mode | off (public pages are open, protected areas need a sign-in) |

Environment variables in `apphosting.yaml` (secrets show their Secret Manager name only):

| Variable | Kind | Value or secret name | Available |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | value | `afhomes-platform` | BUILD, RUNTIME |
| `FIREBASE_PROJECT_ID` | value | `afhomes-platform` | RUNTIME |
| `VERIFY_QUOTA_SECRET` | secret | `verify-quota-secret` | default |
| `NEXT_PUBLIC_FIREBASE_API_KEY` | value | `set (public client key, not shown)` | BUILD, RUNTIME |
| `FIREBASE_STORAGE_BUCKET` | value | `afhomes-platform-private` | RUNTIME |
| `DATA_CONNECT_SERVICE_ID` | value | `afhomes` | RUNTIME |
| `DATA_CONNECT_LOCATION` | value | `asia-southeast1` | RUNTIME |
| `TURNSTILE_SECRET_KEY` | secret | `turnstile-secret-key` | default |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | value | `set (public client key, not shown)` | BUILD, RUNTIME |
<!-- DEPLOYMENT_CONFIG_END -->

## Deployment activity


<!-- DEPLOYMENT_LOG_START -->
| When (Manila) | Action | Result | Revision | Source |
| --- | --- | --- | --- | --- |
| 2026-12-11 01:57 | Owner-directed release without PR: `release/v1.0` fast-forwarded to `d8b0cff`; App Hosting build-2026-12-10-003 is Current. Smoke checks: `/` 200, `/login` 200, signed-out `/admin` 307, `/api/v1/customers` 401, `/api/v1/audit` 401, removed cleanup candidates endpoint 404. Signed-in read-only check: Data Cleanup has no Records table and keeps the delete notes table; Audit Logs shows the tick column because the owner's existing Testing mode is On (updated 2026-12-11 00:25 Manila) and no events were deleted; Customers is empty. Browser console had no errors. No database migration or production record change was made. | noted | develop d8b0cff | Manual note || 2026-12-11 00:20 | Signed-in production smoke test (owner session, read-only): Dashboard, Data Cleanup, Roles, Audit Logs and Commissions loaded. Data Cleanup showed Testing mode Off with no tick/delete/clear-note controls; signed-in candidates API returned 200 with an empty page and the fake commission evidence request returned 404. Role grid disabled Dashboard, Reports and Audit Logs Create/Edit/Delete; Select all showed 79 of 79 and left those view-only boxes unchecked. Audit Logs showed 13 read-only events. Browser console had no errors, only CSS preload warnings. No production records were changed. | noted | develop 8c66883 + uncommitted evidence | Manual note |
| 2026-12-10 23:57 | Owner-directed release without PR: `release/v1.0` fast-forwarded to `8c66883`. GitHub rejected the normal push twice with Internal Server Error, so the same fast-forward ref update was applied through the GitHub API. App Hosting build-2026-12-10-002 is Current. Smoke checks: `/` 200, `/login` 200, signed-out `/admin` 307 to login, `/api/v1/customers` 401, new cleanup candidates endpoint 401, new commission evidence endpoint 401. | noted | develop 8c66883 | Manual note |
| 2026-12-10 23:36 | Owner-approved production database update through Cloud SQL Studio: replaced the purge_record guard so DELETE is allowed for the Super Administrator note-removal path and UPDATE stays refused; confirmed `firebasewriter_afhomes_public` has DELETE. Rehearsal with a temporary sentinel row: UPDATE failed with the new message, DELETE succeeded, sentinel removed (0 left). Backups: latest automatic 2026-12-09 23:20, point-in-time recovery enabled. No schema or table-data migration. | noted | develop 3397cb5 | Manual note |
| 2026-12-08 20:09 | Release ecab3d4 (build-2026-12-08-012) is Current: Payout Early (commission.payout.early). Smoke checks: / 200, /login 200, /login/sales 200, /admin 307, /api/v1/customers 401, /api/v1/staff/self 401. The production browser session had expired, so the new role form was not opened on production. | noted | develop ecab3d4 + uncommitted changes | Manual note |
| 2026-12-08 20:02 | Renamed the special permission and action label to Payout Early. | noted | develop 4fe2a8b + uncommitted changes | Manual note |
| 2026-12-08 19:59 | Phase 5b built in develop (not released): commission.payout.early permission (Finance, Administrator, Super Admin; grantable to department roles as a special permission stored as op:commission.payout.early, no database change), one-step Pay Early with payback offset, audit events, duplicate guard, list exclusion; doc 08, doc 01 and permission matrix amended. Verified: tsc, eslint, architecture check, client tests 1375 pass, emulator suites 212 pass, build, browser check on test emulators (Pay Early paid PHP 5,000; role created with the special permission). | noted | develop 4fe2a8b + uncommitted changes | Manual note |
| 2026-12-08 19:23 | Release bc9a6e7 (build-2026-12-08-010) is Current: bulk Record Payouts fix, hand-worked and company training exercise tests. Smoke checks: / 200, /login 200, /login/sales 200, /admin 307, /api/v1/customers 401, /api/v1/staff/self 401. Phase 5 closed. | noted | develop bc9a6e7 + uncommitted changes | Manual note |
| 2026-12-08 19:11 | Phase 5 production database checks (owner-approved, safe checks only): 60 parallel authenticated reads all 200 (single request about 370 ms; 40 in parallel p50 2.5 s, max 4.1 s); 20 parallel identical-key invalid writes gave 7x 422 and 13x 409 request_in_progress, no 5xx, no records; five forged or other-project session cookies refused with 401; report PDF preview works on production (one audit row REPORT_EXPORTED written). Company Training Exercises (v1.2) Sept 2026 answers reproduced by new test. | noted | develop f206bb4 + uncommitted changes | Manual note |
| 2026-12-08 19:08 | Phase 5 step 1 finished on test emulators: commission payout flow clicked through as Finance (approve list, record payouts, confirm: PHP 7,000 = 5,000 + 2,000 matches hand calc). Found and fixed a real bug in develop (not yet released): bulk Record Payouts sent kind and ids to the single-payout endpoint and always failed with 422; now sends only payout fields (test added). SVD, SSM, SM and multi-role sign-ins checked: nested team scopes (24, 20, 17 contracts). Test database now holds a closed Nov 2026 and a paid payout list (reseed before running suites again). | noted | develop f206bb4 + uncommitted changes | Manual note |
| 2026-12-08 17:58 | Phase 5 follow-ups (owner decisions, develop only, not released): removed GSD Scan Member QR button; Allowance Review discard prompt; report PDF assets fetched by plain address (verified: PDF preview renders without workaround); deleted dataconnect-staging/ and firebase.staging.json. Verified: tsc, eslint, architecture check, build, client tests 1360 pass, emulator suites 208 pass earlier on same code base, browser check of prompt (Cancel keeps entries, Discard leaves). | noted | develop ca50dfe + uncommitted changes | Manual note |
| 2026-12-08 17:36 | Phase 5 browser pass (owner-approved) on disposable test emulators, production-mode build at localhost:3100: Finance, Administrator, Super Admin, Clerk, HR, GSD, 2 OST sellers, deactivated account checked; receipt verify, month close (Nov: sales 870,000, net collections 560,000 match independent sums), Allowance Review, PDF preview, keyboard and discard prompts passed. Test database reseeded afterwards; emulator suites 208 pass. Findings in docs/tasks/todo.md. No production change. | noted | develop ca50dfe + uncommitted changes | Manual note |
| 2026-12-08 17:09 | Phase 5 step: added src/modules/reports/hand-totals.test.ts (20 hand-worked cases from docs 07, 08, 11, 13: 25% and 40% thresholds, period collections, reversals, team sales, price amendment, clawback set-off, allowances). All pass; tsc, eslint and architecture check clean. Test-only change, not committed. | noted | develop ca50dfe + uncommitted changes | Manual note |
| 2026-12-08 17:00 | Phase 4 (owner-approved, Chrome): deleted empty Storage bucket afhomes-platform.firebasestorage.app (0 objects; soft-delete 7 days) and Cloud SQL instance afhomes-platform-restore-check (no final backup). Production smoke checks passed afterwards; afhomes-prod and afhomes-platform-private untouched. | noted | develop 0c940f4 + uncommitted changes | Manual note |
| 2026-12-08 16:56 | Release 0c940f4 (build-2026-12-08-007) is Current. Live upload test on production (owner-approved, Super Admin session): 9.5 MB PNG staff photo upload 201, read back 200 byte-for-byte (image/png, private no-store), signed-out read 401, 11 MB upload 413. Test photo cleared (old URL 404). Receipt and ID-image uploads not tested live: production has no payment or customer records; covered by emulator suites (208 pass). | noted | develop 0c940f4 | Manual note |
| 2026-12-08 16:49 | Phase 3 (owner-approved): removed dead pilot code from develop working tree (supabase-storage, afhomes-staging/Vercel branches, vercel.json, .vercelignore, staging scripts, staging seed/reconcile modes). Verified: tsc, eslint src+scripts, architecture check, build, client tests 1339 pass, emulator suites 208 pass. Not committed, not released. | noted | develop f4eb8b9 + uncommitted changes | Manual note |
| 2026-12-08 16:27 | Phase 2 production safety (owner-approved, Chrome): Cloud SQL afhomes-prod maintenance window set to Sunday 1:00-2:00 AM GMT+8; owner maintenance email on; budget 'Firebase Project afhomes-platform' US$25 (50/90/100%) now also emails project owners; bucket afhomes-platform-private soft delete 7 -> 30 days; restore test passed (49 B file in recovery-test/, MD5 14d3b464357fdf19f216f14bb3c2b7ac), file deleted again. | noted | develop 6707780 + uncommitted changes | Manual note |
| 2026-12-08 14:35 | Live 10 MB upload test on production (owner-approved): signed in as Super Admin, staff photo upload of 9.5 MB PNG returned 201 and read back byte-for-byte (200, image/png, private no-store); signed-out read 401; 11 MB upload rejected 413 with the 10 MB message. Test photo then cleared (old URL 404, profile photo empty). Audit rows remain by design. | noted | develop 876d2f5 + uncommitted changes | Manual note |
| 2026-12-08 14:32 | PR #4 merged into release/v1.0 as 5cad7d0 (owner-directed administrator bypass merge after Verify release passed). Firebase App Hosting rolled it out automatically and it is the live rollout. Smoke checks: / 200, /login 200, /admin 307, /api/v1/customers 401. Release includes the 10 MB image upload limit. Live 10 MB upload not yet tested. | noted | develop 876d2f5 | Manual note |
| 2026-12-08 14:16 | Owner-directed deletion of pilot services: Vercel project afhomes-platform, Supabase project afhomes-platform (empty database, 3 staging buckets), and Firebase project afhomes-staging (restorable about 30 days). Production smoke checks passed afterwards; the old Vercel URL returns 404. jad-realty projects untouched. | noted | develop d6b29b4 + uncommitted changes | Manual note |
| 2026-12-08 11:14 | Owner-directed retirement of source-upload backend afhomes. The original URL returns 404 and the GitHub production backend passed smoke checks. | noted | develop 8885a73 + uncommitted changes | Manual note |
| 2026-12-08 10:49 | Firebase cutover completed. GitHub release 103908c automatically deployed to afhomes-platform. Fallback afhomes uses the same private bucket and passed smoke checks. | noted | develop cec2684 + uncommitted changes | Manual note |
| 2026-12-07 23:07 | Automatic deployment record started: configuration snapshot and activity log are now generated by scripts/deployment-record.mjs. | noted | develop 65163b9 + uncommitted changes | Manual note |
<!-- DEPLOYMENT_LOG_END -->

