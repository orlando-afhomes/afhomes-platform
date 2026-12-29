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
- Saved at: 2026-12-29, about 14:30 (Asia/Manila).
- Repository: AFHomes Platform (`C:/Users/SSD-ORLANDO/Documents/Project/afhomes-platform`).
- Branch: `orlando/develop`. HEAD: `1b5fb47` (nothing committed).
- Tool and model: Claude Code desktop; Sonnet 5.6.
- Session objective: run on localhost, reload December sample records, UI polish, redesign Add Extra Card Years.
- Development phase: post-merge UI polish; release not done.
- Context notes: not compacted; one tool call was interrupted by a session restart mid-build, then the work was resumed. Older items are carried from the previous snapshot.

## 2. Current Project State
- App runs at http://localhost:3000 (Browser pane preview server `dev`, restarted this session); emulators run in terminal tab `c1` (`npm run emulators`; one `Ctrl+C` saves). Test emulators are stopped.
- Local data: December 2026 sample records reloaded and saved with `npm run db:save`; old data copied to `.firebase/local-baseline-dec13`. Since then the owner added 9 pending extra-years requests (not yet approved, and not in the saved baseline until the emulators stop or `db:save` runs).
- Signed Notice upload works for the owner (requests were sent from the new dialog).

## 3. Important Decisions
- Signed Notice is a file only (no number box), PDF/JPG/PNG; the same file counts as the same notice.
- Designs are shown first and built only after the owner approves.
- Owner preferences: labels capitalize each word; button labels two words maximum (stated for the approval buttons); address as "Dos"; plain English or Taglish.
- Still in force from earlier: row menus colored per action, newest-first lists, dashboards read the Activity log, no OCR on manual Government ID upload, full government ID on the customer page.
- Git writes and deployments need a direct owner command.

## 4. Completed Work
- Sample data: `npm run db:sample:history -- --month --apply` (40 customers, 28 contracts and sales, 84 payments, 23 memberships, 21 commissions, 6 sellers; no Activity log entries).
- Dashboard labels in Title Case (`src/panels/admin/dashboard/`, `dashboard-kpi.tsx`, `reports-panel.tsx`, two tests).
- Signed notice upload: `src/server/storage.ts` (`vip-notices/{sha256}.{ext}`), routes `src/app/api/v1/memberships/requests/notice/` and `notice/[id]/`, `src/server/services/vip-requests.ts`, data contracts and repositories, `membership-f7.test.ts`.
- Add Extra Card Years redesign: `vip-changes.tsx`, new `years-preview.tsx` (+ test), `form-dialog.tsx` (`size="xl"`), `file-picker.tsx` (`variant="field"`). Preview loads by itself; button "Request Approval".
- VIP Requests button now "Approve All (N)".
- Design artifacts (private): https://claude.ai/artifact/CEA1usGdA57ntZRREoVME7 and https://claude.ai/artifact/1Wohi5Pd9TZBU96bymb6xG.
- A leftover test database process from earlier (port 9596) was stopped with the owner's approval.

## 5. Git Working Tree
- Staged: none. Renamed: none.
- Deleted (earlier session): `src/panels/admin/components/contract-cards.tsx`.
- Unstaged: 192 tracked files (`git diff --stat`, 1406 insertions, 1275 deletions); mix of this and earlier sessions. 5 generated files under `dataconnect/.dataconnect/schema/main/` are pre-existing, not to be committed as session work.
- Untracked, this session: the two notice route files, `years-preview.tsx`, `years-preview.test.tsx`.
- Untracked, earlier sessions: `docs/tasks/placeholder-fixes.md`, `data/seed/audit-rows{,.test}.ts`, `accreditation-row.tsx`, `info-box.tsx`, `dashboard/activity-feed{,.test}.ts`, `notifications/actionable-rows.test.ts`, `modern/menu-arrange{,.test}.ts`, `modern/menu-groups.tsx`, `forms/modern/card-scan.css`, `forms/placeholder-guard.test.ts`.

## 6. Pending Tasks
- Owner decision: commit and push (no command given).
- Extra card years stay off on the live site until the company's signed notice exists (`AFHOMES_EXTRA_YEARS_LIVE`).
- Told to the owner earlier: government ID still masked in the customer wizard review and staff and seller profiles; "More actions" menus in detail panels do not group or recolor; contract start date entry not confirmed; print preview revision label removal not confirmed.
- Carried, not re-checked: push `release/v1.0` only after live database tables, columns and member app secret are prepared; confirm three merge choices (card end date is last valid day; approving a lost-card replacement ends member app sessions; upgrade holds and point corrections left out of member history); owner checks of Customer Search and A-Z sort; VIP walkthrough features 4-8 and Phase 14; `docs/tasks/company-requests.md`; `release/v1.0` ID scan build fix, `portal.afhomes.com.ph` DNS, live sample data removal before January 2027 closing, open questions to the President; 16 older server test failures (`commissions-f6`, `igp`, `rate-issuance`, `rate-recheck`).

## 7. Verification State
- Tests: `membership-f7` extra-years case passed on test emulators; `years-preview`, `membership-table`, shared modern and forms tests passed (198 in the last run); dashboard and admin component tests passed after the Title Case change. Full suite not run.
- Lint: passed on the files changed this session (the last button edit linted too). Full `npm run lint` not run; `check-names` reports pre-existing files under `outputs/` and `.playwright-mcp/`.
- Typecheck: `npx tsc --noEmit` passed after the last layout change.
- Build: not performed.
- Browser QA: by the owner's screenshots only; the assistant did not sign in (robot check on the login page).
- Known failures (earlier): under heavy load some screen tests time out and pass alone.

## 8. Next Session Instructions
- First action: ask whether to commit the uncommitted work.
- Before any release: `npm run lint`, `npm run build`, full test suites.
- After adding a new server export, restart the dev server if a "is not a function" 500 appears (stale module).
- Do not stop the owner's emulators or dev app without asking. Never `db:seed` the local emulator.
- Server tests use separate emulators: `npm run emulators:test`, `npm run db:seed:test`, `npm run test:emulators`.

## 9. Execution Recommendation
- Phase: commit, then release preparation.
- Recommended next mode: normal for the commit; plan first for the release.
- Recommended model: Sonnet for commit and UI; Opus for live database changes.
- Effort: medium; high for release.
- Ultracode: off.
- Token optimization: start a new session.
- Reason: a live database change is high risk.

<!-- SESSION_SNAPSHOT_END -->
