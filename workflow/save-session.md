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
- Saved at: 2026-12-01 09:23 +08:00 (Asia/Manila).
- Repository: afhomes-platform (`C:\Users\SSD-ORLANDO\Documents\Project\afhomes-platform`).
- Branch: `full-stack` (verified).
- HEAD: `c722bee` (`c722bee3e4b0ca5b28a5a196df6f72aae4bdac95`, "docs: update staging v1.0 verification record"). Tested code commit: `08f7b97` (`08f7b976ecd26f00f603c00b1fce8bc852342730`, "feat: add staging environment and concurrency tests"). Both are owner commits.
- Tool and model: Claude Code; Sonnet 5.5 per environment context (not independently verified). Permission mode not verified.
- Context note: no compaction known. The work spanned more than one session; one session ended and resumed. The Supabase receipt-storage changes in the working tree were made outside this session (author unknown).
- Session objective: fix `npm run test:emulators` so it cannot pass without running, finish the Staging v1.0 verification record (trial expiry, fresh results, commit ID), and review v1.0 sign-off readiness.
- Development phase: Staging v1.0. Steps 1 to 3 (project and database, staff access, pilot from the tester's computer) have passing hosted evidence. Step 4 (private receipt files, then a Vercel preview) is in progress and not verified.

## 2. Current Project State
- Verified: the hosted staging database checks pass on the code of commit `08f7b97`: access, sales flow, duplicate receipt approval, forced failure, month close in both orders, payout confirmation against month close in three orders. Evidence and fingerprint `ea5bbaa4081f8881` are in `docs/implementation/02-full-stack/02-staging/v1.0/verification-record.md`.
- Staging: Firebase project `afhomes-staging`, Spark plan, region `asia-east1`, SQL Connect service `afhomes`, instance `afhomes-staging-instance`. Cloud SQL no-cost trial: the Firebase console says to upgrade by **Feb 27, 2027** to avoid archiving (copied 2026-11-29). Deployed schema includes `Contract.vipMonth` and `vipSequence` (unique pair) and the `MonthLock` table.
- Application changes now in `08f7b97`: monthly VIP Number sequence reserved in the database (`nextVipSequence`, `loadMonthVipNumbers`, `isVipNumberTaken`, retry in receipt approval, recording the signed agreement and re-issuing); `MonthLock` row changed first by receipt approval, payout confirmation and month close (`verifyPayment`, `confirmPayout`, `closeMonth`); staging seed guard (`src/data/seed/target-guard.ts`); fault hook `withFaultCheck` in `src/server/services/common.ts`.
- Test infrastructure: the emulator suites run on a separate disposable emulator instance (Auth 9296, SQL Connect 9596, Storage 9297; `firebase.test.json`, `scripts/api-test.env`, `src/server/testing/emulator.ts`). `npm run test:emulators` (`scripts/test-emulators.mjs`) now fails when an emulator is down, when fixtures are missing, or when a run skipped tests. Ordinary (practice) emulators are 9099, 9399, 9199.
- Current focus (not done by this session): staging-only private Supabase receipt storage, uncommitted (see section 5).

## 3. Important Decisions
- Owner direction recorded in the v1.0 docs (2026-12-01): use Supabase Free for the private receipt pilot on localhost first; the Vercel preview is pending plan eligibility and approval; Firebase Storage remains the production storage provider. `AGENTS.md` section 3 does not yet mention Supabase Storage for staging (verified by search); updating it needs the owner's authorization.
- Month-close races are fixed with a per-month lock row (`MonthLock`), not by retrying alone. A receipt or payout that loses the race counts in the first open month after the closed one.
- Hosted verification uses synthetic data only. Closed staging months cannot be reopened through the app; a staging reseed with `--confirm-clear=afhomes-staging` clears them.
- The staging seed and the forced-failure hook are test tools for `afhomes-staging` only.
- Git: owner commits and pushes only. No agent staging or commits happened.

## 4. Completed Work
- Fixed the two High review findings (seed guard, VIP sequence) and the month-close race, extended the lock to payout confirmation, reproduced each race before its fix.
- Added tests: `vip-sequence.test.ts`, `vip-sequence-race.test.ts`, `month-close-race.test.ts`, `payout-month-lock.test.ts`, `target-guard.test.ts`, `common-fault.test.ts`. Older suites that close months now clear the lock row.
- Made `npm run test:emulators` fail-safe; proved it exits 1 with the disposable emulators stopped; the full command passed on a fresh database: 23 files, 109 tests, none skipped.
- Hosted verifier (git-ignored, `workflow/staging-v1-verify.mjs`) phases: access, flow, overlap, fault, monthclose, payoutclose; stricter month-close assertions; `VERIFY_CLOSE_DELAY_MS` forces the approvals-first ordering. Fresh hosted run on 2026-11-29: all passed.
- Verification record written and committed (`08f7b97`, `c722bee`); review report updated through the verify runs (three findings Resolved).
- Evidence this session: typecheck exit 0; lint passed (853 files); 148 files / 1,166 non-emulator tests passed; emulator suites 23 files / 109 tests passed; hosted checks above.

## 5. Git Working Tree
- Branch `full-stack`, HEAD `c722bee`.
- Staged: none.
- Unstaged (all pre-existing or unknown, none made by this session): `docs/implementation/02-full-stack/02-staging/03-backend-api-and-file-storage.md` (+15, Supabase test steps), `docs/implementation/02-full-stack/02-staging/v1.0/verification-record.md` (+7/-1, "Receipt storage follow-up (2026-12-01)" and the owner direction line), `src/server/repositories/records.ts` (1 line, evidence meta type), `src/server/storage.ts` (+23/-4, Supabase provider branches for upload, download, replace, cleanup).
- Untracked (unknown author): `src/server/supabase-receipts.ts` (server-only Supabase client for the staging bucket, refuses outside `afhomes-staging`), `src/server/receipt-storage.test.ts`.
- Deleted or renamed: none.
- Not tracked or ignored: `.env.staging` (holds secrets, never commit), `workflow/staging-v1-verify.mjs` (git-ignored).
- Committed in `08f7b97` by the owner: `staging-dev.log` (691 bytes, no secrets found); consider removing it from the repository.

## 6. Pending Tasks
- Step 4 of the v1.0 guide: private Supabase receipt files on localhost (live bucket, browser upload and download, denied-access and out-of-scope checks), then the Vercel preview after the owner approves hosting, billing and external access. Not done.
- Review and commit the uncommitted Supabase receipt-storage changes (owner), then update the verification record's tested commit for them and rerun the checks.
- Owner to decide whether `AGENTS.md` section 3 should name Supabase Storage for staging.
- Owner to add the Supabase settings to the ignored `.env.staging` locally (`AFHOMES_RECEIPT_STORAGE`, `SUPABASE_URL`, `SUPABASE_RECEIPT_BUCKET`, `SUPABASE_SECRET_KEY`); the secret must never be shared or committed.
- Open review findings to schedule before opening a hosted preview: sale status changes without a concurrency guard; guarded updates without a row-count check; contract cancellation ignoring an existing membership; unscoped referral lookup; no rate limiting on public endpoints; no security headers (`docs/review/implementation-review.md`).
- Optional: reseed staging to clear 16 closed test months; remove `staging-dev.log` from the repository; the practice emulator holds 48 contracts (20 leftovers from earlier test runs) and was left untouched.
- v1.0 sign-off is not ready; the sign-off is the owner's decision.

## 7. Verification State
- Typecheck, lint, 148-file non-emulator unit tests and the 23-file emulator suites passed on the tree of commit `08f7b97` (run 2026-11-29). They have **not** been rerun on the uncommitted Supabase changes.
- Focused test run now: `src/server/receipt-storage.test.ts` passed (9 tests) with simulated Supabase responses.
- Hosted staging checks passed on the `08f7b97` code. They did not exercise file storage.
- Not performed: live Supabase bucket check, browser upload and download, denied-access checks, Vercel preview, production build, browser QA, load testing, emulator suites and lint on the new storage code.
- Known failures: none open in this session.

## 8. Next Session Instructions
- First action: run `/load`; confirm branch `full-stack`, HEAD (expect `c722bee` or a newer owner commit) and the working tree. Do not overwrite or revert the uncommitted Supabase changes; their author is unknown.
- Read first: `docs/implementation/02-full-stack/02-staging/v1.0/verification-record.md`, `.../v1.0/README.md`, `.../03-backend-api-and-file-storage.md`, `src/server/supabase-receipts.ts`, `src/server/storage.ts`.
- Before accepting the Supabase work: run typecheck, lint, `npm test`, and `npm run test:emulators` (start `npm run emulators:test` and `npm run db:seed:test` first); review the new code against the security rules (private bucket, server-only secret, record-level access, staging-only guard).
- Required approvals: owner commit; hosting, billing and external access for Vercel; any staging reseed; any change to `AGENTS.md`.
- Warnings: no agent Git writes; `.env.staging` holds secrets; hosted checks close staging months irreversibly; the disposable test emulators and the practice emulators are separate; a plain `vitest run` skips emulator suites silently.

## 9. Execution Recommendation
- Phase: QA of step 4 (Supabase receipt storage), then Plan for the Vercel preview.
- Current mode: not verified.
- Recommended next mode: Plan for the Vercel preview and its security review; Build only for approved fixes.
- Current model: Sonnet 5.5 per environment context (not verified).
- Recommended model: Opus 5.5 for the hosted preview and file-storage security review; Sonnet 5.5 for running checks.
- Effort: high.
- Ultracode: OFF.
- Token optimization: start from the verification record; targeted reads of the storage files; run the emulator suites once.
- Reason: step 4 adds external file storage and public hosting, which carry security risk that needs a stronger review than the earlier database checks.
<!-- SESSION_SNAPSHOT_END -->
