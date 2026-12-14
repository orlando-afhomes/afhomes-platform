# Production Launch Checklist and Run Log

[Production index](README.md) · [Release rehearsal](../02-staging/05-rehearsal.md) · Written 2026-12-07 · Status: **Live** on Firebase App Hosting since the 2026-12-08 cutover. The run log below records what was done and when; the phases above are the original plan.

Revision to deploy: the one that passed the [rehearsal](../02-staging/05-rehearsal.md) (`63b0ca4` plus the owner-committed documentation). Owner = Dos. Agent = Claude. A step marked TO CONFIRM has no verified command yet.

## What stops the run

| Stop | Why | Needs |
| --- | --- | --- |
| Region, database size, backup and recovery settings | `dataconnect/dataconnect.yaml` only holds local values (`afhomes-local`, `asia-southeast1`). The project shows no resource location. | Owner decision |
| Cost of the Cloud SQL server | Creating it is a billable change. | Owner confirms the tier, region and monthly cost in chat |
| Production domain | Needed for Auth, sessions and Turnstile. | Owner decision |
| Restricted-access gate | No restricted mode exists in the code (see Phase 5). | Owner approval of the code change |
| Staff list, roles, passwords and verification codes | The agent cannot type or approve them. | Owner |
| Approved import files and scope | Phase 6 cannot start without them. | Owner |
| Opening access, and deleting any pilot bucket, project or credential | Each needs its own yes at that moment. | Owner |
| Commit and push of the release revision | Git writes need a direct command. | Owner |
| Legal confirmation of the clawback addendum | Needed before real payouts. | Legal, via owner |
| Leader Payroll live release (BA, PA, PB) | Built locally; live flags default off. | Owner calculation sign-off, production schema, flags and deployment command (`docs/tasks/todo.md` Phase 3) |

## Phase 3 · Database ([guide 01](01-database.md))

1. Owner: confirm the owners, billing account, budget alert recipients, region and database size for `afhomes-platform`.
2. Agent (read-only first): `node_modules/.bin/firebase projects:list` shows both projects. The CLI is signed in as the owner. The project's resource location is not specified.
3. Agent, after the cost is confirmed: create the SQL Connect service and the Cloud SQL database through a production Firebase config file (name TO CONFIRM; the repo holds only the local `dataconnect.yaml`).
4. Agent: preview with `firebase dataconnect:sql:diff --project afhomes-platform`. Stop on anything unexpected or destructive. Owner approves the diff.
5. Agent: `firebase dataconnect:sql:migrate`, then `firebase deploy --only dataconnect`, with the same project flags.
6. Agent: apply `dataconnect/security/audit-append.sql` once, then the documented revoke for the app role (role name TO CONFIRM). The file says to rehearse it first, so rehearse it on the first hosted database before real data.
7. Owner and agent: turn on Cloud SQL backups and any approved point-in-time recovery before importing.
8. Verify: schema and connector match the rehearsed revision, constraints, indexes and the audit trigger exist, backups are on, local settings cannot reach production. Record identifiers without credentials.

## Phase 4 · Access ([guide 02](02-access.md))

1. Owner: record the approved roles, sign-in method, access owners, MFA status (deferred in the build) and session length (8 hours decided).
2. Agent: configure Firebase Auth on the approved domain (Authorized domains).
3. Owner: create the first Super Administrator account and set its password. Agent links the staff accounts through the app workflows.
4. Agent: create the runtime service account with only SQL Connect, Auth and Storage access (IAM roles TO CONFIRM). Store `TURNSTILE_SECRET_KEY` and `VERIFY_QUOTA_SECRET` in Secret Manager (names match `apphosting.yaml`).
5. Owner: create the Turnstile widget for the production host.
6. Verify: right roles map to right accounts, wrong-project tokens and disabled accounts are rejected, demo, emulator and pilot logins cannot sign in.

## Phase 5 · Backend and restricted deploy ([guide 03](03-backend.md))

1. **Restricted-access gate: built (2026-12-07, owner approved).** `RESTRICTED_ACCESS=1` in `apphosting.yaml` makes `src/proxy.ts` require a verified session on every page and API on every hostname. The cookie is verified through `GET /api/v1/session`, so a forged cookie fails. Sign-in, `/login`, password reset and static files stay open. Tested in `src/proxy.test.ts` and over real HTTP against the built app. Any signed-in account passes, so the owner creates only approved accounts. Remove the flag at launch.
2. Owner: commit and push the release revision (the owner's direct command).
3. Agent: set the remaining `apphosting.yaml` values, create the App Hosting backend with automatic rollouts off, and deploy that revision. If App Hosting fails the compatibility check, record it and use the Cloud Run fallback (commands TO CONFIRM).
4. Agent: deploy `storage.rules` and set private bucket rules, size and type limits.
5. Agent: run the rehearsal's cloud-only checks listed in [the rehearsal status](../02-staging/05-rehearsal.md).
6. Verify: an unauthorized account cannot reach screens or APIs on either hostname, private files have no public link, safe errors, readiness.

## Phase 6 · Approved imports ([guide 04](04-imports.md))

Blocked until the owner supplies the approved source files, scope, mappings, duplicate policy and expected counts and totals. Then: rehearse locally, take a recovery point, dry run, load, reconcile counts and exact totals, confirm retries do not double-count, owner signs off exceptions.

## Phase 7 · Launch ([guide 05](05-launch.md))

Owner opens access. Agent smoke-tests sign-in, a read-only collections check, a private-file read, public pages, bypass of the official domain, and audit and service logs, then records the launch time, revision and results. On a failed check, pause affected writes and the owner decides rollback or recovery.

## Phase 8 · Operations and pilot retirement ([guide 06](06-operations.md))

Owner names the people for releases, access, billing, backups and incidents. Agent rehearses an isolated restore of the database and of Storage, inventories the Vercel and Supabase pilot, and confirms production has no dependency on it. Owner decides which files to keep and gives a direct command for each retirement action. Deleting any bucket, object, project or credential needs its own yes.

## Run log

| Date | Phase | Result |
| --- | --- | --- |
| 2026-12-07 | 1 · Rehearsal | Verified locally except the items listed as open. See the rehearsal status. |
| 2026-12-07 | 2 · Prep | `apphosting.yaml` and this checklist written. Gate gap found. |
| 2026-12-07 | 3 · Database | **Blocked** on the region, size, cost and domain decisions. Read-only check only: the CLI lists both projects, no resource location set. |
| 2026-12-07 | 3 · Database | Owner chose Singapore (`asia-southeast1`), smallest size, backups and recovery to be switched on right before any import, default Firebase URL first, and confirmed the cost. Created SQL Connect service `afhomes` and Cloud SQL instance `afhomes-prod` (database `afhomes`, no-cost trial) in `afhomes-platform` with `firebase deploy --only dataconnect --config firebase-production.json`. The reviewed diff was 54 tables and 123 indexes on an empty database, with no drops or alters. `firebase dataconnect:sql:migrate` and the connector deploy completed. **Open:** the append-only audit SQL (`dataconnect/security/audit-append.sql`) is not applied (needs a database connection and the app role name); backups and point-in-time recovery are off until the import step, which ends the trial; budget alerts and operators are unconfirmed. `dataconnect-production/` is a copy of `dataconnect/` schema and connectors: re-copy and `diff -r` before every production deploy. |
| 2026-12-07 | 5 · Gate | Restricted-access gate built and verified locally (page 307 to login, API 401, forged cookie 401, signed-in session 200). Not yet deployed. |
| 2026-12-07 | 4-5 · Access and deploy | Web app registered, Email/Password sign-in on, private bucket `afhomes-platform.firebasestorage.app` (asia-southeast1, production rules). App Hosting backend `afhomes` (asia-southeast1, Node 24, local-source deploy through `firebase-production.json`, no GitHub link, no automatic rollouts). `verify-quota-secret` in Secret Manager. Runtime account `firebase-app-hosting-compute` given Storage Object User on the bucket. First rollout failed on a duplicate secret entry in `apphosting.yaml`; the second is live at `afhomes--afhomes-platform.asia-southeast1.hosted.app`. Restricted mode confirmed on the host: pages 307 to `/login`, APIs 401, `/login` 200. **Open:** Cloudflare Turnstile refused the `hosted.app` hostname (shared suffix), so no production widget exists and sign-in fails the robot check; the first Super Administrator account and its production database rows; SQL Connect access from the runtime not yet exercised (needs a sign-in); bucket still uses fine-grained ACLs. |
| 2026-12-07 | 5 · Domain and robot check | Turnstile widget "AFHomes Production" (Cloudflare) covers `platform.afhomes.com.ph` and the default App Hosting host; secret in Secret Manager as `turnstile-secret-key`, site key in `apphosting.yaml`. Third rollout is live and the sign-in page shows the Cloudflare check on the default URL. Custom domain `platform.afhomes.com.ph` added to the backend, status **Needs setup**. DNS records to add where the domain is managed: `A platform.afhomes.com.ph 35.219.201.38`; `TXT platform.afhomes.com.ph fah-claim=00b-02-73f02ab2-f817-4015-b314-0392cb190664`; `CNAME _acme-challenge_ch5bz3kz2inxyfdc.platform.afhomes.com.ph. 00735907-5b56-45b3-bca5-d87bd65419aa.7.authorize.certificatemanager.goog.` Then use Verify records in the Console. After the domain is Connected, add it under Firebase Authentication, Settings, Authorized domains. |
| 2026-12-07 | 4 · First account | Owner added the Firebase Auth user (email and password entered by the owner). Production database now holds the baseline: 10 departments, the protected Super Admin role, one staff record, one active `super_admin` account linked to the Auth user, and the department head set. Written with `firebase dataconnect:execute` and read back. Sign-in on the live host still to be confirmed by the owner. |
| 2026-12-07 | 5 · Live sign-in | Owner signed in on the live host after two fixes found on App Hosting: the cross-site check now accepts the forwarded public address (`src/server/api/origin.ts`), and the restricted-mode session check calls the public address, not the private Cloud Run one (`src/proxy.ts`). Production audit log recorded `session.sign_in` events, so the runtime reads and writes SQL Connect. Still unverified in the cloud: private file upload and download, and the append-only audit lock. |
| 2026-12-07 | 3 · Backups and recovery | Cloud SQL `afhomes-prod`: automated daily backups on (window 11 PM to 3 AM Manila, 7 kept), point-in-time recovery on (7 days of logs), Standard tier, multi-region asia. First automatic backup created 10:38 PM. A restore into an isolated copy has not been rehearsed yet. Google shows a mandatory maintenance notice for 2026-12-11 on this instance. |
| 2026-12-07 | 3 · Audit lock | Applied through Cloud SQL Studio with IAM sign-in, same statements as `dataconnect/security/audit-append.sql`, with the revoke for `firebasewriter_afhomes_public`. Verified by query: trigger present, 2 audit rows kept, that role can no longer update or delete audit rows. |
| 2026-12-07 | 5 · Private files | Owner-approved test on the live host: a throwaway draft customer, a 70-byte PNG upload (201), download through the API as the Super Administrator (200, private no-store), anonymous app request 401, anonymous bucket listing 401 and object read 403. Discarding the draft removed the database row and the bucket object; both read back empty. Audit rows from the test remain by design. |
| 2026-12-07 | 5 · Domain DNS | `afhomes.com.ph` uses ns1/ns2.dns-parking.com. The Hostinger panel asked for a sign-in, so the three records were not added. **Open.** |
| 2026-12-07 | 6 · Imports | **Not started.** Candidate sources exist in the company folder (accreditation and sales-collections workbooks), but no source, scope, mapping or expected totals have been named, and the local import rehearsal is still waiting for them. |
| 2026-12-07 | 7 · Opening access | **Held** by the agent: the Super Administrator password may still be a weak common one, the custom domain is not live, and no data is loaded. |
| 2026-12-07 | 7 · Access opened | After the owner changed the Super Administrator password, `RESTRICTED_ACCESS` was removed from `apphosting.yaml` and the backend redeployed. Probe on the default host: public pages 200 (`/`, `/verify`, `/privacy`, `/login`, public experiences API), `/admin` 307 to `/login`, `/api/v1/customers` 401. Only one account exists and no business data is loaded. Custom domain DNS, imports and the restore rehearsal remain open. |
| 2026-12-08 | 5 · Release flow | PR #2 merged as `103908c`. Firebase App Hosting deployed it automatically to `afhomes-platform`. Recorded smoke checks: `/` and `/login` 200, signed-out `/admin` 307 to login, `/api/v1/customers` 401. |
| 2026-12-08 | 5 · Cutover | Firebase cutover completed at 10:49 (Manila). The fallback backend `afhomes` used the same private bucket and passed smoke checks. |
| 2026-12-08 | 8 · Pilot retirement (partial) | At 11:14 the owner directed retirement of the source-upload backend `afhomes`. Its URL returns 404. The GitHub-connected backend `afhomes-platform` is production. The Vercel and Supabase pilot is still open. |
| 2026-12-13 | 6 · Imports | **Retired by the owner.** Customer, historical receipt and IGP history imports are removed with their routes, tab, permissions and the four import tables. Exports stay. Legacy records will enter through a separately authorized in-app staff history-entry workflow; no workbook upload. Production cleanup and schema migration wait for a separate direct owner command, after every issued IGP Series Number is reserved. |
