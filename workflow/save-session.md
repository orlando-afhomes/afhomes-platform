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
- Saved at: 2026-12-13 09:38 +08:00 (Asia/Manila).
- Repository: `afhomes-platform`; branch: `orlando/develop`; HEAD before commit: `845196b`.
- Objective: record the December 9 owner decisions in the canonical docs (Step 1) and simplify final reports. Phase: documentation and post-release follow-ups.

## 2. Current Project State
- No app behavior changed this session. The prior snapshot records Firebase App Hosting build `build-2026-12-11-002` on `e206b2f` and a signed-out homepage HTTP 200. Live rollout and signed-in behavior were not rechecked.
- Activity uses scoped audit reads (`src/server/services/audit-read.ts`, `src/modules/audit/event-access.ts`) and the admin notification provider. Read markers are local to each browser and identity.

## 3. Important Decisions
- Step 1 records the December 9 decisions: HR cannot access Roles or edit role access; Non-Standard changes require audited Super Administrator approval and confirmation by a different Finance user, unless the Super Administrator does both; no change fee or waiting period.
- Verified credit counts as the replacement initial payment. Membership requires full payment and normal activation. Already-paid BA/PA on removed Closed Deals are offset against future allowances, not collected in cash. Paid Personal Bonus stays manual. An agreed price reduction at the same level triggers the existing clawback.
- Default implementation reports are short and plain. Technical reports are on request. Verification, owner approval, Git and deployment safeguards remain in force.

## 4. Completed Work
- Updated `docs/business-rules/` docs 01, 05, 06, 07, 08, 09 and 13 against the December 9 decision register and relevant company sources. Removed superseded open-question wording.
- Updated repo `AGENTS.md` and `CLAUDE.md` and aligned the local global reporting rules for OpenCode, Claude Code and Codex. Those global files are outside Git. The owner received paste-ready wording for web tools; their settings were not changed.
- Verified the three global reporting rules match and reviewed the repository instruction changes. `git diff --check` passed for the documentation work before this save.

## 5. Git Working Tree
- Before save: no staged, untracked, deleted or renamed files. Unstaged: the seven rule docs and the two repo instruction files, all from this session. The save also updates `workflow/save-session.md`.
- The owner requested commit, push and merge without PR after the save. This snapshot precedes those operations; verify their results on resume. No deployment, release branch change or production migration requested.

## 6. Pending Tasks
- Next build step, when authorized: Non-Standard approval flow. Later: paid BA/PA offsets and same-level commission clawback. See `docs/tasks/todo.md` Phase 1; its docs-first item is complete. Excel workbook replacement is on hold; custom domain comes last.
- If authorized, verify signed-in Activity visibility and record boundaries, especially after seller transfers, then unread behavior at the 2,000-event feed and 1,000-marker limits. Browser coverage for read state, new arrivals during mark-all, and delayed seller-photo changes is still pending.
- Test the new reporting style in fresh OpenCode, Claude Code and Codex sessions; file checks alone do not prove each tool loads and follows the rules.

## 7. Verification State
- No app tests, lint, typecheck, build, browser QA or runtime checks performed this session; changes were documentation and instructions only.
- Prior release notes report 1,574 Vitest passes and 186 skips without emulators. Signed-in hosted and end-to-end emulator checks remain unverified. Earlier naming blocker was cleared before this session.

## 8. Next Session Instructions
- Use `/load`, confirm current Git state, and wait for direct authorization before the next implementation step. The December 9 decisions are in `docs/implementation/decision-register.md` and the amended canonical docs.
- If Activity verification is requested, use isolated local emulators. Preserve `.firebase/local-baseline`; do not create production test records without approval.

## 9. Execution Recommendation
- Phase: documentation complete; implementation steps 2–4 and post-release checks pending. Next mode: plan or read-only review until the owner authorizes implementation.
- Model: current planning model; effort: normal; Ultracode not needed. Keep the next session focused on one authorized task.
<!-- SESSION_SNAPSHOT_END -->
