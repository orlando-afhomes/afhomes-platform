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
- Saved at: 2026-12-15 07:11 Asia/Manila. Repository: `afhomes-platform`. Branch: `orlando/develop`. HEAD: `b35d1a7d758ae19c8e7ad5b406f07b73bc6765aa`.
- Tool: Claude Code. Earlier context was compacted; the release and checks below are recorded from the available conversation. Objective: Activity pagination, the Permanent Delete switch, and contract terms-change UI, followed by the owner-authorized production release. Phase: released; handoff only.

## 2. Current Project State
- Firebase App Hosting in `asia-southeast1` showed `b35d1a7` as the live rollout from `release/v1.0`. Public and signed-out checks passed. No database migration, connector deploy, or Storage-rule change was performed.
- `76d894f` (auto-issued signed amendment references and row/detail action parity) was already on the integration branch and is included in this release. `b35d1a7` adds the three features listed below.
- Local dev server was relaunched after rollout; readiness after that launch was not verified. Recheck localhost and emulator ports before reuse.

## 3. Important Decisions
- Owner restored the default-off Permanent Delete switch in Settings > Data Cleanup. Only authorized Super Administrators can change it. While off, the server blocks permanent record purges, Audit Logs deletion, and delete-note removal; ordinary deletes are unchanged. The setting uses a fresh singleton key and is enforced inside destructive transactions. Existing receipt jobs retain durable recovery state.
- Show **Terms Change** on screen while preserving API identifiers, audit codes, and stored records. Use full card-level names in their metal colors, remove the accent stripe, and show the Finance review text through an info icon. Hide the action footer when it has no buttons.
- Owner authorized this commit, push, direct merge without PR, production app rollout, and Chrome/Firebase inspection. These do not authorize new Git writes, deployment, or production data changes in a later session.

## 4. Completed Work
- Activity: server pagination, reset on filter change, clamp when totals shrink, no count-summary line. See `src/panels/admin/pages/activity.tsx` and `src/panels/admin/activity.test.tsx`.
- Data Cleanup: default-off switch and permission-aware controls, audit of setting changes, and retry-safe receipt purges. See `src/panels/admin/pages/data-cleanup.tsx`, `src/data/queries.ts`, `src/server/services/{data-cleanup,purge-gate,payments}.ts`, and the December 14 decision in `docs/implementation/decision-register.md`.
- Contracts: shared Terms Change and Card Level Change cards, full tier names, status/steps, hover Finance note, and no empty footer. Updated user-facing labels across menus, dialogs, history, Finance and audit views, and error text. See `src/panels/admin/components/{amendment-card,contract-dialogs}.tsx` and `src/panels/admin/pages/{contract-detail,collection-detail}.tsx`.
- Committed `b35d1a7` and fast-forwarded `orlando/develop`, `develop`, and `release/v1.0` without a PR or force-push. Remote tips were verified at release time. Firebase App Hosting rolled out that commit automatically.

## 5. Git Working Tree
- Before `/save`: clean. Staged changes: none. Unstaged changes: none. Untracked files: none. Deleted/renamed files: none.
- This save changes only `workflow/save-session.md` (this-session, unstaged). No Git writes during `/save`.

## 6. Pending Tasks
- No explicit implementation task is open. The separate production deployment evidence entry for `b35d1a7` was not added. `docs/tasks/todo.md` still carries the in-progress cleanup-switch item in the release.
- Signed-in production verification of the changed screens and browser verification of the final info-icon interaction were not performed. Delete Notes confirmation dismissal when the switch turns off has no dedicated test; single, customer, and bulk purge dismissal are covered.
- Carry-over from the prior snapshot, not re-verified: owner decisions on Collections columns, payroll export menu shape, cancellation self-decision, and the sales Correct Commission receipt flag; possible reconciliation-query enablement and payroll/IGP readiness follow-ups. Do not treat these notes as authorization or current defects without checking.

## 7. Verification State
- Release checks passed: `npm run lint`, `npx tsc --noEmit`, `npm run build`; 1,642 frontend/module tests across 226 files; 57 tests across five disposable-emulator suites (`contracts-f4`, `tier-change`, `data-cleanup`, `cleanup-failure`, `payments-f5`). Full server/API emulator suite not performed for this release.
- Production: Firebase Console showed the live commit; `/` and `/login` returned 200, signed-out `/admin` returned 307, and signed-out `/api/v1/customers` returned 401. Signed-in production UI and mobile checks not performed.
- Earlier local Next.js worker retry-limit error did not reproduce on later requests; server was restarted. The exact cause was not confirmed. One earlier targeted run failed without retained details; the rerun passed 30/30 and later release checks passed.

## 8. Next Session Instructions
- Run `/load`, verify the branch and tree, and wait for the owner's next instruction. Check `docs/deployment/deployment-record.md` if asked to finish release evidence or signed-in smoke checks. Check emulator targets before tests; never seed or clear non-local data.
- Preserve the server-side purge gate and approval rules. Do not stage, commit, push, merge, deploy, or modify production data without the required direct owner authorization.

## 9. Execution Recommendation
- Phase: release complete; verification follow-ups only if requested. Mode: read-only for evidence/review. For a routine focused follow-up, recommended Sonnet 5.5 at medium effort; no setting change made. Ultracode off by default.
- Use focused checks for the requested follow-up unless a release or broader regression requires the full suite.
<!-- SESSION_SNAPSHOT_END -->
