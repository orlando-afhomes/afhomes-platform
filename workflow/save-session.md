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
- Saved at: 2026-12-07 (Asia/Singapore).
- Repository: `C:/Users/SSD-ORLANDO/Documents/Project/afhomes-platform`.
- Branch and HEAD: `develop` at `63b0ca4` (`perf: slim members list, edit form loads the full record, PERF fixtures script`), verified locally.
- Session objective: restore context, decide the Firebase launch topology, align project rules and implementation guides, and plan the first release task. Tool: Codex desktop. The exact model per turn was not recorded.
- Phase: release planning. The local full-stack build is complete per the roadmap. Local verification of the launch candidate and Firebase production work are pending.

## 2. Current Project State
- Verified in the Firebase Console earlier in this session: `afhomes-platform` showed Blaze, and `afhomes-staging` was listed separately. Production resources, access grants, exact cloud settings, costs, and readiness were not checked or changed.
- The app is one Next.js codebase with Firebase Auth, SQL Connect/PostgreSQL, and private file handling. The manifest specifies Next.js 16.4.5 and Node.js 24. No App Hosting YAML was found in the tracked workspace search. Qualify the exact build under restricted access before launch, with Cloud Run as the approved fallback if App Hosting fails qualification.
- The Vercel and private Supabase Storage pilot is historical release evidence and is pending approved retirement. The live pilot was not rechecked. Do not treat earlier deployed revisions, QA notes, or the previous snapshot as verification of the current HEAD.
- No code implementation or production setup was started in this session.

## 3. Important Decisions
- `develop` is the active branch for code and docs. Dos said the old `full-stack` branch was deleted. The working branch was verified, but remote branch deletion was not verified.
- Final rollout: routine staging and release tests use isolated localhost Firebase Auth, SQL Connect and Storage emulators. Use one production app deployment and one production database in `afhomes-platform`, with private Firebase Storage. The earlier plan for two hosted database servers and two deployments is superseded. Temporary isolated hosted testing requires separate approval if a specific release risk cannot be tested safely locally.
- Keep production restricted until sign-off, including on the host's default URL. Use approved real sources for imports and no production test records, accounts, or files without explicit approval and verified cleanup. Never automatically import legacy Supabase data.
- Dos permits opening Firebase Console in their Chrome session. A specific command is required for any Firebase change, schema migration, provisioning, billing change, or deployment. Commit authorizes the necessary staging for the named scope. Push and deploy require separate direct commands, which may be named together. Automatic production rollouts stay off. Follow `AGENTS.md` and browser safeguards.
- No business behavior changed. Preserve the prior allowance decision: see business rules 08 section 15.3 and the decision register for the contract-start split and no-date behavior.

## 4. Completed Work
- Updated `AGENTS.md` and `CLAUDE.md` to identify `develop` and record Git, deploy, and Chrome authority.
- Aligned `docs/project.md`, the affected guides in `docs/development/`, and the phase-by-phase guides under `docs/implementation/02-full-stack/`. Added the pilot retirement checklist in `03-production/06-operations.md`. Marked the old hosted staging procedures historical or superseded.
- Read-only repository checks and documentation review completed. The latest documentation pass checked 175 relative Markdown links (excluding QA records) and passed `git diff --check`, with line-ending warnings in the performance plan and measurement guide. No Git writes or cloud changes.

## 5. Git Working Tree
- Staged changes: none. Untracked files: none. Deleted or renamed files: none.
- Unstaged: 38 Markdown files from this conversation: `AGENTS.md`, `CLAUDE.md`, `docs/project.md`, and the affected development and full-stack guides. Use `git diff --name-status` for the exact list.
- `workflow/save-session.md` was already modified before the save and is updated by this command. Its permanent instructions and marker lines are preserved.
- The sales-network performance work visible as uncommitted at the initial load is now represented in later commits through `63b0ca4`. This session performed no commit or push. Remote/deployment parity was not verified.

## 6. Pending Tasks
1. Identify the release candidate on `develop` and, after the owner commands the task, run the local rehearsal against isolated emulators. Check sign-in, role and record scope, private files, receipts, commissions, reports, denied actions, duplicate requests, and failure recovery. Rehearse schema changes and the approved import workflow. Record pass/fail and cloud-only gaps.
2. After separate approvals, verify company ownership, domain, region, capacity and cost, and backups. Review the production schema diff and confirm the exact project, instance, database, service and location before migration. Configure Auth, runtime/migration access, and the private bucket. Deploy the tested revision manually under restricted access. Verify host, sign-in, SQL Connect, and allowed and denied file reads.
3. Reconcile any approved real imports and open access only on a direct command. Once launch passes, inventory Vercel and pilot Supabase dependencies, verify any files approved for retention, and retire the old services only when separately directed.
- Carry forward as unverified: historical browser gaps around Allowance Review, PDFs, dashboards and logout; Spot Cash Grant templates; QA/run-log and review-report follow-ups; and open security/performance items. Recheck the current records before treating any of them as open or closed. Do not enter real contract start dates into the pilot by default.

## 7. Verification State
- Local test suite, emulator tests, typecheck, lint, and production build for `63b0ca4`: not performed in this session. Historical test runs do not establish release readiness.
- Browser: read-only Firebase Console inspection verified Blaze earlier in this session. Application browser QA, hosted smoke checks, schema validation, private Storage checks, production import, and recovery drill: not performed.
- Known limits: no release candidate sign-off, no current production readiness evidence. The last document review found only the line-ending warnings described above.

## 8. Next Session Instructions
- Run `/load`, then confirm the release scope and start Phase 1 only after authorization. Preserve local documentation edits and distinguish them from the release commit.
- Start with `docs/implementation/02-full-stack/README.md`, `02-staging/05-rehearsal.md` and `03-production/README.md` within that directory. Use `docs/development/testing.md` for isolated emulator setup, and `AGENTS.md` for authorization.
- Keep any live credentials out of local emulator settings and logs. Every Git write, schema migration, infrastructure change, deploy, import, opening of access, or legacy service retirement needs the applicable direct command.

## 9. Execution Recommendation
- Phase: identify the candidate and run the local release rehearsal.
- Recommended next mode: normal execution for authorized local testing. Plan higher-risk migrations, access changes and recovery before execution.
- Recommended model and effort: an available standard coding model at medium effort for the local rehearsal. Raise effort only for difficult release debugging or critical access/data changes. Current runtime effort is not verified.
- Ultracode: keep off by default. Use the roadmap and targeted release checks before broad investigation.

<!-- SESSION_SNAPSHOT_END -->
