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
- Saved at: 2026-12-11 (Asia/Manila), after the Data Cleanup/list-deletion release and production verification.
- Repository: `afhomes-platform` (`C:/Users/SSD-ORLANDO/Documents/Project/afhomes-platform`).
- Branch: `orlando/develop`; HEAD: `166683c`; working tree has only this snapshot file modified.
- Tool/model: OpenCode (DeepSeek V4.1 Flash).
- Session objective: finish the owner's Data Cleanup/list-deletion fixes, run the implementation review, then commit/push/merge and deploy when directly commanded.
- Development phase: post-release verification and maintenance.
- Context note: earlier conversation was compacted; facts below are from the current session and the canonical report, not re-verified beyond the stated checks.

## 2. Current Project State
- Heads: `orlando/develop`, `develop`, `claud/develop` = `166683c`; `release/v1.0` = `d8b0cff`; all match origin.
- Production is live on `d8b0cff`; App Hosting rollout `build-2026-12-10-003` is Current for backend `afhomes-platform`.
- Production URL: `https://afhomes-platform--afhomes-platform.asia-southeast1.hosted.app`.
- Data Cleanup now has no Records table; permanent delete is done from Customers, Sales, Sales Network, Staff, Finance receipts, contract receipts and Audit Logs.
- `docs/review/implementation-review.md`: 44 resolved findings, 0 active, latest run is an implementation verification.
- Local test emulators and the temporary isolated browser app are stopped; the owner's dev server on `localhost:3000` was left running.

## 3. Important Decisions
- Data Cleanup keeps the Testing-mode switch, delete notes, per-note delete and Clear all notes. The Records table was removed.
- Ticked deletion is Super Administrator only and Testing mode only; it is previewed, capped at 50, and writes a delete note.
- Selections persist across pages of the same list and clear when search or filters change.
- Audit Logs can delete only explicitly ticked events; one delete note records the batch.
- Remove the now-unused cleanup candidates API, hook, types and selection helper.
- Deleting a delete note writes no audit entry and leaves no replacement note (owner instruction 2026-12-10).
- No database migration is needed: the production audit DELETE grant and purge-record trigger already exist.
- `.gitattributes` forces LF for the canonical review report so its parser does not fail on CRLF checkouts.

## 4. Completed Work
- `d8b0cff` "Move permanent cleanup delete onto the record lists": Data Cleanup UI, list selections, audit purge server path, tests, rule 12 and decision-register updates.
- `166683c` "Record the d8b0cff production release and smoke checks": deployment evidence.
- Review report updated; one Low copy finding was found in the browser walkthrough and resolved.
- Browser walkthrough on an isolated production build against disposable test emulators: Data Cleanup, Customers selection and filter clearing, Audit Logs selection/preview/delete, singular copy, note creation and Clear all notes.
- Production release without PR: `release/v1.0` fast-forwarded to `d8b0cff`; rollout Current.
- Production signed-in read-only check: Data Cleanup has no Records table and keeps notes; Audit Logs shows the tick column; Customers is empty; browser console had no errors.

## 5. Git Working Tree
- Staged: none. Unstaged: `workflow/save-session.md` (this save). Untracked: none.
- Deleted/renamed files are already committed in `d8b0cff` (candidates route, selection helper and test).
- The snapshot file is the only uncommitted change. `workflow/save-session.md` is documentation and does not authorize work.

## 6. Pending Tasks
- Owner decision: turn off production Testing mode before real users start. It is currently On, with no delete notes; settings last changed 2026-12-11 00:25 Manila, before this release.
- Decide whether to commit this refreshed snapshot or leave it uncommitted.
- Optional: exercise a production permanent delete with one disposable record, only with explicit owner approval.
- External: Legal/DPO review of the audit-delete override and note-removal wording.
- No open implementation-review findings.

## 7. Verification State
- Full unit suite: 1,557 passed, 0 failed; 186 emulator tests skipped by design at that run.
- Full emulator suite: 267 passed, none skipped.
- Data cleanup emulator suite: 20 passed.
- Focused UI tests: 19 passed; after final copy fixes, the Data Cleanup/purge-button pair passed 10.
- `npm run lint`, `npx tsc --noEmit`, `npm run build`, `git diff --check`: passed.
- Production smoke checks: `/` 200, `/login` 200, signed-out `/admin` 307, `/api/v1/customers` 401, `/api/v1/audit` 401, removed candidates endpoint 404.
- Known failure: an earlier full unit run had one unrelated `my-account.test.tsx` timeout under load; it passed 13/13 alone and the final full run had 0 failures.
- Not performed: a production delete test; a database migration (not needed).

## 8. Next Session Instructions
- Read `AGENTS.md` and this snapshot first; Git, release and deployment need direct owner commands.
- Inspect `docs/review/implementation-review.md` and `docs/deployment/deployment-evidence.md` for the final evidence.
- If production Testing mode should be off, use Settings -> Data Cleanup; no code change is needed.
- Do not delete production records or turn Testing mode off without an owner command.
- The only local uncommitted file is this snapshot; do not assume it is committed.

## 9. Execution Recommendation
- Phase: released and verified; maintenance only.
- Recommended next mode: small authorized tasks or no code work.
- Recommended model: current model is adequate.
- Effort: low.
- Ultracode: not configured.
- Token optimization: read only the files named in sections 4 and 8.
- Reason: the release is live and the review has no active findings; remaining items are owner decisions and external review.
<!-- SESSION_SNAPSHOT_END -->
