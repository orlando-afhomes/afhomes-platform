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
- Saved at: 2026-12-11 (Asia/Manila), after fixing local sample-data loading and emulator persistence.
- Repository: `afhomes-platform` (`C:/Users/SSD-ORLANDO/Documents/Project/afhomes-platform`).
- Branch: `orlando/develop`; HEAD: `1cd023a`; working tree: 2 modified files and 1 untracked file, all from this session.
- Tool/model: OpenCode (DeepSeek V4.1 Flash).
- Session objective: run the project on localhost, explain why the documented sample logins failed, and stop local data from disappearing across emulator restarts.
- Development phase: local developer setup and maintenance; production untouched.
- Context note: the full conversation is available; nothing was compacted in this session.

## 2. Current Project State
- Dev server was left running at `http://localhost:3000` (port 3000 listening) and the emulators are running through the new `npm run emulators` script (auth 9099, SQL Connect 9399, storage 9199).
- Local emulator database now holds the sample dataset: 11 sign-in accounts, 7 staff, 1 customer, 1 contract, 1 sale, 2 payments.
- `.firebase/local-baseline` (gitignored) now contains that sample dataset, so every normal start restores it.
- Production is live on `d8b0cff`; no production action was taken. Local refs say `develop` = `1cd023a`, `release/v1.0` = `d8b0cff`; no fetch was run.

## 3. Important Decisions
- Owner decision (2026-12-11): sample data is loaded once and kept; records the owner adds must persist across emulator restarts.
- Owner declined automatic periodic saving; keep it manual. A single `Ctrl+C` on the emulator terminal saves everything; `npm run db:save` is an optional mid-session snapshot.
- Persistence is implemented by `scripts/run-emulators.mjs`: it imports the baseline when it exists and always exports on exit. `emulators:fresh` starts empty; `db:seed:sample` reloads the sample data.
- Seed commands still clear the local database, so reseeding stays a deliberate reset (fresh start plus seed).
- The earlier snapshot's pending items still stand (production Testing mode, optional production delete test, Legal/DPO wording review).

## 4. Completed Work
- Created `scripts/run-emulators.mjs` (baseline import when present, export on exit, passes extra arguments through).
- Modified `package.json`: `emulators` now runs that script; added `emulators:fresh` and `db:save`.
- Modified `docs/development/local-setup.md`: rewrote step 4 around the persistent default and the reset path, and documented the clean-seed login.
- Ran `npm run db:seed:sample`; reported counts: 11 user accounts, 7 staff, 1 customer, 1 contract, 1 sale, 2 payments, 4 members.
- Exported the sample data into `.firebase/local-baseline` with `firebase emulators:export ... --force`.
- Verified sign-in with `antonio.reyes@sample.afhomes.test` / `P@ssword` through `/api/v1/session` (200) and `/api/v1/customers` (200, 1 item), including after a full emulator stop and restart with the new script.
- `node --check scripts/run-emulators.mjs`, `npm run lint` (naming and architecture included), and `npm run db:save` all passed.

## 5. Git Working Tree
- Staged: none.
- Unstaged (this session): `package.json`, `docs/development/local-setup.md`.
- Untracked (this session): `scripts/run-emulators.mjs`.
- Deleted or renamed: none. Nothing was committed or pushed.
- Note: earlier in the session an external reset to `166683c` and checkout to `claud/develop` discarded the first copy of these edits. The owner switched back to `orlando/develop` (`1cd023a`) and the edits were reapplied; this snapshot reflects the reapplied work.

## 6. Pending Tasks
- Owner decision: commit these three changes or keep them local. Git needs a direct owner command.
- Open from the previous session: turn off production Testing mode before real users; optional production permanent-delete test; external Legal/DPO review of the audit-delete wording.
- Optional and declined: automatic periodic emulator saving.

## 7. Verification State
- Passed: sample sign-in end to end (session and customers API), restart import test, `npm run lint`, `node --check`, `package.json` parse, `npm run db:save` export.
- Known noise: on Windows, `firebase emulators:export` prints a libuv assertion after "Export complete"; the export itself succeeds.
- Not performed: full unit or emulator suites, `npx tsc --noEmit`, `npm run build`, because no application or TypeScript code changed.
- Not verified: clicking the login form in a browser; the check was API level.

## 8. Next Session Instructions
- Read `AGENTS.md` and this snapshot first; Git, release and deployment need direct owner commands.
- Local start: terminal 1 `npm run emulators` (loads and saves the baseline), terminal 2 `npm run dev`; stop the emulators with one `Ctrl+C` and wait.
- Sample logins: any `@sample.afhomes.test` account with `P@ssword`; the clean seed account is `orlandodelacruz@afhomes.com.ph` / `Afhomes@2026`.
- Do not reseed unless asked: seed commands clear local data. Verify running processes before assuming the app is up.

## 9. Execution Recommendation
- Phase: local setup fixed; maintenance only.
- Recommended next mode: small authorized tasks.
- Recommended model: current model is adequate.
- Effort: low.
- Ultracode: not configured.
- Token optimization: read only the paths named in sections 4 and 8.
- Reason: no open code defects; remaining work is an owner decision plus external review.

<!-- SESSION_SNAPSHOT_END -->
