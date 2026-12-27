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
- Saved at: 2026-12-27 11:39 (Asia/Manila).
- Repository: AFHomes Platform (`C:/Users/SSD-ORLANDO/Documents/Project/afhomes-platform`).
- Branch: `orlando/develop`. HEAD: `07cbecf`.
- Tool and model: Claude Code desktop, Sonnet 5.6 at save (earlier turns also used Opus 5.6).
- Session objective: report UI fixes, releases, live sample data, live ID scan fix.
- Development phase: live in production, with one failed release still to retry.
- Note: long session; this snapshot is from the conversation and read-only Git checks.

## 2. Current Project State
- **Live site still runs the 10:00 build (commit `d163862` code). The ID scan is still broken there.**
- Release `8269832` on `release/v1.0` (11:19 build `cb902db0`) FAILED the type check: `src/server/ocr/worker-files.test.ts(5,8): error TS1192: Module '"/workspace/next.config"' has no default export.` App Hosting rewrites `next.config.ts` during its build.
- The fix is made locally (the test reads `next.config.ts` as text). Not committed, not pushed.
- `orlando/develop`, `develop`, `claud/develop` are at `07cbecf`; `main` `f861c8b` untouched.
- Live database holds 563 sample records added today (10 sample sellers, 83 customers, 56 sales, 168 payments, 5 IGP sales). Counts and totals verified: sales PHP 11,364,000, verified payments PHP 5,348,000, commissions PHP 732,900. Real rates, AA numbers and reservations unchanged.
- Live ID scan cause: the build omitted packages the tesseract.js worker loads (`Cannot find module 'bmp-js'`); the worker never answered and the per-user lock stayed (`scan_in_progress`). Fix in `next.config.ts` plus a 90 s limit in `src/server/services/ocr.ts`.
- `portal.afhomes.com.ph` still points to the old server (DNS pending).

## 3. Important Decisions
- Company rulebook (`C:/Users/SSD-ORLANDO/Documents/AFHomes Document/Business Rules`) is the primary business rule source.
- Git writes and deployments need a direct owner command.
- Live sample data: only through `npm run live:sample` on the owner's command (`AGENTS.md` section 4). Names carry "Sample"; kept until the owner says remove; must be removed before the first real month close, payout list or payroll (January 2027). Do not put real sellers on sample customers or under sample leaders (removal stops).
- Reports: Closed Deals only in TCP; commission pies use Approved only.

## 4. Completed Work
- Report UI (live): shorter button labels, icons, boxed team note, two-line month labels, no "(estimate)" in labels, spinner replaces button icons while loading.
- ID entry pop-up (live).
- Sample tooling: `scripts/live-sample.ts`, `src/data/seed/{history,live-target,sample-graph}.ts`; `sample-history.ts` and `sample-clear.ts` use the shared modules. Rehearsed add, refusals and removal on test emulators.
- ID scan fix committed (`21e0882`), not live.
- Commits today: `af38e48`, `d163862`, `21e0882`, `07cbecf`.

## 5. Git Working Tree
- Staged: none. Untracked: none. Deleted or renamed: none.
- Unstaged (this session): `src/server/ocr/worker-files.test.ts` (build fix) and this snapshot file.

## 6. Pending Tasks
- On the owner's command: commit the test fix, push the three branches and `release/v1.0`, watch Cloud Build, then the owner scans a real ID on the live site.
- Check the live screens signed in (sample data, reports) - not performed.
- Remove the live samples before January 2027 closing or payroll.
- President questions still open: meaning of "Collected Previous Month/s", reserved sales in TCP, meaning of "customizable".
- Older items carried over, not re-checked: 5 copied seller overrides live still beat the new rate periods; add live IGP rate periods before IGP Series Numbers are issued; 3 live leaders show Needs review; leader payroll go-live; finding `IR-FA5AED27FA149ACE`.
- Export Allowances has no loading state (offered, not requested).

## 7. Verification State
- After the test fix: the worker files test, `npx tsc --noEmit` and `npm run build` pass.
- Earlier today: 349 OCR-related tests passed; screen suite 262 files passed, 2 older failures (data cleanup, application reprint); server emulator suite not rerun this session.
- Lint on `src` and `scripts` and the architecture check passed before commit `07cbecf`; not rerun after the test fix. Full `npm run lint` also scans temporary files under `.firebase/`.
- Scan worker verified locally from only the files the build traces. Not tested: live scan, real camera, live memory use (local peak about 280 MB, limit 1 GiB).

## 8. Next Session Instructions
- First action: ask the owner to approve releasing the test fix; then confirm the Cloud Build succeeds (console: Cloud Build, History) before saying anything is live.
- Lesson: a local build passing does not prove the App Hosting build; check the build status after every release. Detect a new live build by the `"b"` id in the `/login` HTML, then confirm in Cloud Build if it does not change.
- Do not run `db:seed` on the local emulator; it wipes local records.

## 9. Execution Recommendation
- Phase: release fix.
- Recommended next mode: normal.
- Recommended model: Sonnet for this release; Opus for money rules.
- Effort: medium.
- Ultracode: off.
- Token optimization: read only the files the task touches.
- Reason: a small verified fix remains to release.

<!-- SESSION_SNAPSHOT_END -->
