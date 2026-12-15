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
- Saved 2026-12-15 10:09 Asia/Manila (`02:09 UTC`); repository `afhomes-platform`; branch `orlando/develop`; HEAD `fba56a37624a01ced66df06acf431ca47209bcad`.
- Claude Code. Objective: configure the production custom domain, update and release the runbook, and investigate App Hosting errors. Phase: domain cutover pending; incident follow-up is read-only.

## 2. Current Project State
- Firebase App Hosting in Singapore (`asia-southeast1`) showed `fba56a3` as live. Read-only GitHub checks confirmed `orlando/develop`, `develop`, `claud/develop`, and `release/v1.0` all point to that commit.
- `b35d1a7` remains in the release: Activity pagination, the server-enforced default-off Permanent Delete switch, and Terms Change card updates. The current session changed documentation only in Git.
- `portal.afhomes.com.ph` is registered in App Hosting, last seen as **Needs setup**. Firebase-provided DNS values are in `docs/deployment/deployment-record.md` under Remaining deployment tasks. No Hostinger, Firebase Authentication, or Cloudflare changes were performed.

## 3. Important Decisions
- Owner chose `portal.afhomes.com.ph` instead of `platform.afhomes.com.ph`. Replacing the existing `portal` A record switches traffic away from the old server; use Firebase's **Migrate domain** flow if the old portal must stay available until cutover.
- Keep approval rules and the Permanent Delete gate intact. Do not change valid authorization failures to make the dashboard count go down. Historical counts age out of the selected date range.
- Owner commands authorized specific domain and Git changes already completed. Do not treat previous approval as authorization for new Git writes, production data changes, permissions, or deployment.

## 4. Completed Work
- Added the custom domain, copied the exact A/TXT/CNAME values from Firebase into the Hostinger table, and verified the runbook diff. Commits: `44a573a` (runbook) and `fba56a3` (prior session snapshot). Branch updates were direct, with no PR or force-push. The direct release push rolled out automatically after an earlier permission block.
- App Hosting seven-day report: 192 errors = 190 edge 4xx (`401`: 90; `403`: 47; `404`: 25; `409`: 16; `422`: 8; `413`: 2; `400`: 1; `405`: 1) and two 500s. Do not double-count Cloud Run origin copies of edge requests.
- Both 500s were Dec 9. Purge: Cloud SQL logged `permission denied for table audit_event`; five later purges returned 200, with no later purge 500 in the checked logs. Sign-in: app log captured only `Error`; root cause unknown; all 14 later sign-in POSTs checked returned 200.
- Dec 14: one customer approval 422 at 12:16 p.m. and three Approve Deal 409s on one contract at 12:18–12:25 p.m. Manila. Logs did not capture response messages. The signed-in browser showed **Customer Not Found** and **Contract Not Found**, which can mean deleted or outside the account's access. Completion remains unconfirmed. No production approval was retried.

## 5. Git Working Tree
- Before this save: clean; no staged, unstaged, untracked, deleted, or renamed files. This save changes only `workflow/save-session.md` (this-session, unstaged). No Git writes during `/save`.

## 6. Pending Tasks
- Domain: confirm cutover timing before applying Hostinger records; verify DNS and Firebase **Connected**, then check HTTPS, authorized sign-in domains, Turnstile, and signed-in smoke checks. Record only verified outcomes.
- Authorized approver: inspect the two Dec 14 records and audit history, or recover the original UI messages. The customer 422 is an approval validation rejection; the deal 409 is a conflict with several possible causes. Do not guess or loosen rules. Start at `src/server/services/{customers,deal-approval}.ts` if a confirmed issue needs tracing.
- No confirmed current app bug and no ongoing monitoring configured. If 5xx returns, check App Hosting/Cloud Logging. The runbook has the read-only audit privilege check. The earlier `b35d1a7` evidence entry and final Finance info-icon browser check remain open from the prior snapshot.

## 7. Verification State
- Cloud Logging returned zero Cloud Run 5xx for Dec 15, 9:22–9:43 a.m. Manila. This was a one-time check, not an alert or a guarantee of no later errors. The 4xx counts were verified by paging through Firebase logs.
- Domain HTTPS and login checks not performed. No database migration, connector deploy, Storage rule change, or production test write took place. No app tests, lint, typecheck, or build were rerun for the documentation edits; `git diff --check` passed. Prior snapshot records passing lint, typecheck, build, 1,642 frontend/module tests and 57 targeted emulator tests for `b35d1a7`; full emulator suite was not run for that release.

## 8. Next Session Instructions
- Run `/load`, verify Git, and wait for the owner's next instruction. Use `docs/deployment/deployment-record.md` for domain setup and the purge privilege check. Use read-only logs or authorized audit views first; do not retry approvals or permanent deletes just to reproduce errors. Check emulator targets before tests; never seed or clear non-local data.

## 9. Execution Recommendation
- Read-only follow-up first. For a focused evidence check, Sonnet 5.5 at medium effort is the project recommendation; no setting change. Ultracode off by default. Use narrow log filters and targeted verification.
<!-- SESSION_SNAPSHOT_END -->
