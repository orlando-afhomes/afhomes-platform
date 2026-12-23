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
- Saved at: 2026-12-22 (Asia/Manila).
- Repository: AFHomes Platform (`C:/Users/SSD-ORLANDO/Documents/Project/afhomes-platform`).
- Branch: `orlando/develop`. HEAD: `bce0d09`.
- Tool: Claude Code (desktop).
- Objective: Leader Allowances report, Allowance Rates tab, and fixes from two implementation reviews.
- Phase: built and checked locally; not committed.

## 2. Current Project State
- Leader Allowances report (Reports) has two tables with CSV and Excel export.
- Allowance Rates tab (Commissions) holds dated position rates and leader overrides with add, edit and delete.
- Local emulator has the new `AllowanceRatePeriod` and `AllowanceOverride` tables; no saved rows. Three sample leaders have payroll profiles. Sample commissions have rate dates.
- Production has not been changed.

## 3. Important Decisions
- Allowance periods have a start month only; current and future ones can be edited or deleted; leader overrides are dated (doc 08 section 15.4).
- The baseline figures show January 1, 2027. The Others column stays a dash.

## 4. Completed Work
- `docs/tasks/allowance-rates.md` phases 1 to 4, and `docs/tasks/implementation-plan.md` phases 1 to 4.
- All findings of the two reviews of 2026-12-22 (see `docs/review/implementation-review.md`).

## 5. Git Working Tree
- Nothing staged. Many modified and untracked files; use `git status --short -uall`.

## 6. Pending Tasks
- Owner command needed to commit, push or deploy.
- Production rollout of the new tables (`docs/tasks/todo.md`).
- Compare amounts with a filled company allowance workbook.
- Reopened finding `IR-FA5AED27FA149ACE` (seller override version reuse).

## 7. Verification State
- Typecheck, lint and architecture check passed. Targeted Vitest passed.
- Two tests fail on HEAD too (`data-cleanup`, `print-link`); `organization-actions` can fail only under full parallel load.
- Database emulator tests were skipped. `check-names` flags old `.playwright-mcp` files.

## 8. Next Session Instructions
- Run `/load`, check `git status`, and keep all uncommitted work.

## 9. Execution Recommendation
- Review or commit on the owner's direction.

<!-- SESSION_SNAPSHOT_END -->
