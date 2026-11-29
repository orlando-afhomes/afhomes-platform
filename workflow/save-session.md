# Save Session — Instructions and Latest Snapshot

Authoritative workflow for `/save`. Part A is permanent. A `/save` run replaces only the text between the two snapshot markers in Part B. Never edit Part A, the markers, or anything outside them.

## Part A — Permanent instructions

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

## Part B — Latest Session Snapshot

<!-- SESSION_SNAPSHOT_START -->
# Latest Session Snapshot

## 1. Session Metadata
- Saved at: 2026-11-29 09:42 +08:00 (Asia/Manila).
- Repository: afhomes-platform (`C:\Users\SSD-ORLANDO\Documents\Project\afhomes-platform`).
- Branch: `full-stack` (verified).
- HEAD: `d821855` (`d821855453db880d11b182f125c3aec1b6dbd93a`, "feat: retire prototype screens as stubs and add sales-network roles", 2026-11-28 19:48:34 +08:00).
- Tool and model: OpenCode; harness reports DeepSeek V4.1 Flash (`opencode-go/deepseek-v4.1-flash`) — not independently verified. Permission mode not verified.
- Context note: no compaction in this session; all context is from work performed in this run. Nothing fabricated.
- Session objective: review and clean the documentation, fix the review findings, and remove confirmed unused code.
- Development phase: full-stack local build, post-F9. `d821855` is the last commit; the current docs/code cleanup is uncommitted.

## 2. Current Project State
- The local full-stack build at `d821855` is the baseline: Next.js App Router, `/api/v1`, server services, Firebase Auth/Data Connect/Storage emulators, HTTP repositories and seed scripts.
- Documentation now describes the local full-stack runtime; the 2026-11-26 Redemption retirement is recorded across the active docs; branch, Zod, permission and architecture statements were corrected.
- Code cleanup removed 9 confirmed unused files and the unused `NEXT_PUBLIC_DATA_MODE` setting. `src/modules/finance/application/reconcile-contract.ts` was restored because `full-stack-phase-plan.md` and `delivery-plan.md` still reference it as the porting source.
- The 7 retired-module stubs (customer portal, Redemption/Promo/GSD/member-QR components) remain intentionally.
- Review report: 18 findings, all resolved, 0 open. Latest run `48cc93c6`.

## 3. Important Decisions
- Docs were fixed in place; no Markdown files were moved or renamed.
- `AGENTS.md` and `CLAUDE.md` were updated with explicit owner approval; the Git policy is unchanged.
- Business rules 01/09/10/11/12/14 received status-only retirement notes; no business rules changed.
- Code cleanup was limited to the audit candidates. 9 files were deleted; `reconcile-contract.ts` was retained/restored because active planning docs reference it; the 7 retired stubs stay.
- No source behavior changed by the cleanup; the only code change is deletion of unused files plus the restored reference file (content-identical to HEAD).
- Live Redemption and Services remain disabled. No Git writes were performed.

## 4. Completed Work
- `/load` restored the prior snapshot; the tree was clean at `d821855`.
- Docs review found 5 issues; docs cleanup updated 30 documents (entry docs, AGENTS/CLAUDE, development guides, business-rule status notes, implementation records) and resolved them (`1c1790d5`).
- Follow-up review found 3 residual issues (`a64abadf`); verification confirmed them (`7fd18c3d`); all 3 were fixed (`README.md` seed/test split, frontend permission caveat, architecture status lines) and resolved (`917585bc`); final docs review passed (`3946ea4e`).
- Code cleanup removed 9 files: `public-content-repository.ts`, `experiences/rules.ts`, `customer-import-how-it-works.tsx`, `customer-import-tabs.tsx`, `igp-history-import.tsx`, `linked-business-records.tsx`, `sales-network-row-actions.tsx`, `field.tsx`, `tooltip.tsx`; removed `NEXT_PUBLIC_DATA_MODE` from `scripts/api-local.env`; restored `reconcile-contract.ts`.
- Code-cleanup review `48cc93c6`: no new findings.
- Verification: typecheck passed; lint passed 846 files; full non-emulator suite 144 files / 1,149 tests passed; `git diff --check` exit 0; Markdown link audit 245/0.
- Build not run. Emulator suites not rerun. Browser QA not run.

## 5. Git Working Tree
- Staged: none (`git diff --cached --stat` empty).
- Unstaged: 31 modified documentation files (27 under `docs/` plus `AGENTS.md`, `CLAUDE.md`, `PRODUCT.md` and `README.md`), `scripts/api-local.env`, 9 deleted source files, and `workflow/save-session.md` (this snapshot).
- Untracked: none.
- Deleted: the 9 files listed in section 4.
- Restored: `src/modules/finance/application/reconcile-contract.ts` — content-identical to HEAD (`git diff` empty); `git status` shows a stat-only `M` because the file was recreated.
- Pre-existing: `workflow/save-session.md` was already modified by the prior `/save`; this run replaces its snapshot.
- Unfinished: owner review and commit. No agent Git writes.

## 6. Pending Tasks
- Owner: run `npm run build`, review the diff, and commit. No agent commit.
- After the commit, run `/save` again so the snapshot matches the new HEAD; this snapshot is pre-commit.
- Optional: decide whether to remove the 7 retired-module stubs; they are retained by the F9 decision and need owner approval.
- Optional: clean the remaining stale `src/data/mock/` references in `scripts/check-architecture.mjs`, `scripts/check-architecture.test.mjs` and the `seed-local-db.ts` comment. Not removed.
- No open review findings.

## 7. Verification State
- Tests: full non-emulator suite 144 files / 1,149 tests passed (implementation run, before the unreferenced reference file was restored). Emulator suites: not rerun.
- Lint: `npm run lint` passed, architecture check 846 files.
- Typecheck: `node node_modules/typescript/bin/tsc --noEmit --incremental false` passed.
- Build: not performed.
- Browser QA: not performed.
- Link audit: 245 relative links, 0 broken (docs pass).
- Known failures: none open. The restored file is unreferenced; typecheck/lint passed with it restored.
- Checks not performed: production build, emulator suites, browser walkthroughs, full server suite.

## 8. Next Session Instructions
- First action: run `/load`; confirm branch `full-stack`, HEAD, and the working tree. If the owner committed, expect a new HEAD and a clean tree.
- Owner action before commit: run `npm run build`; then review and commit. Do not let an agent stage or commit.
- If the owner commits, run `/save` again to replace this pre-commit snapshot.
- Files to inspect on next need: `README.md`, `AGENTS.md`, `CLAUDE.md`, `docs/development/frontend.md`, `docs/development/architecture.md`, `docs/review/implementation-review.md`, `scripts/api-local.env`, `src/modules/finance/application/reconcile-contract.ts`.
- Required approvals: owner commit; any build/deploy beyond local; live Redemption/Services; deleting the 7 stubs.
- Warnings: no agent Git writes; 9 files are intentionally deleted; `reconcile-contract.ts` must stay for the documented future port; every seed variant clears local tables.

## 9. Execution Recommendation
- Phase: cleanup complete; owner review/commit.
- Current mode: Build (harness; permission mode not verified).
- Recommended next mode: Build for the build check; Plan for the next feature or staging.
- Current model: harness reports DeepSeek V4.1 Flash — not independently verified.
- Recommended model: Sonnet 5.5, medium.
- Effort: medium.
- Ultracode: OFF.
- Token optimization: targeted reads; run the build once; no full-repo scans; no emulator reseed.
- Reason: docs and code cleanup are green with 0 open findings; the remaining risk is the build/commit and the first hosted environment, not local code.
<!-- SESSION_SNAPSHOT_END -->
