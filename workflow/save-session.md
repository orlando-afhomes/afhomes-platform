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

- Saved at: 2026-12-06 11:26 (Asia/Manila).
- Repository: `C:/Users/SSD-ORLANDO/Documents/Project/afhomes-platform`.
- Branch: `full-stack`. HEAD: `4ee779c` (`chore: remove generated QA checklist and ignore outputs`), pushed to `origin/full-stack` (`b769aac..4ee779c`).
- Tool and model: OpenCode desktop; the current model is not verified in this snapshot.
- Session objective (Dos's instruction): commit the whole working tree, push, deploy the frontend/backend/API/schema to staging, and verify it; then remove the generated QA checklist and redeploy.
- Development phase: Vercel staging pilot; the committed QA closeout and review fixes are now live.

## 2. Current Project State

- Staging alias `https://afhomes-platform.vercel.app` serves `dpl_9eFNKHYMkhjEQ8KK2ngA4Nr1Hfz6` (Ready, 2026-12-06T03:20:30Z / 11:20 Manila), built from `4ee779c` on the Production target.
- Staging database: `firebase dataconnect:sql:diff` reported an exact schema match for `afhomes-staging`; `firebase deploy --only dataconnect` deployed connector `server` and the compatible schema.
- Review report `docs/review/implementation-review.md`: 44 resolved, 9 open, 2 needs verification, 0 critical.
- QA matrix (`docs/testing/coverage-matrix.csv`): 382 cases, 178 PASS, 0 FAIL, 39 PARTIAL, 164 BLOCKED, 1 NOT_TESTED; release readiness is still not established.

## 3. Important Decisions

- Dos explicitly authorized commit, push and staging deploy on 2026-12-06; this superseded the usual "owner commits" restriction for this task only.
- The earlier cleanup (unused Separator, six retired prototype files, two scratch files) was approved by Dos and included in the commit.
- Left for the owner: Customer ID reuse after a rejected delete; forfeited amount after a reversal; contract cancellation versus an active membership; public endpoint rate limiting; JSON-array lost updates; `fetchAllPages` server paging; script/style CSP; portal contract; `cleanup-*` scratch copies; document inventory/archive.
- Restrictions: no production deploy, no further deletions, no infrastructure change without explicit approval.

## 4. Completed Work

- Committed 80 files as `6cc3e20` (2,549 insertions, 1,144 deletions): rejected-application delete route, pagination, login updates, guards on payment/sale/IGP transitions, client/date/header hardening, retired-file cleanup, QA records, review report and decision updates.
- Pushed `full-stack` to `origin` (`b9e1060..6cc3e20`).
- Deployed Vercel staging `dpl_DHSWt22rXoFzBPfmMkTUGDKhFXgA`; deployed the staging SQL Connect connector and schema.
- Removed the generated `outputs/afhomes-qa-checklist.html` (never tracked; 404 on the prior deployment), added `/outputs/` to `.gitignore`, committed `4ee779c`, and redeployed as `dpl_9eFNKHYMkhjEQ8KK2ngA4Nr1Hfz6`.
- Updated `docs/testing/release-readiness.md`, `docs/testing/run-log.md` and this snapshot with the deployment and verification evidence.

## 5. Git Working Tree

- Staged changes: none.
- Unstaged: `workflow/save-session.md` and the two QA record edits; they are the follow-up records commit to be pushed after this snapshot.
- Untracked: none.
- Deleted: the eight tracked retired/removed files are in `6cc3e20`; the untracked QA checklist is removed from disk and ignored.

## 6. Pending Tasks

- Commit and push the records update and this snapshot (covered by the same owner authorization).
- Browser checks that need a Super Administrator session: Finance dashboard shortcuts, Stay Points note, rejected-application delete menu/dialog.
- Resolve the 9 open review findings that need owner rulings or design work (section 3).
- Consider rotating the staging Turnstile secret that appeared once in an earlier tool output; it is not stored in a file.

## 7. Verification State

- `npx tsc --noEmit`: 0 errors.
- `npm run lint`: 0 errors, 3 pre-existing workflow warnings; architecture check passed over 875 files.
- `npx vitest run`: 1,292 tests passed, 116 skipped, 0 test failures; the 21 emulator suites reported setup errors because the disposable database was not seeded at that moment.
- `npm run test:emulators` after `npm run db:seed:test`: 33 files, 175 tests passed, none skipped.
- `npm run build`: passed.
- Live staging: `/`, `/login`, `/login/sales` and `/api/v1/public/experiences` return 200; framing, referrer and nosniff headers present; Turnstile clears on login; signed-out `/api/v1/session` returns 401.
- QA checklist: `https://afhomes-platform.vercel.app/outputs/afhomes-qa-checklist.html` returned 404 on the prior deployment; the file is removed locally and `/outputs/` is ignored.
- Not performed: authenticated staging browser flows; production deploy; full axe/DOM recheck after this deployment.

## 8. Next Session Instructions

- Start with `git status --short`, `git branch --show-current`, `git rev-parse --short HEAD`; verify the alias still points to `dpl_DHSWt22rXoFzBPfmMkTUGDKhFXgA`.
- Run authenticated browser checks only with Dos's chosen credentials; do not retry Cloudflare challenges in a loop.
- Obtain owner decisions for the 9 open findings before code work that changes financial behavior.
- Required approvals: production, further file deletions, schema changes beyond the verified match, infrastructure.

## 9. Execution Recommendation

- Phase: Vercel staging pilot, deployed QA closeout.
- Recommended next mode: normal; authenticated verification and owner decisions.
- Recommended model: not verified; use the project's current routing guidance.
- Effort: medium.
- Ultracode: off.
- Token optimization: read the report and QA records only, no repo-wide scans.
- Reason: the deployment is verified; what remains is authenticated QA and rulings.
<!-- SESSION_SNAPSHOT_END -->
