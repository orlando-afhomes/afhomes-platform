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
- Saved at: 2026-12-28 (Asia/Manila).
- Repository: AFHomes Platform (`C:/Users/SSD-ORLANDO/Documents/Project/afhomes-platform`).
- Branch: `orlando/develop`. HEAD: `72e39a2`.
- Tool and model: Claude Code desktop, Sonnet 5.6 (earlier turns also used Opus 5.6).
- Session objective: build the VIP Card / Stay Points plan phase by phase, then test and demo it.
- Development phase: VIP plan Phases 1-13 built and uncommitted; Phase 14 (full test, training, go-live) open.
- Note: context was compacted more than once; earlier details come from the compaction summary.

## 2. Current Project State
- Plan: `docs/tasks/vip-plan.md`. Staff guide: `docs/tasks/vip-guide.md`. Papers to ask the company: `docs/tasks/company-requests.md`.
- VIP features work on localhost only. Nothing committed, released or migrated for this work.
- New data: additive table `VipRecord` in `dataconnect/schema/schema.gql`; services `src/server/services/vip-work/`; UI `src/panels/admin/components/vip-work.tsx`.
- Current focus: a live walkthrough for the owner in Google Chrome, one feature per "next". Features 1-3 of 8 shown (card validity; late payment hold and date fix; lost card, card QR, POS list). Next is 4: extra years, points correction, contact change, upgrade hold. Then 5 POS upload and hotel booking, 6 Entrance and Counter, 7 Card Misuse and Messages, 8 Reports, Settings and VIP Requests.

## 3. Important Decisions
- Git writes and deployments need a direct owner command.
- Company rulebook and signed agreements are the primary business sources. VIP decisions of 2026-12-27 are in the dated amendments and `docs/implementation/decision-register.md`.
- Features waiting for company papers stay off on the live site (`AFHOMES_*_LIVE` switches; see `docs/deployment/deployment-record.md`).
- The API calls the Counter area `outlet` (`vipAreaPath` in `src/data/contracts/vip-work.ts`) because a Chrome ad blocker drops addresses containing "counter".
- Address the owner as "Dos"; plain English or Taglish.
- A session `/goal` ("finish all the remaining tasks/phases") keeps firing a stop hook; Phase 14 needs outside inputs. `/goal clear` stops it.

## 4. Completed Work
- Phases 1-13 (rules, validity, late hold and date fix, approvals, lost card, card QR, POS list, upgrade hold, extra years, corrections, POS upload, points QR and email queue, hotel stay, entrance, card misuse, counter slips, reports, upgrade credit).
- This session: Counter address fix, plus a test in `src/modules/vip-work/rules.test.ts`.
- Browser test on localhost saved sample records: VIP Settings (room "Sample Room A", entrance fees 200/300, counter "Sample Restaurant", officer), one entrance visit, one misuse case, one complaint, 17 queued statements (email off), one hotel booking, 3 extra-year requests still waiting for approval, one counter slip, paper pad SAMPLE-PAD-1, paper slip PAPER-5.

## 5. Git Working Tree
- Staged: none. Deleted or renamed: none.
- Unstaged (this session): 63 files (`git diff --stat`: 2995 insertions, 229 deletions), in `dataconnect/`, `docs/`, `scripts/db-seed.ts` and `src/`, plus this snapshot file.
- Untracked (this session): `docs/tasks/{company-requests,vip-guide,vip-plan}.md`; new routes under `src/app/api/v1/{memberships,scheduled,stay-points,vip}`; new contracts, modules, components and services for the VIP work.
- Unfinished: none mid-edit.

## 6. Pending Tasks
- Finish the walkthrough (features 4-8), only when the owner says next.
- Untested in the browser: counter Collect Payment, Daily Check, Void Slip, Check POS Lines, POS bill upload, POS list and report downloads, approving requests, phone size.
- Owner: try a real printer and card scanner.
- From the company: Terms of Use v4, Upgrade Agreement and Annex A, fees, room prices, holiday list, counters and officers, real POS export and card list format. Also EmailJS account and keys, and approval of the Privacy Policy wording.
- Phase 14: compare company test cards, training, parallel Excel run, release and database change, Google schedule, live sample refresh - each on the owner's command.
- Carried over from the 2026-12-27 snapshot, not re-checked: the failed `release/v1.0` build fix for the live ID scan, `portal.afhomes.com.ph` DNS, removal of live sample data before January 2027 closing or payroll, open questions to the President.

## 7. Verification State
- After the Counter fix: 6 related tests, `npx tsc --noEmit` and eslint on the changed files pass. Full build not rerun after the fix.
- Before the fix: `npm run build` pass; lint of `src` and `scripts` and architecture check pass.
- Emulator suite: 796 passed, 16 failed (older failures in commissions-f6, igp, rate-issuance, rate-recheck); `accreditation-status.test.ts` errored at suite level once and passed alone 15/15.
- Unit and screen suite: 2069 passed, 8 failed (payment-schemes and role-dialogs passed rerun alone; data-cleanup and print-link older; 4 organization-actions also fail on a clean HEAD copy under load).
- Not performed: live email sending, printer, scanner, phone size.

## 8. Next Session Instructions
- First action: ask whether to continue the walkthrough at feature 4, or commit the work (it exists only in the working tree).
- The dev app (port 3000) and local emulators are the owner's: do not stop them. Never `db:seed` the local emulator.
- The login has a robot check: the owner signs in; never complete it.
- Clicking Print opens a blocking browser dialog; POS list and report buttons download files and need permission.

## 9. Execution Recommendation
- Phase: VIP Phase 14.
- Recommended next mode: normal.
- Recommended model: Sonnet for walkthrough and testing; Opus for money or points rule changes.
- Effort: medium.
- Ultracode: off.
- Token optimization: start a new session; read only the files the task touches.
- Reason: the remaining work is checking and waiting for inputs.

<!-- SESSION_SNAPSHOT_END -->
