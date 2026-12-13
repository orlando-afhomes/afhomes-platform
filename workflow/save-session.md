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
- Saved: 2026-12-13 14:55 Asia/Manila. Repository: `afhomes-platform`; branch: `orlando/develop`; HEAD: `8fbca14` (checked at save).
- Objective: finish and verify unread record rows locally, polish the sidebar and table indicators, then remove the completed phase from the task list.
- Context: earlier work was compacted. Verification results below come from the recorded runs, not new runs during `/save`.

## 2. Current Project State
- Unread rows and the visual follow-up are complete on localhost. `docs/tasks/todo.md` now lists Phase 1 Excel workbook replacement (on hold) and Phase 2 Custom domain (last).
- Shared read state drives the bell, navigation dots, and rows per user in the current browser. Key files: `src/panels/admin/providers/notifications-provider.tsx`, `src/panels/admin/notifications/record-read.tsx`, `src/modules/notifications/unread.ts`, and `src/shared/components/modern/data-table.tsx`.
- Last observed: `http://localhost:3000/login` returned HTTP 200 and the app was using disposable test emulators (Auth 9296, Storage 9297, SQL Connect 9596, hub 4496). Current process status was not rechecked at save. Earlier snapshot records normal emulators stopped, with an export at `.firebase/local-baseline`. Do not run both sets at once. Test data is no longer pristine; regression fixtures and a browser draft may remain. Normal local data and production were not touched by this work.

## 3. Important Decisions
- Other users' eligible Activity actions can mark records unread. Match exact record type and stable ID only. Successful record open clears known matching events; list links, failed/denied opens, and later events are not cleared. Keep no-match events in Activity and the bell where eligible.
- Owner chose up to 2,000 read marks per browser user, prioritizing events still in the loaded feed. No database schema change or cross-device sync. Known no-row cases include accreditation, receipts inside an IGP sale, approved payout lists, and spreadsheet sign-offs.
- Owner approved red dots on icon top-right corners and pale green unread rows with a red badge before the first data value. Keep names aligned and an accessible Unread description.
- Owner approved one disposable test reseed for the clean regression run only. No additional reset, production checks, Git writes, deployment, or later phase is authorized by this snapshot.

## 4. Completed Work
- Documented the rules and exact table/openers inventory in `docs/business-rules/12-audit.md` and `docs/development/frontend.md`; wired inventory surfaces to the shared unread state and successful-open handling.
- Polished `src/panels/admin/components/nav-list.tsx`, the shared table, and `src/theme/tokens.css`. Matched the red unread color on other touched surfaces. Added sidebar placement and table badge checks.
- Reseeded only the disposable test database with `npm run db:seed:test`; confirmed the sample baseline (1 customer, 1 contract, 2 payments, 11 accounts), then ran the documented serial emulator suite. After visual QA and focused tests the owner requested checklist cleanup; removed the completed phase and verified the remaining order and diff.
- Earlier, separate work is still local: Non-Standard card-level change and same-level price-cut clawback. Relevant rules are docs 05–08 and `docs/implementation/decision-register.md`; implementation centers on `src/server/services/contracts.ts` and `src/server/services/tier-change.ts`. Preserve it when reviewing unread work. Paid BA/PA offsets were deferred into the Excel phase; paid Personal Bonus remains manual.

## 5. Git Working Tree
- Staged: none. Deleted/renamed: none reported. No Git writes or deployment occurred.
- Unstaged: 77 tracked content diffs at inspection, including this snapshot (an older update already existed). `git status --short` also listed two generated Data Connect schema paths (`input.gql`, `relation.gql`) not reported as content diffs; Git reported line-ending warnings for them. These predated the unread work.
- This-session unread work: docs 12-audit, frontend and the task list; `src/modules/notifications/unread*`; shared notifications provider and table/tests; admin notifications provider, sidebar/tests and table/record-opening integrations; `src/theme/tokens.css`. `docs/tasks/todo.md`, `contract-detail.tsx`, and `notifications-menu.tsx` overlap earlier work. Some other admin changes could not be attributed with certainty from the compacted context; review actual hunks before any authorized staging.
- Pre-existing card/commission work: docs 05–08 and decision register, contract API/repositories/domain/server/UI, and earlier report export and pilot-test fixes. Do not assume all changes in those files are from one task.
- Untracked: `src/panels/admin/notifications/record-read.tsx` and `src/panels/admin/providers/notifications-provider.test.tsx` (unread work); `src/panels/admin/components/notifications-menu.test.tsx` (pre-existing per prior snapshot); `src/panels/admin/pages/commission-settings.test.tsx` (origin not confirmed).

## 6. Pending Tasks
- Excel workbook replacement awaits the owner's company consultation, including receipt import detail and paid BA/PA history for offsets. Custom domain remains last and requires owner Hostinger sign-in plus separate authorization.
- Carried forward from the older snapshot (not rechecked): Finance disposition of the held commission from a same-level cut; Legal confirmation of reservation-fee credit wording and signed authority for real payout clawbacks.
- No active unread implementation blocker. No commit, push, or release authorized. A clean full-suite run after the UI polish was not performed.

## 7. Verification State
- Before polish: 34 focused tests passed; lint, TypeScript, build, and whitespace checks passed. Broad frontend run: 1,500 passed, two My Account tests failed; all 13 My Account tests passed in isolation. Earlier overlapping emulator runs failed and stopped. After the approved reseed, `npm run test:emulators` passed 271 tests across 48 files, none skipped.
- Initial two-account browser check: Clerk-created draft showed an unread row, nav dot, and bell indicator for the Administrator. The list link did not clear it; Enter on the row reduced the bell from 293 to 292. Refresh kept the read state; Mark all read cleared the remaining indicators.
- After polish: 23 focused tests passed; lint, TypeScript, and diff check passed. Browser checked desktop expanded/collapsed and 390px navigation, red badge and green tint, equal tint on odd/even unread rows, and aligned names. The bell list link left the draft unread; opening it with Enter dropped the count from 571 to 570 and removed its row badge. Both agent browser sessions were closed.
- Not performed after polish: full frontend or emulator suite, build, or production checks. Task-list-only update was verified with `git diff --check` and heading readback; no application tests rerun for it.

## 8. Next Session Instructions
- Read `AGENTS.md` and `docs/tasks/todo.md`; verify branch, HEAD, and working tree again. Do not start Excel work or change DNS without the owner's explicit command.
- If asked to commit, establish the intended scope before staging because contract and unread work overlap. Push and deploy each need their own command.
- Before any local rerun confirm the server target and emulator ports. Do not reseed without new approval; preserve normal data and run only one emulator set at a time. To return to normal local data, stop test emulators before using the normal emulator command and the existing local baseline.

## 9. Execution Recommendation
- Phase: unread work closed locally; remaining work on hold or separately authorized.
- Next mode: read-only review if requested; otherwise wait for the owner's next instruction.
- Model and effort: current workspace defaults for routine review; no Ultracode needed. Keep context to the task list, exact diffs, and relevant rules.
<!-- SESSION_SNAPSHOT_END -->
