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
- Saved at: 2026-12-23 17:28 (Asia/Manila).
- Repository: AFHomes Platform (`C:/Users/SSD-ORLANDO/Documents/Project/afhomes-platform`).
- Branch: `orlando/develop`. HEAD: `70942d5`.
- Tool and model: Claude Code desktop, Sonnet 5.6 (earlier turns also used other Claude models).
- Session objective: President's sales and collections graphs, commission and allowance graphs, then a year of local sample data.
- Development phase: built and checked locally; not committed, not deployed.
- Note: the conversation was compacted; earlier detail comes from its summary.

## 2. Current Project State
- Reports have a new Teams tab and graphs on Commissions, Leader Allowances and the Admin and Finance dashboards. Every report graph offers Bar, Line, Pie and Table. The Customize panel was removed.
- Chosen graph view is remembered per account (localStorage `afhomes-graphs:<id>:<board>`).
- Production is unchanged by this session. Last recorded there: release `a3df2a5`, app commit `afe32ae` (carried over, not re-checked).
- Local: dev server (3000) and dev emulators (9099, 9199, 9399) were left running; the built-in browser is signed in as the sample Administrator.
- Local emulator now holds Jan to Dec 2026 sample history on 3 teams: 80 customers, 56 contracts and sales, 168 payments, 46 memberships, 28 resort bills, VIP commissions (approved and paid), 5 IGP property sales. No commission payout lists. Sample leaders' appointment date moved to 2026-01-01.

## 3. Important Decisions
- The company rulebook (`C:/Users/SSD-ORLANDO/Documents/AFHomes Document/Business Rules`) is the primary business rule source.
- Sales Performance per team: Closed Deal TCP, Collected Current Month, Collected Previous Month/s (paid now for older sales); TCP counts Closed Deals only; sale closed late counts as Current Month.
- Graphs appear on Dashboard and Reports; PowerPoint request is covered by PDF, print and Download image.
- Commission pies use Approved only; Approved and Paid are never added together.
- Dashboard Line runs from January to the chosen month; Bar and Pie show the chosen month.
- A seller may keep an office-recorded referrer from another team (separate change from the graphs).
- No Git write or deployment without a direct owner command.

## 4. Completed Work
- Server and data: `src/modules/reports/team-movement.ts`, `commission-movement.ts`, `src/server/services/reports.ts`, routes `reports/teams`, `reports/commissions`, `commissions/payroll/history`.
- Screens: `src/panels/admin/pages/teams-report.tsx`, `dashboard/team-performance.tsx`, `components/sales-performance.ts`, `commission-graphs.tsx`, `allowance-graphs.tsx`, `graph-*.tsx`, `src/shared/components/dashboard/`, PDF pages in `documents/graph-pdf.ts`.
- Cross-team referrer: `src/server/services/customers.ts` and sale forms.
- Docs: business rules 11 and 13 amendments, decision register, permission matrix, `docs/tasks/implementation-plan.md`, `docs/review/implementation-review.md` (all 9 findings of this session's review closed).
- Sample history: `scripts/sample-history.ts`, npm script `db:sample:history` (dry run by default, `-- --apply` to write).

## 5. Git Working Tree
- Staged: none. Deleted or renamed: none.
- Unstaged (tracked, this session): the modified files under `docs/`, `src/`, `package.json` (d3 packages and `db:sample:history`), `package-lock.json`.
- Unstaged (pre-existing): `workflow/save-session.md` was already modified before this session with the previous snapshot; keep it out of any feature commit.
- Untracked (this session): `scripts/sample-history.ts`, the three API route folders, `src/modules/reports/`, the new graph components, screens and tests.

## 6. Pending Tasks
- Owner to ask the President: (1) what "Collected Previous Month/s" means, (2) Closed Deals only or also reserved sales in TCP, (3) whether "customizable" means choosing Bar, Line or Pie.
- `scripts/sample-history.ts` had two mistakes fixed (counted date, Anna Flores in the team chain); the records were repaired in place and the fixed script has not been rerun on a clean database.
- `db:sample:clear` on local is blocked by 1 non-sample customer (created 2026-12-18) owned by a sample seller; so the new history cannot be removed with it yet.
- VIP loyalty points tracking the President mentioned: separate, not built.
- Carried over from the previous snapshot, not re-checked: 5 copied seller overrides live still beat the new rate periods; add live IGP rate periods before IGP Series Numbers are issued; 3 live leaders show Needs review; Leader Payroll go-live separate; reopened finding `IR-FA5AED27FA149ACE`.

## 7. Verification State
- Screen and unit tests (4 shards): 6 failures that also fail on the original code (organization-actions 4, data cleanup 1, application reprint 1); 3 others failed once under load and passed alone.
- Server tests: 475 passed, 16 failed (commissions-f6, igp, rate-recheck, rate-issuance), the same 16 as the original code. Run before the Bar/Line/Pie work, which did not change the server.
- Lint and typecheck: passed. Architecture check: passed. `check-names`: 5 old `.playwright-mcp` violations.
- Build: passed before the last small phone line-scroll change; after it, 46 shared dashboard tests, typecheck and lint passed.
- Sample history: typecheck and lint of the script passed before the two fixes and again after.
- Browser QA (local, sample Administrator): Dashboard, Teams, Commissions, Leader Allowances, Sales and Property Sales show data.
- Not performed: membership and resort bill screens, Finance role check after the last changes, production checks.

## 8. Next Session Instructions
- Recommended first action: run `/load`, check `git status`, ask the owner for the President's answers.
- Files to inspect: `docs/tasks/implementation-plan.md`, `docs/review/implementation-review.md`, `scripts/sample-history.ts`.
- Required approvals: a direct owner command for any Git write, deployment or production data change.
- Warnings: if committing, keep the referrer change separate from the graphs and leave `workflow/save-session.md` out; do not run `db:seed` on this emulator, it wipes all local records.

## 9. Execution Recommendation
- Phase: owner review.
- Recommended next mode: normal.
- Recommended model: Sonnet for small fixes; Opus for payroll or commission money rules.
- Effort: medium.
- Ultracode: off.
- Token optimization: read only the files the task touches.
- Reason: remaining work is confirmations and small fixes.

<!-- SESSION_SNAPSHOT_END -->
