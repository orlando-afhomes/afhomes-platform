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
- Saved at: 2026-12-11 16:13 +08:00 (Asia/Manila).
- Repository: `afhomes-platform`; branch: `orlando/develop`; HEAD: `dffb012`.
- Tool: Claude Code (`claude/combo/team-planning`, as reported by the environment).
- Objective: refresh the handoff only. Phase: local maintenance. Earlier work and checks are carried forward from the previous snapshot; this save verified the working tree, not the running app.

## 2. Current Project State
- `/verify` has a shorter acknowledgement and links to the Official Gazette PDF of the Data Privacy Act of 2012. The full privacy notice and required checkbox are unchanged.
- Next.js and the local Auth, Storage, and SQL Connect emulators were last verified running in separate Windows terminals. No reset or reseed was run; the saved emulator baseline was present.
- Prior snapshot only: production App Hosting reported rollout success for `5de96f9`, which added existing-employee seller prefill. Independent production verification remains pending.

## 3. Important Decisions
- The owner requested shorter checkbox wording and an official law link. The link opens in a new tab; no data collection, privacy policy, or authorization behavior changed.
- Retain ordinary emulator data. The owner requested a local backup; replacing the existing startup baseline was blocked, so the export was saved separately. No reset, Git write, or deployment was performed.

## 4. Completed Work
- `src/modules/public-site/privacy-notice.ts`: shortened the acknowledgement without dropping the agreement or its stated purposes.
- `src/panels/public/components/verify-dialogs.tsx`: linked the official Gazette PDF and indicated that it opens in a new tab.
- `src/panels/public/components/verify-dialogs.test.tsx`: checks the official link and the required acknowledgement before Continue.
- Started the local stack in separate Windows terminals after earlier session-managed processes stopped. Next.js is bound to localhost.

## 5. Git Working Tree
- Staged: none. Untracked, deleted, or renamed: none.
- Unstaged, present before this save: the three privacy files in section 4 (prior implementation per the previous snapshot) and `src/panels/admin/pages/data-cleanup.tsx` (origin unknown; vertical spacing changed from `tw:gap-5` to `tw:gap-8`, with no logic change).
- `workflow/save-session.md` was already unstaged and is the only file edited by this save. No Git write operations were performed.
- Local emulator data was exported separately to `.firebase/local-backup-20261211-155938`. The startup baseline is unchanged.

## 6. Pending Tasks
- No implementation remains for the privacy dialog request. Manual browser review of the updated dialog was not performed. Changes are local and uncommitted.
- Carried forward from the prior snapshot: independent signed-out production smoke check after a DNS resolution failure; investigate missing My Account details only if reported again. Production Testing mode and Legal/DPO review were not rechecked.

## 7. Verification State
- This save: `git diff --check` passed before the snapshot edit. Tests, lint, typecheck, build, browser QA, and runtime checks were not performed. The results below are from the previous snapshot and do not verify the cleanup spacing edit.
- Targeted Vitest: new link test failed as expected before the fix; all 8 dialog tests passed afterward. Full Vitest: 1,560 passed, 186 skipped, 0 failed.
- Lint, naming, architecture, TypeScript, local production build, and diff whitespace checks passed.
- Official Gazette PDF returned HTTP 200 with `application/pdf`. Most recent localhost check: `/login` and `/api/v1/public/experiences` returned HTTP 200; emulator ports 9099, 9199, and 9399 were listening. No signed-in or visual browser check was performed for this change.
- Firebase reported `Export complete`, then exited with code 9: `Assertion failed: !(handle->flags & UV_HANDLE_CLOSING), file src\win\async.c, line 94`. The new local backup’s metadata and nonempty Auth, SQL Connect, and Storage export directories were verified. Restore was not tested.

## 8. Next Session Instructions
- Use `/load`, then check Git and localhost before doing more. For visual review, open `/verify` on localhost and check the notice, law link, and checkbox without submitting visitor details.
- If restarting locally, use `npm run emulators` and `npm run dev -- --hostname localhost`. Stop ordinary emulators with one Ctrl+C and let the export finish. Do not reseed existing local data.
- Only run production checks when requested; start with signed-out checks per `docs/deployment/deployment-record.md`. Git writes, deployment, and live test records each require separate owner authorization.

## 9. Execution Recommendation
- Phase: local verification and maintenance. Next action: read-only browser review if requested; otherwise wait for the owner.
- No model or effort change is needed for a local smoke check. Ultracode is not needed; keep checks limited to the affected dialog or requested environment.
<!-- SESSION_SNAPSHOT_END -->
