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

- Saved at 2026-12-02 16:50 Singapore time (UTC+08:00).
- Repository: C:/Users/SSD-ORLANDO/Documents/Project/afhomes-platform.
- Branch full-stack, HEAD c33749e. Tool: Codex; current model not verified.
- Objective: continue the owner-authorized staging rollout and retest findings QA-001 through QA-016. This turn ran the required read-only referral-code scan after the user said the Firebase quota had reset. Phase: referral scan passed; deployment remains gated by the dirty working tree.
- The session began by restoring the prior snapshot. QA history older than the available conversation is summarized from the saved handoff and project records.

## 2. Current Project State

- All six QA1202 fix phases are implemented locally and recorded in docs/testing/fixes/implementation-log.md. The rollout commit has not been deployed in the QA1202 staging task.
- Staging target: https://afhomes-platform.vercel.app, Firebase afhomes-staging, SQL Connect service afhomes in asia-east1, Cloud SQL instance afhomes-staging-instance.
- The read-only Data Connect scan now succeeds and found zero Member rows, so there are no referral codes to validate. The earlier quota errors and Cloud SQL Studio billing block are historical; billing was not changed.
- The local tree contains the QA fixes, but deployment still requires an owner-committed clean full-stack tree and a recorded commit.

## 3. Important Decisions

- The owner authorized the staging schema push, app deployment, QA retests, and use of their Chrome. Cleanup is authorized only after approval of the exact QA record and number list.
- Require a clean owner-committed full-stack tree, record the exact commit, and scan staging referral codes before applying schema changes. Stop if the scan cannot run, duplicates exist, access is missing, deployment identity does not match, owner sign-in or Turnstile is needed, or there is a critical defect or non-QA data risk.
- Do not deploy production, change secrets, environment variables, or billing, run the referral-code backfill, reset data, or touch protected records. Keep the owner account, all ten departments, settings, closed months, audit history, and issued-number reservations. The owner performs all Git writes and handles passwords and robot checks.

## 4. Completed Work

- Ran a read-only paged query through Firebase Admin SDK executeGraphqlRead against the approved staging target. It selected only member id and referralCode; it printed aggregate counts, not code values.
- Query: query($limit: Int!, $offset: Int!) { members(orderBy: [{ id: ASC }], limit: $limit, offset: $offset) { id referralCode } }.
- Result: 0 members; 0 non-null referral codes; 0 exact duplicate groups; 0 normalized duplicate groups; 0 malformed codes. There were no records to change.
- The first attempt was blocked before the query by this environment's DNS restriction. The same read-only scan succeeded after network access was enabled. No schema push, deployment, staging write, backfill, QA case, or cleanup occurred.
- This /save updates only the snapshot inside workflow/save-session.md.

## 5. Git Working Tree

- Branch full-stack, HEAD c33749e.
- Staged: none.
- Unstaged: workflow/save-session.md+�u���T tracked snapshot edit from this session; it was already modified at the start of this /save because the previous handoff had been updated. This save replaces the snapshot text in that same file.
- Untracked: none. Deleted or renamed: none.
- The owner must handle the modified snapshot file and establish a clean owner-committed tree before deployment. No Git write operations were performed.

## 6. Pending Tasks

- After the owner handles the modified snapshot file, verify the clean working tree and owner-approved commit. The referral-code gate is now clear: staging returned zero members and zero code issues.
- Verify the schema target, push the approved schema to staging, deploy the recorded commit to the staging app, record the Vercel deployment ID and alias, and confirm /login, /verify, and /admin.
- All 16 live cases remain BLOCKED before execution. Use QA1202R2 synthetic records. Update docs/testing/errors.md, docs/testing/run-log.md, and docs/testing/fixes/implementation-log.md with actual evidence. Change a finding's status only after its staging retest passes. Obtain separate list approval before QA cleanup and retain all issued number reservations.
- Stop if the staging identity is wrong, sign-in or Turnstile is required, a critical issue appears, or non-QA data is at risk.

## 7. Verification State

- This session's staging scan passed: 0 members, 0 referral codes, 0 exact/normalized duplicate groups, 0 malformed codes. It queried afhomes-staging / asia-east1 / afhomes with executeGraphqlRead.
- Earlier local verification recorded in the implementation log: focused runs and full local checks passed, including TypeScript, lint, build, and emulator suites. They were not rerun in this session.
- No browser QA cases or general test suites were run in this session. No schema push, deployment, or staging data write was performed.
- Earlier quota errors and the Cloud SQL Studio billing block are superseded for this read-only query only; billing was not changed.

## 8. Next Session Instructions

- First verify git status, branch full-stack, and the owner-approved commit after the owner handles workflow/save-session.md. Do not perform Git writes.
- Then verify the staging schema target and continue only within the previously authorized staging schema push, app deployment, and QA retest scope. The referral-code scan already returned a clean empty result.
- Before live QA, review docs/testing/fixes/implementation-log.md, docs/testing/plan.md, docs/testing/run-log.md, docs/testing/errors.md, docs/testing/fixes/README.md, docs/testing/fixes/07-storage.md, and the cleanup result and README. Keep all passwords, tokens, and credential output out of logs.
- QA gaps to cover explicitly: QA-014's dedicated late-issuance test was not retained; QA-016 sale/account self-approval has code-review coverage only; QA-002's HTTP 404 status was not browser-checked.
- Cleanup needs separate approval for the exact record and issued-number list. Do not enable billing, run the referral backfill, reset data, or touch protected records.
- Keep authentication output out of logs. In an earlier separate staging task, a Firebase CLI login-list command printed cached credentials. Logout was reported before a runtime assertion, so remote revocation was not confirmed. Do not repeat the command or copy any credential material.

## 9. Execution Recommendation

- Phase: QA.
- Recommended next mode: Codex Default within the approved staging scope.
- Current and recommended model: not verified in this interface; saved session recorded GPT-6.2 Sol.
- Effort: high for the live matrix. Ultracode: OFF.
- Token optimization: the referral-code gate is complete; verify the owner-committed tree and resume from the existing QA matrix and run logs.
- Reason: the live cases cover approvals, issued numbers, payments, reversals, and cleanup boundaries.
<!-- SESSION_SNAPSHOT_END -->
