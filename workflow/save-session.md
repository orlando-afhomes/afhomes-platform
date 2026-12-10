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
- Saved at: 2026-12-10 (Asia/Manila), after the naming-checker fix, the multi-branch push, and the local run with sample data.
- Repository: `afhomes-platform` (`C:\Users\SSD-ORLANDO\Documents\Project\afhomes-platform`).
- Branch: `orlando/develop`; HEAD: `3d919b2`; working tree clean.
- Session objective: fix the implementation-review finding on the naming checker, commit and push to every branch except `release/v1.0`, then run the app locally and seed sample data.
- Development phase: release verification and codebase cleanup, not a new feature phase.
- Context note: this session began from a compacted summary; details before that summary are historical, not re-verified here.

## 2. Current Project State
- The two-word naming rule is now fully enforced: lowercase kebab-case, hyphen separators, no underscores, no internal dots, no camelCase, no double or trailing hyphens, one leading ordering number allowed.
- `3d919b2` holds the naming pass (249 renames, 7 print-template PDFs, 3 dotted config renames, checker, tests, rule docs) and is pushed to `orlando/develop`, `develop`, `claud/develop` and `main`.
- `release/v1.0` remains at `38bccea`; production is still that commit. No deployment was performed.
- Local stack is running: Next dev on 3000, emulators Auth 9099, SQL Connect 9399, Storage 9199, all up, home page HTTP 200.
- Local database currently holds the sample seed (11 sign-in accounts, 4 members, 1 customer, 1 contract, 1 sale, 2 payments, 1 membership, 5 outlets, 3 products, 4 payment schemes, 20 reference entries).

## 3. Important Decisions
- Naming scope is project-authored code and docs; `public/images` and generated files are excluded.
- The three public experience URL folders stay as owner-approved 3-word exceptions, recorded in `naming-ignore.json`.
- `.test`, `.spec`, `.d.ts`, `.generated`, `.config`, `.fixture`, `.stories` are treated as markers, not words; the React `use` prefix counts as a word.
- Dotted names such as `vitest-setup.ts` are the standard, so the old dotted config names were renamed rather than allowlisted.
- Git and deployment actions still require a direct owner command; the owner authorized this session's commit and push to all branches except `release/v1.0`.
- Sample seed replaces existing local records; the owner asked for it and it ran.

## 4. Completed Work
- TDD fix of `scripts/check-names.mjs`: wrote `scripts/name-test.mjs` first (9 tests, 5 failing on camelCase, underscores, internal dots, double/trailing hyphens, middle numbers), then fixed the checker until 9/9 passed.
- Renamed `apphosting.release.yaml` to `apphosting-release.yaml`, `firebase.production.json` to `firebase-production.json`, and `vitest.setup.ts` to `vitest-setup.ts`, updating every reference (`vitest.config.ts`, `docs/deployment/deployment-record.md`, `docs/implementation/02-full-stack/03-production/launch-checklist.md`, `scripts/record-test.mjs`).
- Added `npm run test:names` and wired it into `README.md`, `docs/development/local-setup.md`, and `.github/workflows/release.yml`.
- Committed as `3d919b2` "Rename files to two words and enforce naming" and pushed `orlando/develop`, `develop`, `claud/develop`, `main` by fast-forward.
- Started the local app (background dev server) and opened `http://localhost:3000` in Chrome; seeded sample data; verified a sample login against the Auth emulator.

## 5. Git Working Tree
- Staged: none.
- Unstaged: none.
- Untracked: none.
- Deleted or renamed: none pending; all renames are inside `3d919b2`.
- Branch heads: `orlando/develop`, `develop`, `claud/develop`, `main` = `3d919b2` locally and on origin; `release/v1.0` = `38bccea` locally and on origin.

## 6. Pending Tasks
- Release to production only on a direct owner command; `release/v1.0` and the deployed app are still at `38bccea` / `build-2026-12-09-003`.
- Reconcile `docs/review/implementation-review.md`: the bundled writer still rejects it with "Report format is unrecognized or manually edited", so the fixed finding is not recorded there.
- Remaining Phase 2/5/6 roadmap work, and the owner decisions listed in `docs/tasks/todo.md`, wait for approval.
- Optional: reseed or reset the local database, and stop the background dev server, on request.

## 7. Verification State
- `npm run test:names`: 9/9 passed (the red phase had 5 failures before the checker fix).
- `npm run test:hooks`: 1/1 passed.
- `npm run test:deployment`: 5/5 passed.
- `npm run check:names`: no violations on the real tree.
- `npm run lint`: passed, architecture and naming checks on 927 files.
- `npx tsc --noEmit`: passed.
- Client/module suite: 189 files, 1,435/1,435 passed.
- Emulator suite: 47 files, 262/262 passed, none skipped.
- `npm run build`: passed.
- `git diff --check`: clean.
- Browser QA: home page HTTP 200 and Chrome window "AFhomes Platform"; the sample login was accepted by the Auth emulator. Full browser walkthroughs were not repeated this session.

## 8. Next Session Instructions
- Read `AGENTS.md` first; Git and deployment still need direct owner commands.
- Inspect `scripts/check-names.mjs`, `scripts/name-test.mjs`, `naming-ignore.json` and `.github/workflows/release.yml` before touching naming again.
- For local runs use `scripts/local-api.env` with `npm run emulators` and `npm run dev`; the env file is local-only and points at this machine.
- Ask the owner before any release, reseed, record deletion, migration or report rewrite.
- Warning: `workflow/save-session.md` Part A text is double-encoded (shows as garbled dashes); preserve it and edit only between the markers.

## 9. Execution Recommendation
- Phase: release verification and cleanup complete; awaiting owner direction.
- Recommended next mode: review or small authorized tasks; no autonomous release.
- Recommended model: current model is adequate; use a stronger model only if a design decision reopens.
- Effort: medium.
- Ultracode: not configured.
- Token optimization: read only the files named in sections 5 and 8.
- Reason: every automated check and the local run pass; the remaining risk is unapproved production or Git work.
<!-- SESSION_SNAPSHOT_END -->
