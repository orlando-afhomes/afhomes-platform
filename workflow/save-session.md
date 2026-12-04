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

- Saved at: 2026-12-04 19:35 (Asia/Manila).
- Repository: `C:/Users/SSD-ORLANDO/Documents/Project/afhomes-platform`.
- Branch: `full-stack`. HEAD: `1bf9d13` (`feat: redesign customer overview, page 2 print names and check marks`). Pushed to `origin/full-stack`.
- Tool and model: Claude Code desktop (model changed during the session; Sonnet 5.5 at save time).
- Session objective: fix the extra-cardholder ID upload error, fix the Application Form print layout, fix the manual Customer ID field, redesign the customer Overview tab, then commit, push and deploy to staging on the owner's explicit instruction.
- Development phase: Vercel staging pilot. All work below is live on staging; owner visual checks are still open.
- Context note: the conversation was compacted once; the earlier part (public-site fixes, wizard fixes, PDF banner removal) comes from the earlier summary and Git history, not re-verified here.

## 2. Current Project State

- Staging alias `https://afhomes-platform.vercel.app` serves the build of commit `1bf9d13` (deploy log shows READY and aliased; HTTP 200 checked). Project: `orlando-solutions/afhomes-platform`.
- Customer ID images: the primary holder's image is stored under `profile.identityFile`, the extra cardholder's under `profile.supplementaryIdentityFile`. The client uploads each through `POST /api/v1/customers/{id}/id-image` with a `holder` field; downloads use `?holder=supplementary` for the extra holder (`src/server/storage.ts`, `src/server/services/customers.ts`, `src/data/http/repositories.ts`, the two id-image route files).
- Application Form print (`src/panels/admin/documents/vip-print-pdf.ts`): printed names sit on the signature lines (page 1 baseline 745, page 2 baseline 586); the typed "x" marks are replaced by a drawn thick check (`writer.check`).
- Manual Customer ID input is capped at 9 characters (`YYYY-NNNN`) in `customer-form-sections.tsx`.
- Customer Overview tab: Customer Information is full width in Contact, Identity and Sales groups; Linked Records, Customer Progress and Recent Activity form the bottom row (`customer-detail-panels.tsx`, `.css`, `customer-detail-page.tsx`).

## 3. Important Decisions

- Owner instructed commit, push and staging deploy twice this session; commits `67d272f` and `1bf9d13` were made under that permission. Any later Git or deploy action needs a fresh explicit instruction (`AGENTS.md`).
- Owner approved deleting the stray Vercel project named "deploy" (created by mistaken deploys); it was deleted. The real project `afhomes-platform` was not affected.
- Reading taken for "stretch" on the customer page: Customer Information spans full width and the progress and activity panels move to the bottom. The owner has not confirmed this reading.
- Page 2 name and check mark positions come from the owner's screenshots, not from a rendered PDF.

## 4. Completed Work

- Fixed the "Submit failed ... extra cardholder's ID image is not connected" toast with full backend and client support, plus a storage test (`src/server/storage.test.ts`).
- Fixed print names on pages 1 and 2, replaced "x" with thick drawn checks, removed the sample banner from the seven print templates.
- Capped the manual Customer ID length; removed one unused import in `customer-form-sections.tsx`.
- Redesigned the customer Overview tab.
- Commits: `67d272f` (ID upload, print names, Customer ID length) and `1bf9d13` (Overview redesign, page 2 names, check marks). Both pushed.
- Staging deploys from clean `git archive` copies in the session scratchpad (`deploy4`, `deploy5`); both aliased to the staging URL.

## 5. Git Working Tree

- Staged changes: none.
- Unstaged tracked changes: `workflow/save-session.md` (this snapshot, this session). `src/panels/admin/pages/verify-limit-panel.tsx` (3-line change, not made by this session; owner or another session, unknown).
- Untracked files: `src/panels/admin/verify-limit-panel.test.tsx` (not made by this session; unknown), `docs/testing/` (7 QA record files, pre-existing), `outputs/afhomes-qa-checklist.html` (pre-existing). Preserve all of them.
- Deleted or renamed files: none.

## 6. Pending Tasks

- Owner visual checks on staging: print Application Form pages 1 and 2 (name placement, check marks); the redesigned Overview tab; Customer ID field length; a Gold application with a second holder and an ID image for each (no "Submit failed" toast).
- Confirm the reading of "stretch" for the Overview layout, or adjust.
- Decide the status of `verify-limit-panel.tsx` and its new test (not part of this session's commits).
- Earlier QA1204E2E items remain as recorded in `docs/testing/`: Turnstile blocker for role sign-ins and findings QA1204-001, -002, -003.

## 7. Verification State

- Typecheck (`npx tsc --noEmit`): passed after each change set.
- Lint: passed on the changed files at each commit.
- Tests: `vip-print-pdf.test.ts` 15 passed; `customer-number.test.ts` 19 passed; customer detail panel and admin page tests 22 passed; storage test passed. Full suite and emulator integration tests: not performed.
- Build: Vercel production build succeeded for both deploys. A local `npm run build` was not run.
- Browser QA: not performed by this session. The print PDF and the Overview layout were not viewed after the last changes; no PDF renderer was available here.
- Known failures: none from this session's checks.

## 8. Next Session Instructions

- Start with `git status --short`, `git branch --show-current` and `git rev-parse --short HEAD`.
- Ask the owner for the result of the visual checks listed in section 6 before further layout changes.
- Relevant files: `src/panels/admin/documents/vip-print-pdf.ts`, `src/panels/admin/components/customer-detail-panels.tsx`, `src/panels/admin/pages/customer-detail-page.tsx`.
- Deploy method that worked: `git archive HEAD` into a scratchpad folder, copy `.vercel/project.json` for project `afhomes-platform`, run `vercel deploy --prod --yes` there. Do not deploy from a folder without `package.json` or without that link.
- Do not commit, push or deploy without an explicit owner instruction.

## 9. Execution Recommendation

- Phase: Vercel staging pilot, owner visual review.
- Recommended next mode: wait for the owner's review results.
- Recommended model: Sonnet 5.5.
- Effort: medium for layout and print tweaks.
- Ultracode: off.
- Token optimization: read only the files named in section 8; no repo-wide scans.
- Reason: the remaining work is small layout and print adjustments that depend on the owner's visual feedback.
<!-- SESSION_SNAPSHOT_END -->
