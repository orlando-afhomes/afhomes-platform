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
- Saved 2026-12-15 12:13 Asia/Manila; repository `afhomes-platform`; branch `orlando/develop`; HEAD `d0f736a0f0e30c6f79a8c4f5448a5c9c1cc7a9b8`.
- Claude Code. Objective: diagnose the empty production Sales view, change the Super Admin default, and release it. Phase: default live; specific missing record follow-up remains open.

## 2. Current Project State
- Firebase App Hosting in Singapore showed `9a51c6291b8300bf9dce8c80fae9bdb29c06575e` as live. The signed-in production browser confirmed Sales opened on **Team sales** for a Super Admin.
- Earlier production inspection found a sample sale as **Awaiting Approval** under **Team sales** while **My sales** was empty. After deployment, both Team sales and Contracts showed zero rows for the checked session. The specific finalized contract in the owner's later screenshot was not located; no deletion, access issue, or root cause was confirmed.
- Local Next.js was restarted with `npm run dev -- --webpack --hostname 127.0.0.1 --port 3000` after Turbopack returned HTTP 500 with CSS worker exit `0xc0000142`. Firebase emulators were left running; current process state should be rechecked if needed.

## 3. Important Decisions
- Team sales is the default only for active Super Admins with a member link and the existing Team sales option. Manual switching, other defaults, and server visibility rules stay unchanged.
- Customer registration approval does not create a sale. First VIP contract submission records a Pending sale; approval and 25% approved collections are separate from visibility in the list.
- Prior decision: use `portal.afhomes.com.ph`; replacing the existing A record switches traffic away from the old server. Use Firebase's **Migrate domain** flow if it must stay available until cutover. All prior approvals are limited to the actions already authorized.

## 4. Completed Work
- Updated `src/panels/admin/pages/sales-page.tsx` and added `src/panels/admin/pages/sales-page.test.tsx`. Local commit `d0f736a`; isolated release commit `9a51c62` has parent `fba56a3` and exactly the same two changed files, excluding investigation notes in `198574e`.
- With explicit owner approval, pushed `9a51c62` directly to `release/v1.0` without force or a PR; verified the remote branch and Firebase automatic rollout. No production database writes, migration, connector deployment, or Storage rule changes.

## 5. Git Working Tree
- Before this save: clean; no staged, unstaged, untracked, deleted, or renamed files. This save changes only `workflow/save-session.md` (this-session, unstaged). No Git writes during `/save`.

## 6. Pending Tasks
- If asked, trace the exact production contract by reference and check Sales scope, contract linkage, and audit history read-only. Do not retry approvals or create test records in production without explicit approval.
- Domain cutover still pending from prior snapshot: last recorded **Needs setup**. See `docs/deployment/deployment-record.md` for DNS, HTTPS, sign-in and Turnstile checks; no DNS changes in this session.
- Prior Dec 14 customer approval 422 and deal approval 409s remain unresolved; see `198574e:workflow/save-session.md` for evidence and the Dec 9 purge/sign-in 500s. The earlier `b35d1a7` release evidence entry and Finance info-icon browser check remain open.

## 7. Verification State
- Focused Sales test failed on the old default, then all four cases passed. Frontend/domain suite: 1,646 passed. Lint, TypeScript, build, and diff checks passed. Build logged two missing local emulator environment messages during page generation but completed. The full server/API emulator suite was not run for this UI change.
- Local `/` and `/login` returned HTTP 200 after restart; local sign-in not tested. Production browser verified default filter, not visibility of the specific finalized contract. Custom-domain HTTPS/sign-in checks not performed.

## 8. Next Session Instructions
- Run `/load`, verify Git, and wait for the owner. For a missing sale use `src/panels/admin/pages/sales-page.tsx`, `src/server/services/views.ts`, and `src/server/services/contracts.ts`. Prefer read-only evidence and preserve the scope and approval rules. Before any future release, compare its exact diff with the live branch; do not publish session notes as a side effect.

## 9. Execution Recommendation
- Start with read-only investigation. For a focused evidence check, Sonnet 5.5 at medium effort is the project recommendation; Ultracode off. Use narrow audit or log filters and verify the exact record.
<!-- SESSION_SNAPSHOT_END -->
