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

- Saved at: 2026-12-04 (Asia/Singapore).
- Repository: `C:/Users/SSD-ORLANDO/Documents/Project/afhomes-platform`.
- Branch: `full-stack`. HEAD: `d8cfdef` (`chore: remove stale files and sync documentation`).
- Tool: Codex. Session objective: archive QA and cleanup records, remove confirmed stale files, review project documentation, and correct the hotel opening wording.
- Phase: local documentation and content work complete. Vercel staging QA verified on the earlier staging build. Earlier context includes a compacted conversation summary.

## 2. Current Project State

- The local full-stack app uses Firebase emulators. Start it with the ignored export `.firebase/local-baseline` to keep saved data. Use the separate test emulators for automated integration tests. See `README.md` and `docs/development/testing.md`.
- All 20 recorded findings passed on Vercel staging. Final QA-002 retest was on `d165d6b`, deployment `dpl_F5NYDhHXKbXH3oTcSfPsgJiJbftU`. Missing and archived experiences returned 404; published experiences returned 200. QA-017 through QA-020 passed on `1509b51`.
- The QA1203 cleanup verified zero targeted QA records remained. The owner draft, 10 departments, 457 audit events, two AA reservations, and the closed November 2026 month were preserved. These are recorded closeout counts, not a fresh database check.
- `docs/development/qa-plan.md` is the reusable plan. Historical findings, run evidence, and cleanup closeout are under `docs/implementation/02-full-stack/02-staging/qa-records/`.
- The hotel is still closed, as confirmed by the owner. Commit `d8cfdef` includes the corrected wording “Opening date to be announced” for the public page, card and page description. Deployment of this commit was not performed in this session.

## 3. Important Decisions

- Keep the saved localhost baseline and staging history. Seeding replaces data on the target. Use `npm run emulators:test`, `npm run db:seed:test`, and `npm run test:emulators` for the disposable integration test database.
- The owner deferred regular HR, Finance and Clerk browser sign-ins. Authorized temporary sessions provided QA-020 API evidence.
- The hot-spring count is undecided. The hotel wording does not introduce a new opening date.
- The owner controls Git staging, commits, pushes and deployment. The Firebase hosting rehearsal, billing, imports and production launch require separate authorization under `AGENTS.md`.

## 4. Completed Work

- Preserved QA and cleanup evidence in the archived locations and removed the old QA and cleanup folders after closeout. The editable prototype copy and its checks are recorded in `docs/implementation/02-full-stack/02-staging/qa-records/baseline-cleanup/closeout.md`.
- Merged `PRODUCT.md` into `docs/project.md` and `docs/development/frontend.md`. Removed generated logs and stale reports, including the tracked `bp.json` and `staging-dev.log` and the three local cleanup CSVs whose archive copies were verified.
- Reviewed 113 Markdown files. Updated the README, agent guides, staging roadmap, QA checklist, Help Center guides, and stale audit and permission descriptions. The review did not re-audit the company source documents or verify every external link.
- Updated `src/modules/public-site/content/experiences.ts`, the hotel page metadata, and `src/panels/public/experience/experience-card-list.tsx`. The card replaces the two old saved labels at display time and preserves other saved labels. No database records were changed. Regression coverage is in `src/panels/public/public-links.test.tsx`.

## 5. Git Working Tree

- Verified at the start of this save: branch `full-stack`, HEAD `d8cfdef`, no staged changes, no unstaged changes, and no untracked files reported by Git.
- Previous documentation edits, tracked removals, and hotel code are already included in `d8cfdef`, as verified by `git show --stat HEAD`.
- This save modifies only `workflow/save-session.md` between the markers. The local emulator export is intentionally ignored.

## 6. Pending Tasks

- No recorded staging QA finding remains open. The deferred browser sign-ins remain outside the completed QA evidence.
- Any deployment of the documentation and hotel update, the Firebase hosting rehearsal, and production launch need separate owner direction. The live site was not checked during this save.

## 7. Verification State

- Prior local checks for the changes in `d8cfdef`: 80 public-site tests passed across 12 suites, including three saved-hotel-label cases. TypeScript, lint for changed source files, architecture checks, 536 internal Markdown links and anchors, and `git diff --check` passed.
- The default Turbopack build stalled and was stopped. A restricted Webpack build hit a Windows `.next` write error. The authorized Webpack retry exited 0, generated 167 pages and printed two generic API errors during page generation. The built hotel page contained the corrected wording.
- Browser verification of the new hotel copy, the full test suite for this change, staging redeployment, and production verification were not performed. This save only rechecks Git and the snapshot.

## 8. Next Session Instructions

- Start with `git status --short`, `git branch --show-current`, and `git rev-parse --short HEAD`.
- For local setup, open `README.md`. For release status, open `docs/implementation/02-full-stack/README.md` and its staging QA records. Keep archived evidence, saved local data and staging records intact.
- Wait for the owner to authorize a specific deployment or new implementation task. Do not run Git write commands.

## 9. Execution Recommendation

- Phase: handoff saved. Local fixes are in `d8cfdef`.
- Next mode: read-only review until the owner authorizes a task.
- Model and effort: current model, low effort for review. Ultracode: off.
- Start with the current Git status and evergreen guides. Consult the archived QA evidence if the next task depends on its results.
<!-- SESSION_SNAPSHOT_END -->
