# Save Session â€” Instructions and Latest Snapshot

Authoritative workflow for `/save`. Part A is permanent. A `/save` run replaces only the text between the two snapshot markers in Part B. Never edit Part A, the markers, or anything outside them.

## Part A â€” Permanent instructions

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

## Part B â€” Latest Session Snapshot

<!-- SESSION_SNAPSHOT_START -->
# Latest Session Snapshot

## 1. Session Metadata

- Saved at: 2026-12-03, approximately 21:50 Asia/Singapore.
- Repository: `C:/Users/SSD-ORLANDO/Documents/Project/afhomes-platform`.
- Branch: `full-stack`. HEAD: `d165d6b`.
- Tool: OpenCode; model DeepSeek V4.1 Flash 1017.
- Objective: finish the QA-002 staging retest, close the QA1203 cleanup, and move the QA plan/history.
- Phase: staging QA complete; documentation move complete in the working tree but not committed.
- Context: long session. The moved QA records contain the detailed evidence; no critical context is known to be missing.

## 2. Current Project State

- QA-002 **passes on staging** on deployment `dpl_F5NYDhHXKbXH3oTcSfPsgJiJbftU` (commit `d165d6b`): unknown and archived experience pages return **404**; published pages return **200**.
- All **20 QA findings** are staging-verified. QA-017, QA-018, QA-019 and QA-020 passed on the earlier deployment `dpl_Hpx1UCjSQL9GV8RDYFG96WCgNNUS` (commit `1509b51`).
- The QA1203 test records were removed with targeted deletes after QA-002 passed. Final QA counts are zero; 457 audit events, the two AA reservations, 10 departments, the closed November 2026 month and the owner draft are preserved.
- Reusable test plan: `docs/development/qa-plan.md`. Historical QA records: `docs/implementation/02-full-stack/02-staging/qa-records/`.
- Regular HR/Finance/Clerk browser sign-ins are explicitly deferred by the owner; temporary-session API checks are the QA-020 evidence.
- The security follow-up is complete: the temporary Google OAuth access token expired at approximately 21:37 Asia/Singapore and was local to OpenCode session data, not the repository or deployment.

## 3. Important Decisions

- The corrected QA-002 fix returns the not-found page HTML with an explicit 404 instead of rewriting to `/_not-found`.
- QA-002 was kept open until the corrected deployment returned 404 for missing and archived pages and 200 for published pages.
- QA1203 cleanup was approved only after QA-002 passed, using exact IDs. Audit history, issued-number reservations, departments, the closed month and the owner draft must be preserved.
- Documentation move approved: test plan to `docs/development/qa-plan.md`; findings, run log, fixes and QA README to `docs/implementation/02-full-stack/02-staging/qa-records/`; remove `docs/testing/`.
- The `AGENTS.md` absolute Git rule remains in force. The owner committed `d165d6b`; the agent did not stage, commit or push. The staging deployment was performed at the owner's explicit request.
- No production work, schema change, credential change, staging reset or protected-data change was performed.

## 4. Completed Work

- Corrected `src/proxy.ts` and `src/proxy.test.ts`; the owner committed them as `d165d6b` and the agent deployed that exact commit to staging.
- QA-002 live checks: `/experiences/does-not-exist` 404; unique unknown slug 404; archived `qa1203-retest-experience` 404; `/experiences/smart-wellness-hotel` and `/experiences/hotspring-ecofarm-resort` 200.
- QA-017 position-rate apply passed (201; SVD/VIP/DSC 500 bp saved).
- QA-018 direct sale approval, contract finalization and Approve Deal all returned 409 `rate_missing`; sale stayed pending and contract stayed submitted.
- QA-019 draft/publish/archive copy and behavior passed.
- QA-020 HR/Finance/Clerk 403 and authorized 200 checks passed with temporary sessions.
- Created and applied `scripts/qa1203-cleanup-apply.ts` with targeted IDs. Cleanup deleted 3 QA staff, 5 accounts, 5 Auth users, 2 members, 2 customers, 1 contract, 1 sale, 1 experience, 1 rate setting and 5 role assignments. Final counts for all QA records are zero.
- Moved the QA documentation and updated active links in `docs/README.md`, `docs/implementation/README.md` and the moved files.
- Updated QA status records to show all 20 findings verified.

## 5. Git Working Tree

- Staged: none.
- Unstaged modifications: `docs/README.md`, `docs/implementation/README.md`, `scripts/cleanup-qa1202-staging.ts`, `scripts/cleanup-qa1202r2-staging.ts`, `workflow/save-session.md`.
- Deleted from `docs/testing/`: `README.md`, `errors.md`, `run-log.md`, `plan.md`, and `fixes/` (`06-rollout.md`, `07-storage.md`, `README.md`, `implementation-log.md`).
- Untracked: `docs/development/qa-plan.md`, `docs/implementation/02-full-stack/02-staging/qa-records/` (README, errors, run log and fixes), and `scripts/qa1203-cleanup-apply.ts`.
- `workflow/save-session.md` contains both the earlier path-reference updates and this snapshot.
- Commit `d165d6b` also contains `workflow/save-session.md`, `scripts/cleanup-qa1202r2-staging.ts` and `scripts/qa1203-cleanup-dry-run.ts`; this history was not rewritten.
- The documentation move still needs the owner's review and commit.

## 6. Pending Tasks

- Owner review and commit of the documentation move and link updates.
- Decide whether to keep or remove the untracked `scripts/qa1203-cleanup-apply.ts` cleanup evidence.
- No QA findings remain open. No staging retest remains pending.
- Regular browser sign-ins remain deferred by the owner.
- Optional security hardening only: rotate the staging runtime service-account key if the owner wants strict remediation. The exposed token expired.

## 7. Verification State

- Staging deployment build succeeded; Vercel compiled 167 pages.
- QA-002 live HTTP checks passed after deployment.
- QA-017, QA-018, QA-019 and QA-020 passed on the earlier deployment; QA-020 used temporary sessions.
- QA1203 cleanup dry run matched the approved list; apply reported zero QA records remaining and preserved the 457 audit events, two AA reservations, 10 departments, one closed month and the owner draft.
- `src/proxy.test.ts` 3/3 passed; TypeScript, lint and production build passed before deployment.
- Full emulator suite 170/170 and unit split 1185/1185 passed before the final proxy correction; the full suite was not rerun after that correction.
- Relative Markdown link checker: all links resolve. `docs/testing/` no longer exists.
- `git diff --check`: no whitespace errors; line-ending warnings only.
- Regular browser role sign-ins were not performed. Production, schema and credential changes were not performed.

## 8. Next Session Instructions

- Start with `git status --short`, `git branch --show-current`, and `git rev-parse --short HEAD`.
- Read `docs/development/qa-plan.md` and `docs/implementation/02-full-stack/02-staging/qa-records/README.md`.
- The owner must review and commit the documentation move; do not run Git writes.
- Do not redeploy or reopen the completed QA run unless a new issue is reported.
- Keep the expired-token note in mind; do not reproduce the token or copy local session logs into the repository.
- Re-run the link checker after any further documentation edits.

## 9. Execution Recommendation

- Phase: documentation closeout.
- Recommended next mode: OpenCode Default for owner review and commit.
- Recommended model: current OpenCode model; effort low.
- Ultracode: OFF.
- Token optimization: use this snapshot and the moved QA records; do not reload the full historical QA plan.
- Reason: implementation and staging verification are complete; only the owner-controlled documentation commit remains.
<!-- SESSION_SNAPSHOT_END -->
