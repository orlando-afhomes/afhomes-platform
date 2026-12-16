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
- Saved 2026-12-16 at 17:55 Asia/Manila. Repository `afhomes-platform`, branch `orlando/develop`, local HEAD `2f1d9ec`. Tool: OpenCode, Team Implementation. Objective: finish role-access hardening and local regressions, integrate the code, and identify release blockers. This handoff reflects visible conversation and tool results; earlier work is summarized, not reconstructed.

## 2. Current Project State
- Integration code is committed and pushed at `c3b13d0`. System and Custom roles govern access; departments only organize staff. App and production role schema source files include assignment versions; no production migration has applied them in this session.
- Local verification is not complete: the full disposable emulator suite had one timeout. The previously failing Customers, Summary API, and Views API suites all passed on that run.

## 3. Important Decisions
- Direct Sales Network assignment changes and role approvals use the same transaction lock. Pending requests record assignment versions, so remove/reassign does not make an old request valid again. Older unversioned requests must be rejected and resubmitted, not approved. Authorization and originating accreditation checks are enforced on approval.
- Ordinary Edit does not authorize account activation; HR approval is limited to office staff. New seller-only logins stay pending until accreditation approval. Contract print buttons follow `vip-documents.print`; Finance summary retains its separate guard.
- Owner selected two proposals for new VIP Grants only: validity from Membership Activation Date (Card Claim Date still anchors Stay Points) and restore “SELLS, CEDES and CONVEYS” without treating printing as payment acknowledgment or early access to benefits. Exact wording needs Legal or Document Control sign-off. Request drafted in chat, not sent; no legal wording or signed documents changed.

## 4. Completed Work
- `c3b13d0` (`Harden role approvals and align VIP print access`) includes System/Custom roles, delegated approvals, record-scope corrections, account activation safeguards, print eligibility and controls, and assignment locking/versioning. Key paths: `src/server/services/role-approval.ts`, `role-access.ts`, `custom-roles.ts`, `organization.ts`, `sales-network.ts`, `accreditation.ts`, `scripts/sales-backfill.ts`, both schema sources, and `src/panels/admin/pages/contract-detail.tsx`.
- `src/server/services/views.ts` handles stored contracts without schedules for read views. `src/server/services/customers.ts` uses the same Manila date and status ranking as SQL; tests no longer assume the fixtures are the only rows. All 31 focused Customers/Summary/Views tests passed, and those suites passed in the full emulator run.
- Owner explicitly authorized commit, push and no-PR integration. Verified remote `orlando/develop`, `develop`, and `claud/develop` all at `c3b13d0` after an atomic non-force push; targets fast-forwarded. Local `2f1d9ec` (`Record deployment evidence and session notes`) includes only the two prior notes files and was explicitly left unpushed. Remote release remained `c2d8ba6`; no production migration or deployment in this work.

## 5. Git Working Tree
- Before this save: clean, nothing staged, unstaged, or untracked. Local `orlando/develop` was one commit ahead of its remote. During this save only `workflow/save-session.md` will be modified (this-session, unstaged); no deletions or renames in the working tree and no Git writes for saving.

## 6. Pending Tasks
- Rerun the 50-record cap case in `src/server/services/data-cleanup.test.ts` by itself against disposable emulators, investigate if it still times out, then confirm the full emulator suite. Do not automatically increase the timeout or reset ordinary emulator data.
- Obtain exact VIP Grant wording sign-off before template or release work. Separately reconcile `docs/review/implementation-review.md`: the visible report marks seven findings resolved but embedded history marks them open; the report writer refuses to write. Preserve existing evidence and do not bypass the writer.
- Review production schema diff and obtain separate owner instructions for migration, deployment, and any restricted hosted verification. Shared schema table definitions matched by source comparison; older History/import table differences remain and must be reviewed separately. Do not push the local notes commit without explicit instruction.

## 7. Verification State
- Latest full `npm run test:emulators`: 432 passed, 1 failed, 0 skipped (69 files; 68 passed). Only failure: “bulk deletes exactly the previewed records at the 50-record cap” timed out at 120000 ms. This is not a green full run; a focused rerun of the timeout was not performed.
- Earlier verification: 1,881 non-emulator tests passed; local Webpack build and TypeScript passed for the role/printing changes, with focused role and activation tests passing. Later Customers/Summary/Views changes passed 31 focused tests; no new full build was performed after those final fixes. Staged whitespace checks passed for both commits. No hosted or browser verification of these latest integration changes was performed.

## 8. Next Session Instructions
- Run `/load` and recheck actual branch/HEAD and working tree. If authorized to verify, run only the bulk-cap test first with the disposable test-emulator environment, then the full suite once the outcome is understood.
- Keep the integration commit, unsent Legal proposal, unpushed notes commit, and blocked review report distinct. No release, migration, or Git writes without the corresponding explicit owner instruction.

## 9. Execution Recommendation
- Phase: local regression verification and release handoff.
- Recommended next mode: focused implementation/verification after owner authorization; Team Implementation, medium effort. Ultracode not needed. Read only the bulk-cleanup path and related tests first, then rerun the full suite once warranted.

<!-- SESSION_SNAPSHOT_END -->
