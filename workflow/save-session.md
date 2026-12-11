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
- Saved at: 2026-12-11 14:41 +08:00 (Asia/Manila).
- Repository: `afhomes-platform` at `C:/Users/SSD-ORLANDO/Documents/Project/afhomes-platform`.
- Branch: `orlando/develop`; HEAD: `5de96f9`.
- Tool/model: OpenCode, Team Implementation.
- Session objective: prefill Add IST/OST from an existing employee, check staff details in My Account, then commit, push, and deploy as authorized.
- Development phase: maintenance; production rollout succeeded per App Hosting, independent smoke check pending.
- Context note: early work was available through a compacted conversation checkpoint; later changes and release actions were visible directly.

## 2. Current Project State
- Verified: remote `orlando/develop` and `release/v1.0` both point to `5de96f9ba4a9ce5a00aa84fc5fa1786f8740b9cb`. GitHub's App Hosting rollout check for that commit reports `completed/success` for backend `afhomes-platform` in `asia-southeast1`.
- Add IST and Add OST share `src/panels/admin/pages/seller-dialog.tsx`. My Account reads the signed-in user's linked staff profile through `/api/v1/staff/self`.
- Local Next.js and ordinary emulators were running during browser QA; current process status was not rechecked during save. Local persistence remains in `scripts/run-emulators.mjs` (`4102d4f`).

## 3. Important Decisions
- Existing Employee only: prefill staff details once, without live syncing or writing back to Staff. Use the existing login. Keep other approved prefilled fields and seller-only fields as before.
- Copy the staff photo into the seller's own private upload on save; operators can replace or remove it. Copy and lock Facebook and TIN even when blank. Copy government ID type and number and lock the pair only when both staff values are present; either missing leaves both editable. New Individual and Returning Seller do not gain these locks.
- Owner authorized staging, commit, push to the working branch, and direct fast-forward of `release/v1.0` for Firebase App Hosting. No authorization was given for database, Storage rules, or production test records.
- Keep the ordinary emulator baseline; do not reseed or reset it without authorization. No periodic save job was approved.

## 4. Completed Work
- `5de96f9` (Prefill seller profiles from existing employees): updated `src/panels/admin/pages/seller-dialog.tsx`, `src/panels/admin/pages/seller-dialog.test.tsx`, `src/modules/organization/types.ts`, `src/server/services/organization.test.ts`, and `vitest-setup.ts`. The organization test checks that the newly activated employee gets saved staff details from the self-profile service. No My Account production code changed.
- Earlier in the released range: `90e7c68` stops Pending Approvals from stretching with Recent Activities; `6cb73ad` draws a clean tick for the selected PDF card tier. Relevant files: `src/shared/components/dashboard/pending-actions.tsx` and `src/panels/admin/documents/print-pdf.ts`.
- Staged and committed five files on `orlando/develop` (`6cb73ad` to `5de96f9`), pushed the working branch, and pushed `release/v1.0` from `d8b0cff` to `5de96f9`. The release push triggered App Hosting. This `/save` used Git read-only checks only.

## 5. Git Working Tree
- Staged: none. Unstaged: none before `/save`; only `workflow/save-session.md` is expected to be modified by `/save` (this session).
- Untracked, deleted, or renamed: none before `/save`. No known unfinished implementation changes.

## 6. Pending Tasks
- Independently smoke-check `https://platform.afhomes.com.ph` and confirm the public and protected routes behave as expected. The rollout check succeeded, but DNS failed in the first smoke attempt.
- My Account missing-details report was not reproduced by the disposable emulator test. If it recurs, check the affected employee's own sign-in and compare the linked Staff profile, self-profile response, and UI.
- Carried forward, not rechecked: production Testing mode before real users, optional permanent-delete test (separate approval required), and external Legal/DPO review of audit-delete wording.

## 7. Verification State
- Passed: full Vitest run (1,558 passed, 186 skipped with disposable emulators off); fresh seller-dialog run before commit (11 passed); earlier disposable organization suite (11 passed). Lint, naming, architecture, TypeScript and diff whitespace checks passed. Earlier PDF check: all three levels rendered and 16 tests passed.
- Local browser QA verified Add IST prefill, the employee photo preview, complete-ID/Facebook/TIN locks, and clearing/unlocking when switching to an employee without details or New Individual. No browser record was saved. End-to-end persistence of the copied seller photo was not performed; the component test checked fetching and preparing the file.
- App Hosting check: `completed/success`. Independent smoke check did not run past the first request: `curl: (6) Could not resolve host: platform.afhomes.com.ph`. Production sign-in and local production build were not performed for this change.
- Known local noise: Windows emulator export may print a libuv assertion after a successful export.

## 8. Next Session Instructions
- Read `AGENTS.md` and this snapshot first. If asked to verify production, start with the App Hosting rollout and signed-out HTTP checks; do not create a live test record without direct approval.
- For seller behavior, inspect `src/panels/admin/pages/seller-dialog.tsx` and its test. For My Account, trace `/api/v1/staff/self` and `src/server/services/organization.ts`.
- For local testing, verify running processes first. Use `npm run emulators` and `npm run dev` when needed; stop ordinary emulators with one `Ctrl+C` and let the export finish. Use separate test emulators for automated server checks. Git operations and deployments need separate direct owner commands.

## 9. Execution Recommendation
- Phase: post-release verification.
- Recommended next mode: read-only verification unless the owner requests implementation.
- Recommended model: current model is adequate.
- Effort: low for HTTP smoke checks.
- Ultracode: not needed for these checks.
- Token optimization: use the paths in section 8 and check only the release and affected routes first.
- Reason: App Hosting reports success; the remaining immediate check is independent verification of the live site.

<!-- SESSION_SNAPSHOT_END -->
