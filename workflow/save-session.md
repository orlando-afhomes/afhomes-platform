# Save Session — Instructions and Latest Snapshot

Authoritative workflow for `/save`. Part A is permanent. A `/save` run replaces only the text between the two snapshot markers in Part B. Never edit Part A, the markers, or anything outside them.

## Part A — Permanent instructions

`AGENTS.md` governs. Saving is documentation only: it does not authorize implementation. Never run Git write operations (no add, commit, push, pull, merge, checkout, switch, reset, clean, stash, tag).

### Steps

1. Review the conversation context actually available. If the context was compacted or a file was unreadable, say so in the snapshot. Never fabricate missing context.
2. Extract decisions, instructions, requirements, and approvals; completed and ongoing work; pending tasks, unresolved problems, blockers; architecture and business-rule decisions; files created, modified, or removed this session; verification results, errors, and known failures; the recommended next action.
3. Inspect the working tree with read-only commands only:
   ```bash
   git status --short
   git branch --show-current
   git rev-parse --short HEAD
   git diff --stat
   git diff --cached --stat
   git diff --name-status
   git diff --cached --name-status
   git ls-files --others --exclude-standard
   ```
   Read individual diffs only when needed to understand unfinished changes.
4. Record staged, unstaged, and untracked changes separately. Do not assume every change belongs to this session; mark each as this-session, pre-existing, or unknown.
5. Build the snapshot using the structure below.
6. Edit the file so only the text between the SESSION_SNAPSHOT_START and SESSION_SNAPSHOT_END HTML comment markers in Part B changes (the only literal marker lines are in Part B). Replace the previous snapshot; never append a second one. If either marker is missing, stop and report; do not create markers or edit elsewhere.
7. Read the file back. Confirm the markers occur exactly once each, Part A is unchanged, all nine sections are present, and the content is complete. Report "saved" only after this check passes.
8. If the write is denied or fails, keep the previous snapshot, report the failure, and ask for approval or a mode change. Do not bypass permissions.

### Content rules

- Concise but sufficient to resume without losing critical information. Preserve exact identifiers, decisions, and error text where they matter.
- Reference paths instead of copying documentation, source, large diffs, or conversations.
- Exclude secrets, environment values, credentials, tokens, and unnecessary personal data.
- Distinguish verified facts from assumptions. Write "not performed" for checks that were not run.
- Final reply to the user: files and Git state saved, verification of the readback, limitations. Keep it short.

### Snapshot structure

```markdown
# Latest Session Snapshot

## 1. Session Metadata
- Saved at:
- Repository:
- Branch:
- HEAD:
- Session objective:
- Development phase:

## 2. Current Project State
- Verified implementation status
- Relevant modules and architecture
- Current development focus

## 3. Important Decisions
- Approved decisions
- Business-rule decisions
- Architecture decisions
- Restrictions and assumptions

## 4. Completed Work
- Implemented changes
- Relevant files
- Actual verification results

## 5. Git Working Tree
- Staged changes
- Unstaged changes
- Untracked files
- Deleted or renamed files
- Relevant unfinished work

## 6. Pending Tasks
- Remaining implementation
- Open bugs
- Unresolved decisions
- Blockers

## 7. Verification State
- Tests
- Lint
- Typecheck
- Build
- Browser QA
- Known failures
- Checks not performed

## 8. Next Session Instructions
- Recommended first action
- Relevant files to inspect
- Required approvals
- Important warnings

## 9. Execution Recommendation
- Phase
- Recommended next mode
- Recommended model
- Effort
- Ultracode
- Token optimization
- Reason
```

Use the global Execution Recommendation policy for section 9; do not create a separate routing policy.

## Part B — Latest Session Snapshot

<!-- SESSION_SNAPSHOT_START -->
# Latest Session Snapshot

## 1. Session Metadata
- Saved at: 2026-11-29 14:25 +08:00 (Asia/Manila).
- Repository: afhomes-platform (`C:\Users\SSD-ORLANDO\Documents\Project\afhomes-platform`).
- Branch: `full-stack` (verified).
- HEAD: `ad3c48b` (`ad3c48b3f72e97f47858d48b9aa945710b540ed7`, "feat: add help center and staging documentation", 2026-11-29 11:22:56 +08:00) — unchanged; all staging changes are uncommitted.
- Tool and model: OpenCode; harness reports DeepSeek V4.1 Flash (`opencode-go/deepseek-v4.1-flash`) — not independently verified. Permission mode not verified.
- Context note: this session resumed from the prior Help Center snapshot, performed the Staging v1.0 read-only review, local gate, approved provisioning, and started the staging verification. No compaction during this segment; the Plan-mode interlude made no file changes.
- Session objective: provision and verify Staging v1.0 for `afhomes-staging` (Spark, `asia-east1`) and save a resumable handoff.
- Development phase: Staging v1.0 — hosted project, schema, Auth, and synthetic seed are live; the four v1.0 checks are partly run, with the access check blocked by a verification-script response assumption.

## 2. Current Project State
- `afhomes-staging` (project number `898478989943`) is on the **Spark** plan and already existed before this session; it had no web app, no SQL Connect service, and no Auth users.
- Web app `AFHomes Web` created; Email/Password Auth enabled; public client config captured in `.env.staging`.
- SQL Connect service `afhomes` created in `asia-east1`; Cloud SQL instance `afhomes-staging-instance`; database `afhomes`; schema deployed 2026-11-29. Trial started 2026-11-29 (90 days; exact console expiry still to be copied).
- Dedicated service account `afhomes-staging-runtime@afhomes-staging.iam.gserviceaccount.com` has Firebase Authentication Admin and Firebase SQL Connect API Data Admin (Beta). Its JSON key is at `C:\Users\SSD-ORLANDO\.config\afhomes\staging-service-account.json` (outside the repo; do not copy).
- Synthetic staging seed loaded: 17 user accounts, 15 members, 40 customers, 28 contracts, 28 sales, 84 payments, 3 tier levels, 3 products, 4 payment schemes, 3 experiences, 5 outlets, 20 reference entries, 8 print templates, 19 role assignments, 21 sale adjustments.
- The staging-connected app is running at `http://localhost:3000` (detached hidden console, PID 5628). `/login` returns 200; `/api/v1/session` returns 401 without a session.
- Local emulators remain running on 9099/9399/9199; the local dev server on port 3000 was stopped to free Next's single dev-server lock. The local emulator database was reseeded with fixtures and is intact.
- Architecture unchanged: Next.js App Router, `/api/v1`, centralized server services, Firebase Admin SDK, SQL Connect.

## 3. Important Decisions
- Owner approved Spark trial in `asia-east1`, project `afhomes-staging`, a dedicated service-account key, completing the local gate first, and the full staging setup.
- No billing upgrade: project remains Spark; no App Hosting, Cloud Run, Firebase Storage, Supabase, or Vercel in v1.0.
- The app's SQL Connect region/service are now env-driven; local defaults remain `asia-southeast1` / `afhomes`.
- Staging uses a separate `dataconnect-staging` config and a copy of the reviewed schema; the local `dataconnect/dataconnect.yaml` stays local.
- The app uses raw Admin SDK GraphQL, so no connector deployment is required. The copied `accounts.gql` is stale (`userAccounts` does not compile) and was not deployed.
- The staging seed is guarded by `STAGING_PROJECT_ID` + `--confirm-staging`; it uses the Admin SDK and a staging-only password from `.env.staging`.
- The controlled-failure hook in `src/server/services/common.ts` is inert unless `FIREBASE_PROJECT_ID=afhomes-staging`, `NODE_ENV != production`, and `AFHOMES_STAGING_FAULT` matches an audit action. It has not been exercised yet.
- No Git writes; owner review and commit remain required. Final v1.0 sign-off remains the owner's.

## 4. Completed Work
- Read-only review: `AGENTS.md`, v1.0 guide, staging guides, deployment/database docs, `firebase.json`, `dataconnect/dataconnect.yaml`, `src/server/db.ts`, `src/server/firebase-admin.ts`, `scripts/dev-api.mjs`, `scripts/seed-local-db.ts`, `package.json`.
- Verified official trial terms: Spark 90 days, one instance per project lifetime, ~8,000–8,300 ops/day, 330 MiB egress, no backups/HA/private IP; `asia-southeast1`/`asia-southeast2` not Spark-trial eligible; `asia-east1` eligible.
- Local gate: `npm run db:seed:fixtures` succeeded; full `npm test` 1,253 passed / 7 failed in 5 files; each failing file passed alone with a fresh seed (`views` 7/7, `pilot` 9/9, `reconciliation-f8` 3/3, `session` 11/11, `report-pdf` 2/2 with longer timeout); typecheck, lint (852 files), and build (166 routes) passed.
- Code/config changes: `src/server/db.ts` env-driven connector config; `scripts/dev-api.mjs` `--env` support; `package.json` `dev:staging` and `db:seed:staging`; `scripts/seed-local-db.ts` guarded staging mode; `src/server/services/common.ts` staging fault hook; new `dataconnect-staging/dataconnect.yaml`, `dataconnect-staging/schema/schema.gql`, `dataconnect-staging/connector/*`, and `firebase.staging.json`.
- Firebase: logged in as `orlandodelacruz.afhomes@gmail.com`; inspected `afhomes-staging`; created web app; enabled Email/Password; created SQL Connect service + Spark instance; created service account + key; deployed schema (`dataconnect:sql:migrate --force`, then `deploy --only dataconnect:afhomes:schema`).
- Created untracked `.env.staging` with public config, project/region/service, staging test password, and credential path; no emulator hosts. Verified Data Connect read access and Auth admin access.
- Ran `npm run db:seed:staging` successfully.
- Started the staging app; confirmed `/login` 200 and `/api/v1/session` 401.
- Wrote temporary git-ignored `workflow/staging-v1-verify.mjs` to run access/flow/overlap/fault checks against staging.

## 5. Git Working Tree
- Staged: none.
- Unstaged modified (this session): `package.json`, `scripts/dev-api.mjs`, `scripts/seed-local-db.ts`, `src/server/db.ts`, `src/server/services/common.ts`.
- Pre-existing unstaged: `workflow/save-session.md` (prior `/save`; this run replaces its snapshot).
- Untracked (this session): `dataconnect-staging/connector/accounts.gql`, `dataconnect-staging/connector/connector.yaml`, `dataconnect-staging/dataconnect.yaml`, `dataconnect-staging/schema/schema.gql`, `firebase.staging.json`, `staging-dev.log` (temporary log; delete before commit).
- Ignored/untracked (this session): `.env.staging`, `workflow/staging-v1-verify.mjs`; not shown by `git ls-files --others --exclude-standard`.
- Deleted or renamed: none.
- HEAD remains `ad3c48b`; no commits or branches created by the agent.

## 6. Pending Tasks
- Fix `workflow/staging-v1-verify.mjs` access check: `GET /api/v1/contracts?limit=500` returned no `.items` in the script, so scope selection failed with `A=? B=?`. Inspect the actual response shape/status and rerun access.
- Run the staging flow check: customer → contract → sale approval → Clerk receipt entry → Finance approval → collections delta.
- Run the overlapping-approval check: two simultaneous verifications of one receipt → one 200, one 409, one `PAYMENT_VERIFIED` audit, one counted amount.
- Run the controlled-failure check: restart the staging app with `AFHOMES_STAGING_FAULT=PAYMENT_VERIFIED`, approve a submitted receipt, confirm 500 `staging_fault`, unchanged receipt/contract/collections, and no audit event; restart without the flag.
- Record the tested revision, trial dates, actual results, and blockers in `docs/implementation/02-full-stack/02-staging/v1.0/verification-record.md` (not yet created).
- Owner: review and commit the staging changes; delete `staging-dev.log`; confirm the Spark trial expiry date; final v1.0 sign-off.
- Audit append-only SQL trigger remains unapplied on the Spark instance (no `psql`/Cloud SQL access); v2.0 hardening item.
- Full parallel `npm test` remains red from shared-emulator-DB interference; isolated reruns pass.

## 7. Verification State
- Local: `npm run db:seed:fixtures` succeeded; full `npm test` 1,253 passed / 7 failed in 5 files; failing files pass individually with a fresh seed; typecheck passed; lint/architecture 852 files; build 166 routes.
- Staging connectivity: Data Connect read query succeeded (`tierLevels` 0 before seed); Auth `listUsers` succeeded (0 before seed).
- Staging seed: succeeded with the counts in section 2.
- Staging app: `/login` 200; `/api/v1/session` 401 without a session.
- Access check: **not completed** — script error `No disjoint seeded contract found for the scope check. A=? B=?`; no confirmed product defect yet.
- Flow/overlap/fault checks: **not performed**.
- Browser QA of staging: **not performed**; API-based checks were planned.
- Exact Spark trial expiry: **not recorded**; start date 2026-11-29, 90-day term.

## 8. Next Session Instructions
- First action: run `/load`; confirm branch `full-stack`, HEAD `ad3c48b`, and the working tree. The staging app may still be running on port 3000 (PID 5628).
- Inspect `workflow/staging-v1-verify.mjs` and the actual `GET /api/v1/contracts` response before rerunning access. The script uses real Firebase sign-in and the staging API; it is git-ignored.
- Files to inspect: `dataconnect-staging/dataconnect.yaml`, `dataconnect-staging/schema/schema.gql`, `firebase.staging.json`, `.env.staging` (secret; do not print), `src/server/services/common.ts`, `scripts/seed-local-db.ts`, `scripts/dev-api.mjs`, `src/server/db.ts`.
- Required approvals: owner review/commit; controlled-failure test (in approved scope); cleanup of `staging-dev.log`; final v1.0 sign-off.
- Warnings: `.env.staging` and the service-account key are secrets outside Git; do not print or commit them. Do not reseed staging casually (Spark ~8,000 ops/day). Do not run a second `next dev` while the staging server holds the lock. No Git writes.

## 9. Execution Recommendation
- Phase: Staging v1.0 hosted verification.
- Current mode: Build (harness; permission mode not verified).
- Recommended next mode: QA/verification.
- Current model: harness reports DeepSeek V4.1 Flash — not independently verified.
- Recommended model: Sonnet 5.5, medium.
- Effort: medium.
- Ultracode: OFF.
- Token optimization: targeted reads; use the staging verification script; do not rerun the full local suite or reseed staging; inspect the contracts response once.
- Reason: the hosted project, schema, Auth, seed, and local staging server are ready; the remaining work is the four verification checks and the record, not implementation.
<!-- SESSION_SNAPSHOT_END -->
