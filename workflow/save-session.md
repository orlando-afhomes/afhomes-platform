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
- Saved at: 2026-12-09, after the Phase 1–4 browser walkthroughs and four verification fixes (Asia/Manila).
- Repository: `afhomes-platform` (`C:\Users\SSD-ORLANDO\Documents\Project\afhomes-platform`).
- Branch: `develop`; HEAD: `b74f84b`; all session work is unstaged.
- Session objective: finish the remaining Phase 1–4 verification and browser walkthroughs.
- Development phase: release verification, not a new feature phase.

## 2. Current Project State
- Phases 1–4 are implemented and in the live release commit `87d547d` (`build-2026-12-09-002`).
- This session completed the browser walkthroughs and found/fixed four defects; no business rule changed.
- Local stack was used: Next dev on 3000 with the ordinary emulators (Auth 9099, SQL Connect 9399, Storage 9199) and the fixture seed. The disposable test emulators (9296/9596/9297) ran the full suite.
- Local data is test data and was mutated: Ana Mendoza was ended and re-accredited as AAO26120001 (old AAO26020001 stays Ended), a draft customer (Florencia Mallari) was permanently deleted, and a Gold→Bronze change on Evelyn Samonte is pending. Reseed with `npm run db:seed:fixtures` if a clean baseline is wanted.

## 3. Important Decisions
- No business rule changed. Every production migration, deploy, commit, push or deletion still needs the owner's direct command.
- Finance may open the contract detail page (module gate now includes Finance) because the approved flow makes a Finance user the confirmer; every action remains server-guarded.
- The built-in role audit event now writes `module: "organization"`; stored audit rows with an unknown module fall back to Organization in the notification shell instead of crashing it.
- Customers Discard Draft is gated by the Delete box, matching the approved action map.
- The tier-change client sends only the strict body fields; `id` and `action` are stripped.
- Owner decisions 2026-12-09: credited money satisfies the replacement's initial payment; replacement membership waits for full payment; already-paid BA/PA offsets future allowances; Personal Bonus stays manual; Non-Standard changes need Super Admin approval then Finance confirmation; a same-level price cut triggers the clawback; no fee or time limit; HR stays out of Roles.

## 4. Completed Work
- Fixed the role-access audit module crash (`src/server/services/role-access.ts`, `src/panels/admin/notifications/module-nav.ts`) and added regression tests.
- Fixed Discard Draft gating (`customer-actions.ts`, customer detail and list pages) and added the Delete-case test.
- Fixed the tier-change request 422 (`src/data/http/repositories.ts`) and let Finance open the contract page (`sales-contract-detail-page.tsx`); the contract frame tolerates a 403 membership read (`contract-sections.tsx`).
- Production read-only check (Firebase Console, SQL Connect, Data tab): `SystemRoleAccess`, `RoleAccessVersion`, `PurgeSettings`, `PurgeRecord` and `PurgeJob` are present; `PurgeSettings.testingMode` is false; `PurgeRecord` holds the probe and cleanup notes.
- Browser evidence: Phase 1 suspend/lift kept AAO26020001, ending denied the sales-only login, Accredit again reused the login with AAO26120001, leader vs Administrator Deactivate behaved correctly, and a leader saw no reason; Phase 2 deleted a draft customer end-to-end with a delete note and Testing mode returned off; Phase 3 Clerk/Administrator/Finance completed a Silver replacement (VIP number 26120900001S1T04S, old Bronze marked Upgraded); Phase 4 View-only and no-Delete were refused server-side and the saved grid took effect on the next request.
- `docs/tasks/todo.md` updated with the evidence and completed checks.

## 5. Git Working Tree
- Staged: none.
- Modified (unstaged): `docs/tasks/todo.md`, `src/data/http/repositories.ts`, `src/panels/admin/actions/customer-actions.ts` and its test, `src/panels/admin/components/contract-sections.tsx`, `src/panels/admin/notifications/module-nav.ts` and its test, `src/panels/admin/pages/customer-detail-page.tsx`, `src/panels/admin/pages/customers-page.tsx`, `src/panels/admin/pages/sales-contract-detail-page.tsx`, `src/server/services/role-access.ts` and its test, `workflow/save-session.md`.
- Untracked: none. No commit, push, merge or deploy was performed.

## 6. Pending Tasks
- Release the finished Phase 1–4 fixes on the owner's direct command (commit, push `develop`, release to `release/v1.0`); four fixes are uncommitted.
- Phase 2 follow-up rules build (owner decisions recorded 2026-12-09): dated doc amendments, Non-Standard level change with special approval, already-paid BA/PA offset from future allowances, and same-level price-cut clawback.
- Excel workbook replacement (on hold for the company consultation) and the custom domain.
- Optional: reseed the ordinary emulators to clear the walkthrough records.

## 7. Verification State
- `npx tsc --noEmit`: passed (after the fixes).
- `npx eslint src scripts`: passed.
- `node scripts/check-architecture.mjs`: passed (923 files).
- `npm run build`: passed.
- `npm run test:emulators` on the disposable emulators: 47 files, 262 tests passed, none skipped.
- Browser walkthroughs: see section 4. The ended mixed-role login was not repeated in the browser; `accreditation-status.test.ts` covers it.

## 8. Next Session Instructions
- Review the uncommitted fixes; commit only on the owner's direct command.
- Read `docs/tasks/todo.md` for the remaining owner decisions.
- Do not run the production migration, deploy, or delete records without a separate owner command.

## 9. Execution Recommendation
- Phase: release verification complete; owner decisions remain.
- Recommended next mode: review the diff and collect the owner decisions.
- Recommended model: current model is adequate; use a stronger model if a design decision is reopened.
- Effort: medium.
- Ultracode: not configured.
- Token optimization: read only the files named in section 5 and the task file.
- Reason: all automated and browser checks pass; the remaining risk is unapproved production work.
<!-- SESSION_SNAPSHOT_END -->
