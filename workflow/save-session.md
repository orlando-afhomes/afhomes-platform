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
- Saved at: 2026-12-14 11:07 Asia/Manila.
- Repository: `afhomes-platform`. Branch: `orlando/develop`. HEAD: `e19eba3` (local, `origin/orlando/develop` and `origin/develop` all at `e19eba3`).
- Session objective: finish the Phase 1-2 permanent-delete work, the notification badge rule, the printed RA No./Ref No., and the IGP project delete; verify in Chrome; then commit, push and merge without a PR.
- Development phase: Phase 1-2 complete and merged. Phase 3 Leader Payroll go-live is being worked on by a separate session (uncommitted files in the tree).
- Context note: the first part of this conversation was compacted. Facts below are verified from commands run in this session unless marked assumed.

## 2. Current Project State
- Permanent delete works for every row Delete: preview, type-the-name confirm, reason, delete note. Types: department, role, staff, account, tier level (with its products), product, outlet, list entry, IGP unit, IGP project (with its units), customer, sale, receipt, member, audit event.
- Records in use are blocked (products used by a contract or sale, IGP units/projects used by an IGP sale, outlets/list entries in use); those are deactivated instead.
- Notification rule: the bell, sidebar dots and tab dots count only unread events whose record exists and has an accessible row view or action. Audit-only events (exports, payroll exports) stay in Activity but do not count.
- Reservation PDF prints `RA No. NNNN` (from customer ID `YYYY-NNNN`) beside "Reservation No.", the VIP Number on the line below, and the latest approved receipt's Ref No., date and mode.
- Another session is mid-work on reports and payroll (19 unstaged files, 3 untracked). Do not touch them.

## 3. Important Decisions
- Owner decisions this session: IGP projects get a permanent delete (units go with the project; blocked if any IGP sale uses it); row badges clear on row click and on opening the three-dot menu; Settings -> Data Cleanup holds delete notes only (no Testing-mode switch); bell counts only actionable records.
- Bell rule implemented as a record-existence check per event type, using the same scoped repositories the tables use. A failed or denied lookup never counts as actionable.
- Git: owner directly commanded "commit, push and merge without PR" on 2026-12-14. That was done for this session's change only.
- Restrictions: deployments, production migrations and every future Git write need a new direct owner command. `docs/tasks/todo.md` and the payroll files belong to another session; leave them.

## 4. Completed Work
- Permanent delete: `src/server/services/data-cleanup.ts`, `src/modules/data-cleanup/{map,types}.ts`, `src/app/api/v1/data-cleanup/{preview,purge,settings}/route.ts`, `src/panels/admin/components/purge-button.tsx`, `src/panels/admin/pages/data-cleanup.tsx`.
- Notifications: `src/panels/admin/providers/notifications-provider.tsx`, `src/panels/admin/notifications/{module-nav,record-read}.tsx`, new `src/panels/admin/notifications/actionable-rows.ts`, `src/shared/components/modern/{data-table,row-menu}.tsx`, `src/panels/admin/pages/{lists,departments,roles,customers,sales,finance,staff,igp-projects}.tsx`.
- Printing: `src/panels/admin/documents/print-pdf.ts`, `src/modules/contracts/print-data.ts` (keeps `customerNumber` in the print snapshot).
- Docs updated: `docs/business-rules/{01,02,04,05,06,07,08,09,12,14}.md`, `docs/development/frontend.md`, `docs/implementation/{decision-register,role-actions}.md`.
- Commits: `1f17ef4` (payroll/IGP, created by another session) and `e19eba3` "Show unread badges on action-column rows and clear them on open" (this session, 5 files, +48/-5).
- Merge: `b1bded0..e19eba3 orlando/develop -> develop` (fast-forward, no PR, no conflicts).

## 5. Git Working Tree
- Staged: none.
- Unstaged (19 files, all from another session, not this one): `docs/tasks/todo.md`, `src/app/api/v1/commissions/payroll/export/route.ts`, `src/panels/admin/components/report-shell{,.test}.tsx`, `src/panels/admin/documents/report-pdf{,.test}.ts`, `src/panels/admin/navigation{,.test}.ts`, `src/panels/admin/pages/{collections,commission,customer,membership,sales,stay}-report.tsx`, `src/panels/admin/pages/{leader-payroll,reports-area}.tsx`, `src/server/services/leader-payroll{,.test}.ts`, and this snapshot file.
- Untracked (3 files, another session): `src/app/api/v1/commissions/payroll/export/route.test.ts`, `src/panels/admin/pages/allowances-report{,.test}.tsx`.
- Deleted or renamed: none.
- This session's work is fully committed and pushed; nothing of it is left in the tree.

## 6. Pending Tasks
- Reports and payroll work in progress by the other session (see section 5); it needs its own tests and commit.
- Phase 3 Leader Payroll go-live items carried from the previous snapshot: Finance payroll-profile permission, leader data entry (appointment dates, ends, suspensions, overrides), controlled closed test month with Orlando's sign-off, legacy IGP receipt-number backfill, then one owner-approved release window.
- Phase 1 (retired import table cleanup), Phase 2 (staff history entry) and Phase 4 (custom domain) remain separately authorized in `docs/tasks/todo.md`.
- No active blocker in the code merged at `e19eba3`.

## 7. Verification State
- Emulator suite on a fresh seed (`npm run db:seed:test` then `npm run test:emulators`): **352 tests passed, none skipped** (59 files). Run before the three final UI fixes; those fixes touch no server code.
- UI/module suite after the final fixes (`npx vitest run src/panels src/shared src/modules`): **195 files, 1524 tests passed**.
- `npx tsc --noEmit`: exit 0. `npm run lint`: exit 0 (names and architecture, 946 files).
- Chrome QA on the committed build: Outlets delete preview (type-the-name + reason), a department deleted end to end with its delete note, three-dot-menu badge clearing (bell 1 -> 0), row-click badge clearing (bell 1 -> 0), and the Reservation PDF showing `RA No. 0001` beside "Reservation No." with Ref No. `CHK-830026`, Cheque, 07/09/2026 (the latest approved receipt).
- Not performed this session: `next build`, deployment, any production or hosted check.
- The local dev database was reseeded with `npm run db:seed:sample`; test records created for Chrome were deleted afterwards.

## 8. Next Session Instructions
- Read `AGENTS.md` and `docs/tasks/todo.md`. Verify `pwd`, `git branch --show-current` and `git status --short` before any edit.
- Preserve the other session's unstaged and untracked files listed in section 5; do not stage, commit or revert them.
- Do not commit, push, merge, deploy or migrate without a new direct owner command.
- If the bell or badge behaviour is revisited, start from `src/panels/admin/notifications/actionable-rows.ts` and the `hasAction` rule in `src/shared/components/modern/data-table.tsx`.

## 9. Execution Recommendation
- Phase: Phase 3 go-live preparation, plus the other session's reports/payroll work.
- Recommended next mode: build, after the other session lands its changes.
- Recommended model: current workspace default.
- Effort: medium.
- Ultracode: no.
- Token optimization: yes; use `docs/tasks/todo.md` and the focused files above.
- Reason: the merged work is verified locally; what remains is another session's in-flight change plus owner-approved go-live steps.
<!-- SESSION_SNAPSHOT_END -->
