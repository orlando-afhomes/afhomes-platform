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

- Saved 2026-12-03, Asia/Singapore. Repository: C:/Users/SSD-ORLANDO/Documents/Project/afhomes-platform. Branch: full-stack. HEAD: 247d2d7.
- Tool: Codex, GPT-6.2 Sol. Objective: review repository cleanup candidates, remove finished implementation plans while keeping future work, then organize docs and shorten Markdown filenames.
- Phase: documentation cleanup complete. Staging QA is the next pending project phase. Earlier staging details below come from the previous snapshot and committed QA records.

## 2. Current Project State

- HEAD 247d2d7, “docs: restructure documentation into short-named files,” contains the documentation reorganization. HEAD c33749e remains the preceding application-fix commit.
- Start at docs/README.md. The numbered business rules, technical guides, implementation plans, test evidence, decision register, Help Center runbook, and cleanup records remain available.
- The original hosted staging pilot was exercised. QA-001 through QA-016 are marked fixed locally and pending staging retest in docs/testing/errors.md. Current hosted deployment identity and data were not checked in this session.
- Saved staging target: afhomes-platform.vercel.app; Firebase afhomes-staging; SQL Connect service afhomes in asia-east1; Cloud SQL afhomes-staging-instance.

## 3. Important Decisions

- Keep future implementation plans, unresolved decisions, owner rulings, QA evidence, cleanup approvals, and recovery records. Remove only finished plans whose useful checks and evidence remain available.
- The user approved updating filename references in AGENTS.md. This approval was for references only. Business rules and app behavior did not change.
- The prior snapshot records owner authorization for the staging schema push, app deployment, QA retests, and use of the owner's Chrome. It also records a clean owner-committed tree and exact approved revision as rollout gates. Confirm these at execution time.
- No production rollout, billing or secret changes, referral-code backfill, resets, or changes to protected data. Any new QA cleanup requires approval for the exact record and issued-number list. All Git writes belong to the owner.

## 4. Completed Work

- Saved the repository cleanup review in docs/review/implementation-review.md. Candidate source files, root artifacts, and local scratch files were reviewed but not removed.
- Removed 11 finished plans across the two cleanup requests, including the old staging cleanup plan. Preserved 13 staging retest checks in docs/testing/fixes/06-rollout.md and kept docs/implementation/cleanup/04c-result.md, recovery evidence, and future cleanup plans.
- Renamed 70 Markdown files and added three indexes. Grouped Help Center docs at docs/implementation/help-center/. Updated active links and corrected stale staging status summaries.
- Verified 103 Markdown filenames fit the requested two-word limit. Checked 503 local link targets, with none missing, and ran git diff --check. Earlier filenames may appear in historical review entries.

## 5. Git Working Tree

- Before this save: full-stack at 247d2d7, clean working tree. No staged changes, unstaged changes, or untracked files.
- After this save: workflow/save-session.md is the only expected unstaged modification from this /save. Staged, untracked, and new deletions or renames: none.
- The previously reviewed documentation changes are already in HEAD. No Git writes were performed by the agent.

## 6. Pending Tasks

- Staging retests remain pending for QA-001 through QA-016. Confirm the deployable revision and current staging identity before changing schema or deploying. The prior saved referral-code scan returned zero members, zero duplicates, and zero malformed values. It is historical evidence.
- Use synthetic QA1202R2 data for the retest. Priority gaps: QA-002 actual HTTP 404, QA-014 late issuance after crossing 40%, QA-016 sale/account self-approval audit notes, and the full customer ID image retry workflow in docs/testing/fixes/07-storage.md.
- Keep the original QA1202 run and its approved cleanup distinct from the new retest. The previous run's cleanup is recorded in docs/testing/run-log.md. Regular localhost and prototype cleanup remain separate work.

## 7. Verification State

- Documentation checks performed: filename scan, local link target scan, and Git whitespace check. The historical implementation review was excluded from active link checks.
- Earlier local tests, TypeScript, lint, build, and emulator verification are recorded in docs/testing/fixes/implementation-log.md. They were not rerun during the documentation work.
- Browser QA, live schema checks, the staging referral scan, staging deployment, and staging data writes were not performed in this documentation session.

## 8. Next Session Instructions

- Verify branch, HEAD, and working-tree status. The new snapshot edit will make the tree dirty again. Only the owner handles it or authorizes the exact revision used for rollout.
- Read docs/testing/README.md, docs/testing/fixes/06-rollout.md, docs/testing/errors.md, docs/testing/run-log.md, and docs/implementation/02-full-stack/02-staging/README.md. Confirm the staging project, schema, and deployment identity within the recorded authorization before taking action.
- Stop on wrong target, missing access, required owner sign-in or Turnstile, critical defect, or risk to non-QA data. Keep credential output out of logs. Do not run Firebase CLI login-list.
- Use the current paths in docs/README.md. Do not repeat the documentation rename or the earlier QA cleanup.

## 9. Execution Recommendation

- Phase: QA.
- Current mode: not verified. Recommended next mode: Codex Default for the approved staging retest.
- Current and recommended model: GPT-6.2 Sol. Effort: high for the live matrix. Ultracode: OFF.
- Token optimization: reuse the existing rollout checklist and test matrix, and record only fresh evidence.
- Reason: the remaining cases cover role permissions, payment approvals, numbering, reversals, and cleanup boundaries.
<!-- SESSION_SNAPSHOT_END -->
