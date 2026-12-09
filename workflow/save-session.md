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
- Saved at: 2026-12-09, after the Phase 1–4 implementation and full-suite verification (Asia/Manila).
- Repository: `afhomes-platform` (`C:\Users\SSD-ORLANDO\Documents\Project\afhomes-platform`), remote `orlando-afhomes/afhomes-platform`.
- Branch: `develop`.
- HEAD: `59c1750`.
- Session objective: implement Phases 1–4 in `docs/tasks/todo.md` and resolve every implementation-review finding; verify locally.
- Development phase: Phases 1–4 are built and verified locally. Production migration and release are not started.
- Context note: this session began from a compacted checkpoint. Phase 1 and most of Phase 2 were already uncommitted at the start; Phase 3, Phase 4 and the verification fixes were added during this session.

## 2. Current Project State
- Verified: Phases 1–4 exist in the working tree. The full emulator suite passes 240 of 240 with none skipped on a freshly reseeded test database.
- Phase 1: accreditation suspension/lift/end, end-date login blocking, Deactivate by role, conversion restore, returning leaver, seat vacancy and related fixes.
- Phase 2: permanent Data Cleanup for customers, receipts, sales, sales network members, staff and audit logs; bulk delete capped at 50; Testing mode; closed-month flag; append-only delete notes.
- Phase 3: Change Card Level before and after a VIP Number, including credit transfer, R32 commission effects, new number, membership replacement and Stay Points carry-over.
- Phase 4: approved View/Create/Edit/Delete role model, `SystemRoleAccess` storage, server action checks, built-in role grid, special-permission warnings and safe Delete actions.
- Current focus: release preparation and owner decisions. No production action has been taken.

## 3. Important Decisions
- Phase 1 (owner-approved): suspension blocks new sales and sponsoring from its start date; lifting restores the same number; resignation/termination blocks sales after the end date and turns off the login; Deactivate also turns off the linked login; IST→OST→IST restores the earlier number; cancelled/resigned/terminated sellers cannot be converted.
- Phase 2 (owner-approved): Super Administrator-only permanent delete, Testing mode only, never delegable; cascades to linked records, files and audit rows; a VIP Number is never reused; a small append-only delete note is kept; bulk capped at 50; a closed month or paid payout list gets a visible “Changed after close” flag.
- Phase 2 `AGENTS.md` section 5 Audit line was changed with the owner’s separate authorization (2026-12-09). The corrected audit trigger allows only the FK actor clear (`actor_id` to null) so past rows show “Deleted user”; every other audit update is refused.
- Phase 3 (owner-approved plan): all verified money on the old level, including the ₱10,000 fee, is credited; a downgrade’s excess goes to Finance refund review; before a number the same contract changes, after a number a replacement sale is created; old DSC/DRI follow OCT R32; B1/S1/G1 only; Seller/Clerk requests, Administrator approves, a different Finance user confirms; new validity starts on its own Card Claim Date; unused points carry over and the Welcome Gift starts fresh.
- Phase 3 interpretation needing owner confirmation: credited old-level money is treated as satisfying the replacement level’s initial payment, so the new number issues at confirmation. A fully paid Bronze→Silver replacement is not fully settled after the credit, so its membership is created when the balance is paid.
- Phase 4 (owner-approved 2026-12-09, map at `docs/implementation/role-action-map.md`): four boxes per module; View is implied by any other box; Delete is always a safe archive/cancel/void/deactivate, never an erase; approvals stay special permissions; day-one defaults equal today’s access; Super Administrator is locked and full; Administrator may edit every role except Super Administrator and Administrator; nobody may grant what they do not hold; `data.purge` and `admin.protected` stay locked.
- Phase 4 nine open questions remain untouched: Clerk cross-module Create, month-end close permission, accreditation module shape, team transfer, HR and Accounts, unused/retired operations, Delete boxes with no archive action, the rule-required set, and Administrator exceptions.
- Restrictions: no Git commit/push/merge/deploy, production migration, deletion or cloud change without a separate owner command. Production schema/SQL migration has not been run.

## 4. Completed Work
- Phase 1: `src/server/services/accreditation.ts`, `sales-network.ts`, `src/server/auth/actor.ts`, `src/modules/accreditation/*`, `src/modules/sales-network/*`, lifecycle UI and tests.
- Phase 2: `src/server/services/data-cleanup.ts` and its 12-test suite; `src/modules/data-cleanup/*`; data-cleanup routes/repository; `src/panels/admin/components/purge-*.tsx`; `data-cleanup-panel.tsx`; `dataconnect/security/audit-append-only.sql`; schema additions; bulk selection in `src/shared/components/modern/data-table.tsx`; closed-month flag.
- Phase 3: `src/server/services/tier-change.ts` and its 6-test suite; contract/sales/finance/stay-points rules and types; contract routes, dialogs and screens; docs 05–09 amendments.
- Phase 4: `src/modules/identity/permissions.ts` and `access-model.test.ts`; `src/server/services/role-access.ts` and its suite; role-access routes/repository; `src/server/auth/*`; `role-dialogs.tsx` and `roles-page.tsx`; navigation/access-snapshot and CRUD button gates.
- Verification fixes this session: `src/modules/reports/dashboard-metrics.ts` now tolerates missing history; `src/modules/identity/record-scope.ts` tolerates missing genealogy; race/contract test helpers create a customer when the seed has none free and read up to 1,000 contracts; data-cleanup tests clean up their synthetic customers; the outlet view test checks the seed outlets by id.
- Docs: `docs/business-rules/01-roles.md`, 02–09 and 12, `docs/development/permission-matrix.md`, `docs/implementation/decision-register.md`, `docs/implementation/role-action-map.md`, `docs/tasks/todo.md`, `docs/review/implementation-review.md`.
- Review report: 0 open findings, 11 resolved; latest run id `21688417-95a2-4beb-b1b7-f3e3ced6572a`. The old report is preserved at `docs/review/implementation-review.legacy-2026-12-06.md`.
- Actual verification results are in section 7.

## 5. Git Working Tree
- Staged changes: none (`git diff --cached --stat` empty).
- Unstaged changes: 139 files, 5,847 insertions and 1,953 deletions (`git diff --stat`). Includes `AGENTS.md`, the schema and generated Data Connect files, docs, server services, modules, panels and tests. Most Phase 1–2 changes were pre-existing at the start of this chat; Phase 3–4 and the verification fixes were added this session. `workflow/save-session.md` is modified by this save.
- Untracked files: 30 entries (36 files), including `docs/implementation/role-action-map.md`, `docs/review/implementation-review.legacy-2026-12-06.md`, data-cleanup and role-access routes/repositories/tests, `src/server/services/data-cleanup.ts`, `tier-change.ts`, `role-access.ts`, the purge dialogs, `data-cleanup-panel.tsx` and the Phase 1 accreditation tests/components.
- Deleted or renamed files: none.
- Relevant unfinished work: production migration and the full browser walkthrough.

## 6. Pending Tasks
- Owner: command the production migration for `PurgeSettings`/`PurgeRecord`, `SystemRoleAccess` and the corrected audit trigger. Confirm Cloud SQL backups are on before the first production purge.
- Owner: Legal and the Data Protection Officer must review the audit-delete override and the ₱10,000 credit rule.
- Owner: run the full browser walkthrough as a View-only role, a no-Delete role, a full role, and as Clerk/Administrator/Finance for card-level changes.
- Owner: confirm the Phase 3 initial-payment interpretation and decide the nine Phase 4 action-map questions and the Phase 3 open items (BA/PA already paid, Personal Bonus, Non-Standard level change, same-level price reduction, fee/time limit).
- No code blocker is known. No production smoke test or release has been run.

## 7. Verification State
- Tests: `npm run test:emulators` passed 240 of 240, none skipped, on a freshly reseeded test database.
- UI/unit subset (`src/modules src/panels src/shared src/data`): 1,412 passed; 3 My Account tests timed out under parallel load and passed alone.
- Targeted: data-cleanup 12 passed; tier-change 6 passed; Phase 4 access/role/navigation 71 passed; payments-f5, membership-f7, sales-network, accreditation-status and IGP suites passed.
- Lint: `npx eslint src scripts` passed.
- Typecheck: `npx tsc --noEmit` passed.
- Architecture: `node scripts/check-architecture.mjs` passed (923 files).
- Build: `npm run build` passed.
- Browser QA: Testing mode on/off, a sale delete preview, a bulk customer preview, the Administrator built-in role grid and the Change Card Level dialog were checked. The full role walkthrough was not run.
- Known failures: none confirmed. The 3 My Account timeouts are load-sensitive.
- Checks not performed: production smoke checks, production migration, full browser walkthrough.

## 8. Next Session Instructions
- First action: run `/load`, then read `docs/tasks/todo.md` and `docs/review/implementation-review.md`.
- Inspect `src/server/services/data-cleanup.ts`, `tier-change.ts`, `role-access.ts`, `src/modules/identity/permissions.ts`, `src/server/auth/authorize.ts`, `src/server/auth/actor.ts`, `src/panels/admin/pages/role-dialogs.tsx` and `docs/implementation/role-action-map.md`.
- Required approvals: every commit, push, release, production migration, deletion or cloud change needs the owner’s direct command. Do not run the production migration or reseed the normal emulators without a command.
- Important warnings: the normal and test emulators are running; Testing mode is off; `AGENTS.md`’s audit line is authorized; the review report is 0 open / 11 resolved; do not drop the pre-existing stash `stash@{0}`.

## 9. Execution Recommendation
- Phase: release preparation and owner decisions, not a new feature phase.
- Recommended next mode: review the pending production migration and the open business questions with the owner; then run the release checks.
- Recommended model: DeepSeek V4.1 Flash (current model); use a stronger model only if the owner reopens design decisions.
- Effort: high for the migration review; medium for the browser walkthrough.
- Ultracode: not configured.
- Token optimization: read only the key files above; reuse the existing test emulators and targeted suites.
- Reason: the code is verified locally; the remaining risk is production migration, legal review and the owner’s open business decisions.
<!-- SESSION_SNAPSHOT_END -->
