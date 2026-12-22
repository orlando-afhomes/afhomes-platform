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
- Saved at: 2026-12-18 17:05 (Asia/Manila)
- Repository: afhomes-platform (`C:\Users\SSD-ORLANDO\Documents\Project\afhomes-platform`)
- Branch: orlando/develop
- HEAD: f861c8b71d00971f1c7673176ea5a3d82321371f
- Tool and model: OpenCode; DeepSeek V4.1 Flash 1214 (`opencode-go`)
- Session objective: fix all five implementation-review findings in the recorded commission-rate edit changes, including lock, payout-list race, concurrent audit-chain, closed-month snapshot and stale-rule issues, and update the canonical review report.
- Development phase: fixes complete and verified locally on the owner's working branch; working tree remains uncommitted and includes substantial pre-existing owner work on the date-effective commission-rate schedule.

## 2. Current Project State
- Verified branch `orlando/develop` at `f861c8b`. No commits, pushes, deployments or other Git writes were performed in this session.
- This session completed the seller-commission row **Edit Rate** feature and fixed all five findings from review run `0f9b6c2a-7d4e-4a11-9c3e-5b8f2a6d1e70`.
- Key behavior now implemented:
  - Approved or held-after-approval commissions are locked by `approvedBy`, `approvedAt`, or approved payout-list membership; approval now also writes `approvedAt`.
  - Recorded-rate edits are serialized with payout-list preparation, month close, approval and other rate edits through the existing `monthLock` row and guarded version bump.
  - Concurrent edits retry against fresh commission state and guard `percentBp`/`amountCentavos`, preserving continuous audit/history.
  - A permitted post-close edit before list approval adjusts only the closed month's `releasedCommissionCentavos` snapshot and the prepared list in the same audited transaction.
  - `docs/business-rules/08-commissions.md` section 9.1 now qualifies frozen issued-sale rates with the audited section 9.3 correction.
- Canonical report `docs/review/implementation-review.md` saved by the bundled report writer: run `a0b7f9bd-66ab-4368-9070-9795d9def87d`, revision `af564bebb29ff01bce409964e159bcfa2f7cc6f49ca9bbb4ea32f334d778c6c7`. All five findings are marked Resolved with resolution evidence.

## 3. Important Decisions
- Owner decision (2026-12-18): Administrator/Super Administrator (`commission.approve`) may edit one recorded DSC/DRI commission row's rate (0–100%, including approved zero) with a required reason while the row is Released or unapproved On hold, until it appears on an approved payout list, has a recorded payout, or is Paid. Prepared unapproved payout list entries update atomically.
- Fix design uses existing `monthLock.version` as the shared optimistic lock; no production schema migration or new column was created.
- Closed-month interpretation documented in `docs/business-rules/08-commissions.md` (9.3 and 2026-12-18 amendment), `docs/business-rules/13-performance.md` §4.5, and `docs/implementation/decision-register.md`: a pre-approval recorded-rate edit after close changes only the closed month's released commission total snapshot in the same audited transaction; other closed-month figures stay frozen.
- Data Connect transaction debugging finding: an upsert and an updateMany on the same new/same row inside one `@transaction` mutation do not reliably see the upserted row. The implementation now ensures the `monthLock` row with a standalone upsert before reading its version, then does only the guarded version bump inside the transaction. `payments.closeMonth` was updated the same way.
- Git policy remains strict: owner must directly command staging, commits, pushes, merges, deployments or production schema changes. No such command was given in this session.
- Preserve all unrelated uncommitted work on the owner's working branch.

## 4. Completed Work
- Earlier in this compacted session: fixed new-customer ID-image upload (raw profile merge, single upload) and added the recorded-rate **Edit Rate** feature, including dialog placeholder `Corrected rate per management approval`.
- Fixed all five review findings:
  - `IR-48977A88919A71E3` — approved/held lock uses `approvedBy` and `approvedAt`; approval writes both; UI `canAdjustCommission` checks both; held-restore paths use either marker.
  - `IR-681DD76238DAEE90` — month-lock ordering serializes `adjust`, `preparePayoutList`, `closeMonth` and `approvePayoutList`; reads occur after lock version; stale attempts retry/refuse; approval rejects stale entry amounts.
  - `IR-E5B6BB88FBC7DDCE` — `adjust` retries with fresh read and guards previous `percentBp`/`amountCentavos`; tests assert continuous audit chain and both history reasons.
  - `IR-D23DC9BE4898A64F` — closed-month snapshot released total adjusted by delta with audit details; docs and tests added.
  - `IR-802E817CFE528B34` — stale `08-commissions.md:174` sentence fixed.
- Files definitely changed this session (mixed with pre-existing owner edits in some files):
  - `src/server/services/commissions.ts` (rate edit, locking, retries, approval timestamp, closed-month sync)
  - `src/server/services/payments.ts` (closeMonth month-lock ensure/order and transaction field)
  - `src/server/services/rate-edit.test.ts` (new untracked emulator test, 10 tests)
  - `src/panels/admin/components/commission-shared.tsx` (Edit Rate dialog, cutoff, placeholder)
  - `src/panels/admin/pages/commission-assignment.test.tsx` (Edit Rate UI tests, 6 tests total)
  - `src/panels/admin/pages/commissions-page.tsx` (Edit Rate action; mixed with pre-existing changes)
  - `src/modules/commissions/rules.ts`, `rules.test.ts` (commission stage-amount helper; mixed with pre-existing rate-schedule changes)
  - `src/server/api/schemas.ts` (commission adjust schema; mixed)
  - `src/modules/identity/permissions.ts` and `docs/implementation/role-actions.md` (permission description; mixed)
  - `docs/business-rules/08-commissions.md`, `docs/business-rules/14-igp.md`, `docs/business-rules/13-performance.md`, `docs/implementation/decision-register.md`, `docs/review/implementation-review.md`
  - `workflow/save-session.md` (this snapshot only)
- Report updated through `C:\Users\SSD-ORLANDO\.agents\skills\implementation-review\scripts\report.py` using Python at `C:\Users\SSD-ORLANDO\AppData\Local\Microsoft\WindowsApps\python.exe`.

## 5. Git Working Tree
- Staged changes: none.
- Branch/HEAD: `orlando/develop` at `f861c8b`; no Git writes in this session.
- Unstaged changes: 81 tracked files changed (`4266 insertions(+), 1539 deletions(-)` per `git diff --stat`), mixing this session's fixes with pre-existing owner work on the date-effective commission-rate schedule, rate periods, UI, schema copies, seed data and docs. This session's specific touched files are listed in §4; all other modified/deleted tracked files are pre-existing owner work or unknown attribution (compacted context).
- Pre-existing tracked deletions: `src/app/api/v1/commissions/position-rates/apply/route.ts`, `src/app/api/v1/commissions/position-rates/route.ts`, `src/panels/admin/pages/commission-settings.test.tsx`, `src/panels/admin/pages/commission-settings.tsx`.
- Untracked files (pre-existing owner work except `src/server/services/rate-edit.test.ts`, which is this session):
  - `docs/implementation/rate-schedule/rollout.md`
  - `src/app/admin/commissions/sellers/[id]/page.tsx`
  - `src/app/api/v1/commissions/rate-periods/[id]/edit/route.ts`
  - `src/app/api/v1/commissions/rate-periods/[id]/remove/route.ts`
  - `src/app/api/v1/commissions/rate-periods/route.ts`
  - `src/app/api/v1/commissions/rate-reconciliation/route.ts`
  - `src/app/api/v1/commissions/rates/remove/route.ts`
  - `src/modules/commissions/rate-schedule.test.ts`
  - `src/modules/commissions/rate-schedule.ts`
  - `src/modules/customers/application/register-customer.test.ts`
  - `src/panels/admin/components/contract-sections.test.tsx`
  - `src/panels/admin/pages/rate-schedule.test.tsx`
  - `src/panels/admin/pages/rate-schedule.tsx`
  - `src/panels/admin/pages/seller-commissions.tsx`
  - `src/server/api/rate-periods.test.ts`
  - `src/server/services/rate-edit.test.ts` (this session)
  - `src/server/services/rate-issuance.test.ts`
  - `src/server/services/rate-recheck.test.ts`
- Other modified files include generated `dataconnect/.dataconnect/schema/main/*` and schema copies, seed scripts, many commission rate schedule modules/services/tests and docs; do not overwrite or discard them.

## 6. Pending Tasks
- Owner decision/command required to stage, commit, push or deploy any changes. Nothing was committed in this session.
- Pre-existing reopened report finding `IR-FA5AED27FA149ACE` (`seller-override-stale-audit-previous-value`, override version reuse across delete/recreate) remains Reopened and was not modified.
- Two unrelated pre-existing failures remain in `src/server/services/commissions-f6.test.ts` for member contract-start/addendum lookups because current rate-directory filtering excludes test members without accreditation (expected `'2026-12-01'`, received `undefined`). They also failed before these fixes.
- Production schema migration / applying rate-period schema to production still requires separate owner authorization; local schema/gen files are modified only.
- `check-names` still reports existing `.playwright-mcp` artifact files.
- Other owner roadmap phases in `docs/tasks/todo.md` remain pending and separately authorized.

## 7. Verification State
- Unit/UI/schema tests passed: `npx vitest run src/modules/commissions/rules.test.ts src/panels/admin/pages/commission-assignment.test.tsx src/server/api/schemas.test.ts` → 3 files, 22 tests passed.
- Disposable emulator tests passed: `AFHOMES_REQUIRE_TEST_EMULATORS=1 npx vitest run src/server/services/rate-edit.test.ts` → 10/10 passed, covering real approval then hold lock, legacy approver-only lock, concurrent rate edits audit chain, post-close snapshot/list sync, edit-vs-prepare, edit-vs-closeMonth, edit-vs-approve with signed clawback offset, IGP full-stage and zero-rate edits.
- Related emulator regression passed: `commissions-payout.test.ts` (1), `payout-lock.test.ts` (1), `month-race.test.ts` (1), `payments-f5.test.ts` (8).
- `commissions-f6.test.ts`: 9 passed, 2 known unrelated failures noted above.
- Static checks passed: `npx tsc --noEmit --incremental false`; ESLint on changed TS/TSX files; `node scripts/check-architecture.mjs` (982 files); `git diff --check` on touched files (only pending CRLF warnings).
- `node scripts/check-names.mjs` reports only the two existing `.playwright-mcp` files.
- Not performed this session: production build, browser visual recheck for Edit Rate UI, full emulator suite, production deployment.
- Disposable test emulators were stopped; no test ports (`9296`, `9596`, `9297`, `5433`, `4496`) remain listening.
- Git state read-only checks performed after completion; no staged files.

## 8. Next Session Instructions
- Run `/load`; verify `pwd`, branch `orlando/develop`, HEAD `f861c8b`, and `git status --short` preserving all pre-existing owner changes.
- Inspect `src/server/services/commissions.ts` (month-lock ordering, adjust retry, approval lock, closed-month snapshot), `src/server/services/payments.ts` (closeMonth ensure/order), and `src/server/services/rate-edit.test.ts`.
- Read canonical report with the bundled script: `C:\Users\SSD-ORLANDO\AppData\Local\Microsoft\WindowsApps\python.exe -B C:\Users\SSD-ORLANDO\.agents\skills\implementation-review\scripts\report.py read --root C:\Users\SSD-ORLANDO\Documents\Project\afhomes-platform`; current run `a0b7f9bd-66ab-4368-9070-9795d9def87d`, revision `af564beb...`.
- Do not run Git writes, commits, pushes, deployments, production migrations or destructive operations without explicit owner command. No production schema change was authorized or made.
- If continuing fixes, consider whether the owner wants the reopened override-version finding fixed and whether the two unrelated `commissions-f6` test failures belong to the separate rate-directory work. Re-run disposable emulators/tests as needed and stop them afterward.

## 9. Execution Recommendation
- Phase: fixes complete / waiting for owner review and Git direction.
- Recommended next mode: normal implementation only after explicit owner instruction; otherwise review/handoff.
- Recommended model: DeepSeek V4.1 Flash 1214 (`opencode-go`).
- Effort: medium.
- Ultracode: not needed.
- Token optimization: targeted reads and focused tests only; do not reload all docs or run the full suite unless owner asks.
- Reason: all five findings are implemented and verified locally; remaining actions depend on the owner (commit/push/review direction, optional reopened finding, production schema decision).

<!-- SESSION_SNAPSHOT_END -->
