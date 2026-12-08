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

- Saved on 2026-12-08 at 11:35 (Asia/Manila) using OpenCode with DeepSeek V4.1 Flash. Saving is documentation only.
- Repository `C:/Users/SSD-ORLANDO/Documents/Project/afhomes-platform`, branch `develop`, HEAD `8885a733bab26922bf08f34f9ea67a04317cfd73` (`Record verified Firebase production cutover`). Verified with read-only Git commands.
- Context limitation: this save had no earlier conversation turns, decisions or commands available, only the `/save` request. The handoff was reconstructed from the working tree, committed documents and Git history, so change ownership is marked unknown where it cannot be attributed.
- Session objective: capture the state after the Firebase production cutover and the in-progress split of the deployment record into a runbook and generated evidence. Phase: post-cutover documentation and operations cleanup.

## 2. Current Project State

- Production is recorded as live on Firebase App Hosting at `https://afhomes-platform--afhomes-platform.asia-southeast1.hosted.app`, backend `afhomes-platform`, region `asia-southeast1`, Node 24. Source is GitHub `orlando-afhomes/afhomes-platform`, protected branch `release/v1.0`.
- The runbook records the verified GitHub release flow: PR #2 merged at `103908c`, Firebase automatically deployed it, and smoke checks returned 200 on `/` and `/login`, 307 to login on signed-out `/admin`, and 401 on `/api/v1/customers`.
- The evidence log records the owner-directed retirement of the original source-upload backend `afhomes` on 2026-12-08 11:14; its URL returns 404. The runbook no longer offers it as a fallback.
- Runtime: Firebase Auth with Cloudflare Turnstile, SQL Connect service `afhomes` on Cloud SQL `afhomes-prod` (database `afhomes`), private bucket `afhomes-platform-private`. Restricted mode is off and public pages are open.
- The working tree is mid-refactor: `docs/deployment/deployment-record.md` is now the concise runbook, while the new `docs/deployment/deployment-evidence.md` holds the generated configuration snapshot and activity log.
- No application source code, business-rule document or database schema was changed in the visible uncommitted work.

## 3. Important Decisions

- The owner-directed retirement of backend `afhomes` is recorded in the evidence log. This save did not independently check Firebase or the live URL.
- Splitting the deployment runbook from generated evidence is reflected in `CLAUDE.md`, the generator (`scripts/update-deployment-record.mjs` now targets `docs/deployment/deployment-evidence.md`) and the new evidence file. Whether the split is approved as final was not confirmed in conversation.
- `AGENTS.md` still governs: Git writes and each deployment or cloud action require a direct owner command; routine tests use local emulators; production uses one app deployment and one database.
- No business-rule decisions were changed. The business-rule documents and the company source pack remain authoritative.
- Uncommitted edits other than this snapshot could not be attributed to a session; their ownership is unknown.

## 4. Completed Work

- Commits after the previous snapshot (`91d21af`): `d4234b1`, `ba88dc7`, `7d9af95`, `94011d8`, `a2f9a48`, `cec2684`, `8885a73`. They cover the protected Firebase release flow, restricted replacement configuration, recovery drill, authenticated checks and upload blocker, private-bucket fallback, GitHub release backend, and the verified cutover record.
- Uncommitted edits: rewrote `docs/deployment/deployment-record.md` as a runbook (procedure, troubleshooting, remaining tasks); added `docs/deployment/deployment-evidence.md`; retargeted the generator and its test; removed the App Hosting block from `firebase.production.json`; updated the deployment-record convention in `CLAUDE.md`.
- `workflow/save-session.md` held the previous snapshot (HEAD `91d21af`) before this save.
- Actual verification: not performed in this save. Prior records report the local rehearsal and production smoke checks, but they were not re-run or independently confirmed here.

## 5. Git Working Tree

- Staged: none.
- Unstaged: `CLAUDE.md` (deployment-record convention), `docs/deployment/deployment-record.md` (rewritten from a 230-line record to a 42-line runbook), `firebase.production.json` (App Hosting block removed, 22 lines), `scripts/update-deployment-record.mjs` (target path and snapshot row), `scripts/update-deployment-record.test.mjs` (fixture no longer writes `firebase.production.json`), `workflow/save-session.md` (this snapshot).
- Untracked: `docs/deployment/deployment-evidence.md`.
- Deleted or renamed: none.
- Ownership: the `workflow/save-session.md` change is this save; the other edits predate this call and are marked unknown.
- HEAD unchanged at `8885a73`; no Git writes or deployment actions were performed.

## 6. Pending Tasks

- Decide whether to keep the runbook/evidence split and, if yes, verify it: run `npm run test:deployment`, check references, then request the owner's commit command.
- Sync stale documentation: `docs/development/deployment.md` still calls `deployment-record.md` the "production deployment record"; `docs/implementation/02-full-stack/03-production/launch-checklist.md` has no 2026-12-08 rebuild or cutover rows and its run log still describes the retired `afhomes` backend. The full-stack index and older rehearsal gap lists may also be stale.
- Custom domain `platform.afhomes.com.ph`: add the DNS records generated for the live backend, verify, wait for the certificate, add the Firebase Auth authorized domain, then test sign-in and Turnstile on it.
- Approved imports (sources, scope, mapping, totals); hosted SQL Connect concurrency and wrong-project token checks; remaining browser workflow and report-total checks; Legal confirmation of the clawback addendum before real payouts.
- Operations ownership and alerts; the Cloud SQL maintenance notice for 2026-12-11; file recovery checked separately from database recovery.
- Retire legacy resources only on separate owner commands: old Storage bucket, isolated restore instance, Vercel and Supabase pilot.
- Live state and commit `103908c` are unverified locally: the local `origin/release/v1.0` ref is stale at `d4234b1`, and `git fetch` was not run because it is not automatic under `AGENTS.md`.

## 7. Verification State

- Performed this save: read-only `git status`, `git branch`, `git rev-parse`, `git diff`, `git log`, `git show`, `git branch -a` and `git cat-file`; read the runbook, evidence file and save-session instructions; read back the snapshot.
- Tests, lint, typecheck, build, browser QA and live production checks: not performed in this save.
- `npm run test:deployment` for the changed generator and test: not performed.
- Recorded prior evidence: local rehearsal passed typecheck, lint, build, 1,340 client and module tests, 215 emulator tests; production smoke and private-file checks passed. Not re-verified here.
- Known gap: the cutover commit `103908c` is absent from the local clone, so the recorded production state relies on the runbook and evidence log.

## 8. Next Session Instructions

- Run `/load`, confirm branch `develop` and HEAD, and inspect the working tree before touching files. Preserve all uncommitted work.
- Read `AGENTS.md`, `docs/deployment/deployment-record.md` and `docs/deployment/deployment-evidence.md`. Ask the owner whether the runbook/evidence split is approved before committing or extending it.
- If approved, run `npm run test:deployment`, fix stale references, then stop and request the owner's commit command.
- Do not repeat production or DNS checks without the applicable owner command. Verify live state through approved read-only access and record the exact revision.
- Keep credentials, customer data and access details out of handoffs. Do not fetch, push or deploy without a direct owner command.

## 9. Execution Recommendation

- Phase: post-cutover documentation and operations cleanup.
- Recommended next mode: read-only review of the uncommitted runbook/evidence split, then a small targeted verification and documentation sync.
- Recommended model and effort: a standard coding model at medium effort; use higher effort for production, DNS or recovery work.
- Ultracode: off. Read only the deployment documents and the generator.
- Token optimization: start from the runbook, evidence file and the six changed files; avoid re-reading the full documentation tree.
- Reason: application code is unchanged; the open work is a documentation refactor that needs owner approval and one generator test.

<!-- SESSION_SNAPSHOT_END -->
