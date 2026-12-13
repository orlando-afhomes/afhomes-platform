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
- Saved at: 2026-12-13 09:14 +08:00 (Asia/Manila).
- Repository: `afhomes-platform`; branch: `orlando/develop`; HEAD before commit: `e206b2f`.
- Tool: OpenCode (Team Implementation). Objective: refresh the task list and handoff after the release, and clear the local naming-check blocker. Phase: post-release verification and maintenance.
- Earlier release context came from the previous snapshot and repository records. No live release or test evidence was rechecked during this save.

## 2. Current Project State
- Firebase App Hosting confirmed `build-2026-12-11-002` as Current on `e206b2f`. The signed-out hosted home page returned HTTP 200. Signed-in production behavior was not verified.
- Next.js uses Firebase Auth and SQL Connect. `src/server/services/audit-read.ts` serves scoped Activity and audit history; the admin notification provider uses the Activity feed.

## 3. Important Decisions
- The owner authorized direct Git updates without PR into `develop`, `claud/develop`, and `release/v1.0`, the deployment, and separately the nullable `audit_event.actor_class` production migration. These were one-time approvals.
- Intended visibility: business Activity excludes security events and ordinary Testing-mode permanent deletes. No non–Super Administrator sees Super Administrator actions. Ordinary Administrators need explicit oversight permission; no peer-Administrator alerts. Seller visibility is limited to uninterrupted downline supervision and proven seller-capacity actions; OST has no downline. See docs 02 and 12 and `docs/development/permission-matrix.md`.
- Read state is per identity in browser local storage, not shared across browsers or devices. Opening an item marks it read; opening the bell or visiting a tab does not.

## 4. Completed Work
- Commit `e206b2f` added the Activity page, bell, red navigation dots, actor classification, and the separate Security & Compliance view. See `src/modules/audit/`, `src/panels/admin/pages/activity.tsx`, `src/panels/admin/providers/notifications-provider.tsx`, and `src/panels/admin/pages/audit-logs.tsx`.
- Added the direct `/privacy` link beside the law link in the public verification dialog and guarded the employee-photo copy against a manual replacement or clear in `src/panels/admin/pages/seller-dialog.tsx`.
- `docs/review/implementation-review.md` records seven findings as resolved. That status is not evidence of signed-in or database behavior.
- Pushed `orlando/develop`; fast-forwarded and pushed the three named target branches. Applied the approved Cloud SQL column, deployed the SQL Connect schema and connector, and verified the automatic App Hosting rollout. No production test records or Storage rule changes were made.

- This session: removed the completed release task from `docs/tasks/todo.md` and renumbered the remaining phases. Git confirms the four fixes in `38bccea` were included in the recorded production release `d8b0cff` and in `e206b2f`.
- On the owner's direct command, deleted the untracked temporary export `firebase-export-1796981307020jLjlFq/`. Verified `.firebase/local-baseline` remains and `npm run check:names` passes.

## 5. Git Working Tree
- At save time: no staged, untracked, deleted, or renamed tracked files. Unstaged: `docs/tasks/todo.md` (this session) and `workflow/save-session.md` (previous local snapshot replaced by this save).
- The owner requested commit, push, and deploy after the save. This snapshot is written before those actions; verify actual Git and rollout state on resume. No Git writes during the save itself.

## 6. Pending Tasks
- If authorized, verify signed-in role and record boundaries across Activity, totals, actor filters, direct requests, and the oversight view. Confirm event-time seller attribution and transfers; the earlier code inspection showed seller capacity inferred from current account links and module, and did not establish full record-level authorization.
- Check unread behavior beyond the current 2,000-row feed cap and after older read markers fall outside the 1,000-marker storage limit. Add browser coverage for read state, mark-all during new arrivals, and delayed seller-photo saves if authorized.
- Task list: December 9 rule follow-ups, Excel workbook replacement (on hold), then the custom domain. Preserve `.firebase/local-baseline`.

## 7. Verification State
- Previous release checks: 1,574 Vitest tests passed; 186 skipped without emulators. TypeScript, ESLint, separate architecture check, and `git diff --check` passed. `npm run lint` stopped at the naming check on the untracked export.
- Firebase confirmed an exact schema match after deployment and showed the app rollout as Current. Chrome confirmed only the signed-out home page; no signed-in production or end-to-end emulator verification. No standalone local production build recorded for this release.
- This session: naming check passed after the export was removed. Full lint, tests, typecheck, build, browser QA, and runtime checks were not rerun.

## 8. Next Session Instructions
- Use `/load` and verify the current branch, Git state, and relevant code before acting. Read docs 01, 02, and 12 as needed and follow `AGENTS.md`.
- If verification is requested, start with isolated local emulator tests and inspect `src/server/services/audit-read.ts`, `src/modules/audit/event-access.ts`, and the notification provider. Do not assume the release smoke test proved authorization or feature behavior.
- Preserve local emulator records. Ask for authorization before implementation, Git writes, production changes, deployments, or creating live test records.

## 9. Execution Recommendation
- Phase: post-release verification. Next mode: read-only review when requested; otherwise wait for the owner.
- Model: current planning model; effort: normal; Ultracode: not needed for handoff. Keep the next check focused on signed-in visibility and unread behavior rather than repeating the public home page check.
<!-- SESSION_SNAPSHOT_END -->
