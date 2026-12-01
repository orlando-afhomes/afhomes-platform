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

- Saved at 2026-12-02 05:28 Singapore time.
- AFHomes Platform repository, branch `full-stack`, HEAD `7ed59a4`.
- Codex with GPT-6.2 Sol. Objective was staging sample-data cleanup and visible verification. Current phase is post-cleanup QA.
- Earlier conversation was compacted. This handoff uses available session records, the cleanup documents, and fresh Git inspection.

## 2. Current Project State

- The Vercel staging app at https://afhomes-platform.vercel.app/admin is connected to Firebase project `afhomes-staging`, SQL Connect service `afhomes` in `asia-east1`, with a private Supabase receipt bucket.
- Staging cleanup was applied and checked. Orlando Dela Cruz is the sole active Super Admin and staff record. All ten approved departments exist.
- Staging has no standalone issued-number reservation table. Old sample AA/VIP allocations are gone and their sequences can be reused on staging.

## 3. Important Decisions

- The owner approved deletion of verified staging samples, all reviewed test audit events including the six previously held, and the 48 sample AA/VIP allocations. This decision applies to staging only.
- Preserve the owner login, SQL account and staff link, protected department role, active Super Admin assignment, and approved settings.
- Follow `AGENTS.md`. The owner controls all Git writes. The prototype branch is frozen and needs an owner-provided editable checkout. This snapshot authorizes no further changes.

## 4. Completed Work

- Rehearsed a private recovery and cleanup in disposable local emulators. The encrypted export restored 2,034 database rows across 51 tables, 18 Auth account links and one receipt file. Temporary passwords were used in the restore check. The recovery reference is in `docs/implementation/cleanup/04b-staging-recovery-rehearsal.md`.
- Removed 1,977 SQL rows on staging, including 789 audit events, plus 17 Firebase Auth sign-ins and one Supabase sample receipt file. One reviewed sample customer had already been discarded. A transaction attempt hit a SQL Connect operation limit and rolled back. Nine smaller transactions then committed with exact count checks.
- Kept a separate local number-reservation implementation and updated the clean seed department list. The prepared schema and compatible app were not deployed in this task.
- Updated `docs/implementation/cleanup/README.md`, the phase guides, the exact removal list, the recovery record, and `04c-staging-cleanup-result.md` under that folder.

## 5. Git Working Tree

- Staged changes: none. Save run changes only this handoff snapshot. Its working-tree modification was already present before the save.
- Unstaged, cleanup-related: `package.json`, `scripts/seed-local-db.ts`, `src/data/seed/organization.ts`, `src/data/seed/organization.test.ts`, and in `src/server/services/` the accreditation, commissions, sales-network, sales-network test, and VIP sequence race test files.
- Unstaged, mixed or generated: both `dataconnect*/schema/schema.gql` files and the five modified `dataconnect/.dataconnect/schema/main/*.gql` files. They include cleanup work and may include concurrent changes. Inspect exact diffs before reuse.
- Unstaged, unrelated or unknown authorship: both Help Center docs, the public privacy and Help Center page files, public registration and session routes, audit types, identity permissions, public-route helper, and emulator test helper. The old public accreditation API route is deleted in the worktree. No Git rename was reported. Preserve these changes.
- Untracked, cleanup-related: the 14 files in `docs/implementation/cleanup/`, `scripts/reserve-issued-numbers.ts`, and both `src/modules/identity/issued-number-reservations*.ts` files.
- Untracked, unrelated or unknown authorship: `src/app/api/v1/public/accreditation/search/`, `src/app/api/v1/settings/`, `src/modules/verify-limit/`, `src/server/security/`, and both `src/server/services/verify-quota*.ts` files.
- No commit, push, Git staging, merge, reset, or deployment was performed in the cleanup and save work.

## 6. Pending Tasks

- Fresh sign-in as Orlando and a new synthetic customer-to-payment flow are pending. Keep the existing clean baseline until the owner authorizes creation of test data on staging.
- Regular localhost cleanup is pending. Prototype cleanup is pending and requires an editable prototype checkout.
- The unrelated changes in the worktree have not been reviewed or verified as part of this task.

## 7. Verification State

- Fresh staging reads confirmed Orlando was active and linked to his protected role. Customers, contracts, sales, receipts, members, memberships, accreditation numbers, audit events, closed months, and month locks had zero rows after cleanup. The reviewed sample receipt was no longer retrievable.
- External Chrome verified the existing Super Admin session. Sales and collections showed ₱0.00 for November 4 through December 2. Pending approvals were zero. Customers, Sales, Payments, Membership, and Audit Logs displayed empty lists. Organization showed ten departments and one staff row for Orlando.
- Earlier cleanup code checks passed 25 emulator suites and 125 tests, plus nine focused unit tests. TypeScript passed. Lint and architecture checks passed with three existing warnings in local inventory scripts. These results predate concurrent worktree changes. A new full suite and production build were not performed in the save run. Original Firebase credential recovery was not tested.

## 8. Next Session Instructions

- Read `AGENTS.md` and `docs/implementation/cleanup/04c-staging-cleanup-result.md`. Check Git status before any edits and preserve unrelated work.
- If asked to continue staging QA, use the staging-connected Vercel app and have Orlando sign in manually if needed. Obtain approval for synthetic data creation before running a new customer-to-payment flow.
- If asked to continue cleanup elsewhere, use `03-localhost-cleanup.md` or `05-prototype-cleanup.md`. Verify the exact target and preserve the owner's data. The staging-only decision about old number allocations and held audits does not apply automatically to other environments.

## 9. Execution Recommendation

- Phase: post-cleanup QA.
- Recommended next mode: Default for Chrome verification and an authorized synthetic walkthrough.
- Recommended model: GPT-6.2 Sol, medium effort. Ultracode off.
- Start from the staging result and test the pending flows. Re-read the full cleanup history only if a finding requires it.

<!-- SESSION_SNAPSHOT_END -->
