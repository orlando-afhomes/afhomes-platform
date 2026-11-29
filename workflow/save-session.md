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
- Saved at: 2026-11-29 17:47 +08:00 (Asia/Manila).
- Repository: afhomes-platform (`C:\Users\SSD-ORLANDO\Documents\Project\afhomes-platform`).
- Branch: `full-stack` (verified).
- HEAD: `08f7b97` (`08f7b976ecd26f00f603c00b1fce8bc852342730`, "feat: add staging environment and concurrency tests", 2026-11-29 17:40 +08:00) — committed by the project owner between this session's `/load` and `/save`.
- Tool and model: OpenCode; harness reports DeepSeek V4.1 Flash (`opencode-go/deepseek-v4.1-flash`) — not independently verified. Permission mode not verified.
- Session objective: restore context with `/load`, then write this handoff with `/save`. No implementation.
- Development phase: Staging v1.0 — hosted steps 1–3 and the verification record have passing evidence on the tested commit; step 4 (hosted preview and private file storage) is not done; owner sign-off pending.
- Context note: this session performed only `/load` (read-only) and `/save`. The reviewed staging work was committed by the owner as `08f7b97` between the two runs; this session did not perform that work. No compaction. The post-commit state below was verified by read-only Git and file reads; hosted results come from the committed verification record and were not re-run.

## 2. Current Project State
- `afhomes-staging` (project number `898478989943`) is on the **Spark** plan, region `asia-east1`, SQL Connect service `afhomes`, Cloud SQL instance `afhomes-staging-instance`. Trial start 2026-11-29; **expiry February 27, 2027** (copied from the console into the verification record).
- Schema for the tested run adds `Contract.vipMonth` + `Contract.vipSequence` with a unique constraint on the pair, and the `MonthLock` table (receipt approval, payout confirmation and month close update the same month row first).
- Staging data is all synthetic. Sixteen past months are closed on staging (2025-03 to 2026-05 and 2026-10); closed months cannot be reopened through the app. Customers, contracts, sales, receipts and six paid commissions from the checks remain.
- Local test emulators are listening now on 9099 (Auth), 9199 (Storage), 9399 (SQL Connect) and 4400 (UI). No app server is listening on port 3000; the staging-connected app is not running (verified 17:47).
- `.env.staging` (secret) and `workflow/staging-v1-verify.mjs` remain git-ignored.
- Review register `docs/review/implementation-review.md`: 14 open, 3 needs verification, 23 resolved; latest review at 2026-11-29T09:21Z covered the emulator readiness fix and the verification record. Register header still cites base commit `ad3c48b` because that review ran before the commit.
- Architecture unchanged: Next.js App Router, `/api/v1`, centralized server services, Firebase Admin SDK, SQL Connect.

## 3. Important Decisions
- Owner approved the Spark plan in `asia-east1`, project `afhomes-staging`, a dedicated service-account key, completing the local gate first, and the full staging setup. No billing upgrade.
- Staging uses a separate `dataconnect-staging` config and a copy of the reviewed schema; the app uses raw Admin SDK GraphQL, so no connector deployment is required. The copied `accounts.gql` is stale and was not deployed.
- The staging seed is now pinned: only literal `afhomes-staging` is accepted, and clearing requires an operator-typed `--confirm-clear=afhomes-staging` (not part of the npm script). It deletes only seed Auth accounts when run against staging.
- The controlled-failure hook is inert unless `FIREBASE_PROJECT_ID=afhomes-staging`, `NODE_ENV != production`, and `AFHOMES_STAGING_FAULT` matches an audit action. It is a test tool only.
- v1.0 now has five steps: project/database, staff access, pilot from the tester's computer, Vercel hosting with private Supabase Storage after owner approval, and the verification record. Step 4 needs owner approval for hosting, billing and external access.
- Open question for the owner: the v1.0 guide asks for Supabase Storage, while `AGENTS.md` section 3 lists private Cloud Storage for Firebase; the documents must agree before step 4.
- The verification record is evidence, not sign-off. Final v1.0 sign-off is the owner's decision.
- No Git writes by agents; the owner commits.

## 4. Completed Work
- This session: `/load` (read-only context check) and `/save` (this snapshot). No code, config or Git changes.
- Committed by the owner in `08f7b97` (45 files), which this session verified by read-only inspection:
  - Staging environment: `dataconnect-staging/*`, `firebase.staging.json`, `firebase.test.json`, `scripts/api-test.env`, `src/server/db.ts` env-driven connector, `scripts/dev-api.mjs` `--env`, `package.json` scripts (`dev:staging`, `db:seed:staging`, `db:seed:test`, `test:emulators`, `emulators:test`).
  - Staging seed guard: `src/data/seed/target-guard.ts` (+ test) and `scripts/seed-local-db.ts`.
  - Monthly VIP reservation and race handling: `src/modules/membership/rules.ts` (`vipMonthPrefix`, `nextVipSequence`), `src/server/services/commissions.ts`, `contracts.ts`, `payments.ts`, `src/server/services/vip-sequence-race.test.ts`.
  - Month-lock race fixes and tests: `src/server/services/month-close-race.test.ts`, `payout-month-lock.test.ts`, related service changes.
  - Emulator test readiness: `scripts/test-emulators.mjs`, `src/server/testing/emulator.ts`, test-config files; `.gitignore` now ignores `.test-emulators-report.json`.
  - `docs/implementation/02-full-stack/02-staging/v1.0/verification-record.md` (new), plus updates to the v1.0 guide, staging docs, `docs/development/testing.md`, and `docs/review/implementation-review.md`.
  - `staging-dev.log` (20 lines) was included in the commit — see section 6.
- Hosted results recorded in the verification record (supplied evidence; not re-run this session): staff access, full sales flow, duplicate receipt approval, forced failure, receipt approval during month close in both orders, and payout confirmation against month close in all three orders all passed. Three contracts issued during the run took November 2026 sequences 4, 5 and 6 with no repeat.
- Local evidence recorded (not re-run this session): typecheck and lint pass (853 files); non-emulator unit tests pass (148 files, 1,166 tests); `test:emulators` refuses when an emulator is down, when fixtures are missing, or when required tests are skipped; the three race suites passed in required mode (3 files, 4 tests); the full emulator command passed (23 files, 109 tests). The practice emulator was left untouched.

## 5. Git Working Tree
- Staged: none.
- Unstaged: `docs/implementation/02-full-stack/02-staging/v1.0/verification-record.md` (3 insertions, 3 deletions). It records the tested commit `08f7b97`, notes that `staging-dev.log` entered the repository, and removes the already-done "commit the reviewed changes" task. Left after the commit; not made in this session.
- Untracked: none (`git ls-files --others --exclude-standard` is empty).
- Deleted or renamed: none.
- Committed this day: `08f7b97` (45 files, includes `staging-dev.log`). `staging-dev.log` is committed and is still not covered by `.gitignore` (finding `IR-E4B70A3FA50B0211` remains Open).
- Ignored, unchanged: `.env.staging` (`.gitignore` line 37), `workflow/staging-v1-verify.mjs` (`/workflow/*`).
- HEAD is `08f7b97`; no commits, branches or tags were created by the agent.

## 6. Pending Tasks
- Owner: commit the `verification-record.md` update.
- Owner: decide whether to remove the committed `staging-dev.log` (20 lines, no keys or tokens when checked) and add a log ignore rule for the Open finding.
- Owner: decide whether the sixteen closed test months and synthetic records on staging are acceptable or should be cleared by a reseed.
- Owner: approve step 4 (Vercel hosting, billing, external access, private storage choice) and then complete the hosted preview, browser walkthrough, and private upload/download/denied-access checks.
- Re-verify and close `IR-3CCCFA34E50E6826` (concurrent VIP issuance): the verification record says the sequence race was found and fixed and `vip-sequence-race.test.ts` passes, but the review register still lists it Open with last verification at 07:09Z.
- Fix `IR-F32A96AB5D11ECDB`: the staging verifier's `countedGross` baseline still builds `month + "-31"`, which is invalid in short months; fix before rerunning the month-close check on February, a 30-day month or December.
- Fix `IR-5EF670164A4DEAD8`: parallel `test:emulators` commands share one temporary report file; the review's remediation priority is a per-command report with cleanup on failure.
- Review before opening a hosted preview (`IR-26AADC64FA6A1D91`, `IR-0C6CE05A904AE294`, `IR-89C7FA4A58A18EA5`, `IR-CAB8690272162FA4`, `IR-E75BF9BD67DCF9FD`, `IR-CB6D563674F2A98F`): sale status concurrency, guarded updates without row-count checks, contract cancellation versus an existing membership, unscoped referral lookup, public-endpoint rate limiting, security headers.
- Audit append-only SQL trigger remains unapplied on the Spark instance (no Cloud SQL access); v2.0 hardening item.
- Load testing not performed; belongs to later hardening.

## 7. Verification State
- This session: read-only Git inspection (`status`, branch, HEAD, diff/stat, untracked list) and targeted file reads only. No tests, lint, typecheck, build or browser QA were run; no servers were started or stopped.
- Hosted staging (recorded, not re-run): access, sales flow, duplicate approval, forced failure, month close versus receipt approval (both orders), payout close (all three orders) pass; collections changed by exactly the counted amounts; the forced failure left the receipt, contract version, audit history and collections unchanged.
- Local (recorded, not re-run): typecheck and lint pass (853 files); 148 non-emulator test files / 1,166 tests pass; required-mode race suites pass; full emulator command 23 files / 109 tests pass.
- Review register (read this session): 14 Open, 3 Needs Verification, 23 Resolved.
- Not performed: hosted Vercel preview, private storage upload/download/denied checks, load testing, and any re-run of the hosted checks in this session.
- Known discrepancy: the record states the VIP sequence race is fixed and tested, while the review register still lists that finding Open; the register was not updated after the race test landed.

## 8. Next Session Instructions
- First action: run `/load`; confirm branch `full-stack` and HEAD `08f7b97`. Expect one unstaged file (`verification-record.md`) until the owner commits it.
- Inspect: `docs/implementation/02-full-stack/02-staging/v1.0/verification-record.md`, `docs/review/implementation-review.md`, `docs/implementation/02-full-stack/02-staging/v1.0/README.md`, `scripts/test-emulators.mjs`, `src/server/services/{vip-sequence-race,month-close-race,payout-month-lock}.test.ts`, and the git-ignored `workflow/staging-v1-verify.mjs` if the hosted checks are rerun.
- Required approvals: owner commit of the record update; step 4 hosting/billing/external access and the storage choice; removal of `staging-dev.log`; any staging reseed; final v1.0 sign-off.
- Warnings: `.env.staging` and the service-account key are secrets outside Git; never print or commit them. Do not reseed staging casually (Spark operation budget). Use the fault hook only against `afhomes-staging`. Do not run two `next dev` processes at once. No Git writes.
- Environment: test emulators are up on 9099/9199/9399/4400; no app server on port 3000. The staging server must be started with `npm run dev:staging` if the hosted checks are rerun.

## 9. Execution Recommendation
- Phase: Plan (step 4 decision and owner approvals).
- Current mode: not verified.
- Recommended next mode: Plan, then QA once step 4 is approved.
- Current model: not verified (harness reports DeepSeek V4.1 Flash; not confirmed).
- Recommended model: Sonnet 5.5, medium — availability not verified in this session.
- Effort: medium.
- Ultracode: OFF.
- Token optimization: targeted reads; treat the verification record as evidence; do not rerun hosted checks, the full suite, or a staging reseed.
- Reason: the remaining work is owner decisions plus the approved hosted-preview and private-storage checks, not code.
<!-- SESSION_SNAPSHOT_END -->
