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
- Saved 2026-12-16 (Asia/Manila; approximate morning time). Repository `afhomes-platform`, branch `orlando/develop`, HEAD `9aec64d`. Tool: OpenCode; model Team Implementation (`omniroute-local`). Objective: finish the local System/Custom role access transition so roles control access, departments only organize staff, and delegated role-permission and account-assignment changes require Super Administrator approval. Context was compacted earlier in this session; facts below come from the conversation checkpoint and verified tool output; no missing detail was invented.

## 2. Current Project State
- Implementation is complete locally but uncommitted on `orlando/develop` at HEAD `9aec64d`. Production schema and deployment are unchanged. No Git write or deployment was performed this session.
- Roles table now presents only System and Custom roles. Departments are organizational only and are no longer read or merged into effective permissions. Local test data cleanup was executed against the ordinary local emulator (ports 9099/9399/9199): 11 legacy DepartmentRole rows deleted, 7 staff department-role links cleared, 0 pending department-targeted requests needed closing. A fresh GraphQL query confirmed `departmentRoles: []`, all staff `departmentRoleId: null`, no pending `roleAccessRequests`, and `customRoles: []`; accounts, System settings, and unrelated records remain.
- Relevant architecture/files: `dataconnect/schema/schema.gql` (new `CustomRole`, `UserRoleApproval` with `source: manual|workflow`); `src/modules/identity/permissions.ts` (Custom grant merge, `organization.roles.assign.request`, no department-role grants), `src/server/auth/actor.ts` (active Custom roles resolved, department-role grants removed), `src/server/auth/guards.ts`, `src/server/services/role-approval.ts`, `src/server/services/custom-roles.ts`, `src/server/services/role-access.ts`, `src/server/services/organization.ts`, `src/server/services/sales-network.ts`, `src/modules/accounts/role-approval.ts`; new APIs under `src/app/api/v1/custom-roles/`, `role-approvals/`, `role-access/requests/`; UI `src/panels/admin/pages/roles-page.tsx`, `role-dialogs.tsx`, `role-approvals.tsx`, `account-dialogs.tsx`, `staff-page.tsx`, `staff-dialogs.tsx`, `departments-page.tsx`, `department-dialogs.tsx`, `organization-area.tsx`; data `src/data/contracts/custom-role.ts`, `src/data/queries.ts`, `src/data/http/repositories.ts`; seed/cleanup scripts `scripts/db-seed.ts`, `scripts/staff-cleanup.ts`, `src/data/seed/*`; docs `docs/business-rules/01-roles.md` (2026-12-16 System/Custom amendment).
- Legacy DepartmentRole API routes (`src/app/api/v1/roles/...`) and `src/data/contracts/role-repository.ts` were deleted; `DepartmentRole` table/column remain in schema only for legacy cleanup compatibility/data-cleanup service and old audit references, not for access grants or new UI.
- Disposable test emulators started for verification were stopped at save time; ordinary local dev server/emulators from earlier work were still present (process list showed `npm run emulators` and `npm run dev -- --webpack`; health was not rechecked).

## 3. Important Decisions
- Roles grant access in only two types: System (editable defaults) and Custom (created by authorized users, assigned directly via `RoleAssignment.role = custom:<32hex id>`). Departments organize staff only; moving departments never grants or removes access.
- Legacy Department Role creation/editing/approval/API/UI paths are removed, not renamed. Local cleanup was authorized because data was testing-only; no full reseed and no deletion of accounts, departments, existing System role settings, or unrelated records.
- Only active Super Administrators get immediate role-permission and account-assignment changes. Delegated role edits, record-scope edits, custom-role edits, and manual account role assign/remove requests stay pending until an active Super Administrator approves. Stale requests or requesters who lost authority are refused. Super Administrator role stays locked and full; the Administrator role is also not editable by delegated editors (only Super Admin), enforced in `canEditBuiltInRole` and `validateDelegatedChange`.
- Approval covers all account assignments, including initial staff/account setup roles, Sales Network role changes, and seller accreditation roles. Non-Super workflow requests are stored with `source: "workflow"` and do not require `organization.roles.assign.request`; Super Admin changes apply directly. Manual requests require `organization.roles.assign.request`.
- Separate delegated permissions exist: `organization.roles.access.manage`, `organization.roles.scope.manage`, `organization.roles.assign.request`; only Super Admin can assign/remove these access-management operations. Delegated editors cannot edit roles assigned to them, grant permissions/scope they lack, change management authority, or assign roles beyond their own authority.
- Preserved safeguards: signing, verified-payment, audit, protected-account, and last-Super-Administrator checks are intact. No Git writes or deployments without explicit owner commands; unrelated uncommitted work must be preserved.
- Verification caveat: the final Administrator-role protected-edit guard was added after the full emulator suite and full build/lint runs; it was separately typechecked and tested with `role-access.test.ts`.

## 4. Completed Work
- Implemented System/Custom role catalog and combined Roles screen: Super Admin create/rename/update/activate-on-create/deactivate; delegated grant edits become pending `RoleAccessRequest` rows with `targetType: "custom"`; custom requests reviewed and decided by Super Admin. UI shows System and Custom roles together with Type/Status filters, approval queue, and bounded edit controls.
- Implemented account role assignment approval: direct Super Admin apply; other holders queue `UserRoleApproval`; approve/reject API only for active Super Admin; account UI lists System/Custom roles, shows pending requests and global Staff & Access approval queue; action renamed from "System Roles" to "Role Assignments". Initial `createStaff`/`createAccount` roles now queue workflow approvals for non-Super actors (including Custom role initial assignments with version checks), while Super Admin writes directly.
- Implemented workflow-originated role approvals in `sales-network.ts` for member creation/linking, designation transfers, and accredited seller creation/re-accreditation (previous role removal and new role assignment); `role-approval.ts` handles stale base status/version, last-Super-Admin protection, protected/own-account checks, and audit events. Extended `AccountRoleBody`/`StaffBody`/`AccountBody` schemas for custom role keys and removed `departmentRoleId`.
- Removed Department Role access model and UI/API paths: permissions no longer merge department grants; actor no longer loads department role modules; `Organization` service no longer has department-role CRUD/options; staff UI no longer exposes department-role picker/filter/column; departments page/dialog no longer show role counts/status lock; `mixed-account.ts` uses active Custom role instead of department role; seed builders no longer create roles/links; `scripts/staff-cleanup.ts` retains legacy department-role label check only for identifying old records via raw read. Removed obsolete org-role service exports and tests; added/adapted unit, UI, and emulator tests.
- Added local test-data cleanup mutation clearing all staff `departmentRoleId`, deleting all DepartmentRole rows, and closing pending department-targeted `roleAccessRequests` (0 found); recorded an audit event `DEPARTMENT_ROLES_RETIRED`. Verified remaining tables/records intentionally untouched.
- Added/updated documentation: `docs/business-rules/01-roles.md` System/Custom amendment (retirement of department roles, assignment approval, initial/workflow approval, custom bounds), plus generated Data Connect schema files under `dataconnect/.dataconnect/schema/main/`.
- Verification actually run: `npx tsc --noEmit --pretty false` passed on final code; `npm run lint` passed earlier (ESLint, check-names, architecture 967 files) and after final guard tweak targeted ESLint on `role-access.ts`/`role-access.test.ts`, `check-names`, and `check-architecture` passed; `npm run build` passed earlier (Next.js 16.4.5, compiled 78s, TypeScript 106s, 178 static pages; expected local emulator-env messages during page generation); `npm run test:emulators` after fresh `npm run db:seed:test` passed 65 files / 387 tests, none skipped; after final guard tweak `src/server/services/role-access.test.ts` passed 15/15; earlier targeted UI/unit set (20 files) passed 141 tests; targeted `organization.test.ts` + `sales-network.test.ts` passed 35 tests after fixing new query variable types.
- Not performed: browser QA of revised Roles/Staff/account approval flows; production schema migration/push/deploy; full unit/UI `npm test` to completion. Full `npm test` attempts were interrupted/stopped because UI tests timed out under machine load; they are not claimed as passing.

## 5. Git Working Tree
- Branch `orlando/develop`, HEAD `9aec64d`. Staged changes: none (`git diff --cached --stat` empty). No committed changes or deployments this session.
- Unstaged modifications (this-session plus pre-existing uncommitted work from earlier phases): all 95 modified tracked files shown by `git status --short`, spanning schema/generated files, docs (`01-roles.md`, `06-issuance.md`, `deployment-evidence.md`), seed/cleanup scripts, account/role/identity/organization services and UI, tests, contracts/repositories/queries, and `workflow/save-session.md`. Pre-existing uncommitted work from earlier phases includes VIP Super Admin/signing/printing/deployment-evidence/session-note changes and the prior dynamic role-access phase; exact per-file attribution was not re-established beyond the known files.
- Deleted tracked files (this-session): `src/app/api/v1/roles/[id]/delete/route.ts`, `src/app/api/v1/roles/[id]/route.ts`, `src/app/api/v1/roles/options/route.ts`, `src/app/api/v1/roles/route.ts`, `src/data/contracts/role-repository.ts`.
- Untracked new files (this-session): `src/app/api/v1/custom-roles/[id]/delete/route.ts`, `src/app/api/v1/custom-roles/[id]/route.ts`, `src/app/api/v1/custom-roles/requests/[id]/route.ts`, `src/app/api/v1/custom-roles/route.ts`, `src/app/api/v1/role-access/requests/[id]/route.ts`, `src/app/api/v1/role-approvals/[id]/route.ts`, `src/app/api/v1/role-approvals/route.ts`, `src/data/contracts/custom-role.ts`, `src/modules/accounts/role-approval.test.ts`, `src/modules/accounts/role-approval.ts`, `src/panels/admin/pages/role-approvals.test.tsx`, `src/panels/admin/pages/role-approvals.tsx`, `src/server/services/custom-roles.test.ts`, `src/server/services/custom-roles.ts`, `src/server/services/role-approval.test.ts`, `src/server/services/role-approval.ts`.
- Unfinished work in tree: none intended beyond verification/commit decisions; production schema/deployment intentionally not updated.

## 6. Pending Tasks
- Await explicit owner command before any Git staging/commit/push/merge/PR or deployment; current branch/history untouched.
- Production migration/deployment remains separate and unauthorized: new `CustomRole`/`UserRoleApproval` schema and `source` field exist locally/generated files only; production schema/deployment not applied.
- Browser QA not done for the new System/Custom Roles table, delegated role/custom editing approvals, account role assignment approvals, and pending initial staff/seller role workflows.
- Optional follow-ups: broader documentation cleanup for older references to department roles in docs/implementation/decision-register/frontend/permission-matrix/commissions (new 01-roles amendment is authoritative); consider removing legacy DepartmentRole schema/cleanup code later; rerun full unit/UI suite when machine load is normal; test emulators need `npm run emulators:test` + `npm run db:seed:test` before emulator suites.
- No unresolved implementation blocker found.

## 7. Verification State
- Tests: `npm run test:emulators` after `npm run db:seed:test` passed 65 files, 387 tests, none skipped (freshly seeded disposable test DB). Final post-guard targeted `role-access.test.ts`: 15/15 passed. Targeted UI/unit run: 20 files / 141 tests passed; targeted organization + sales-network: 35 tests passed after fixing `UserRoleApproval` query `$id: String!`. Full `npm test` was not completed cleanly: earlier runs timed out in several UI files under machine load and were terminated; role-dialogs and other affected files had passed in targeted runs before timeouts. No browser QA performed.
- Lint: Full `npm run lint` passed earlier (ESLint, `check-names: no violations`, architecture 967 files passed). After final guard tweak, targeted ESLint on changed role-access files passed, plus `check-names.mjs` and `check-architecture.mjs` passed; full lint not rerun after that tiny tweak.
- Typecheck: `npx tsc --noEmit --pretty false` passed (exit 0) after final code changes.
- Build: `npm run build` passed earlier before final guard tweak (compiled successfully; 178 static pages; TypeScript finished; expected local emulator env messages; no errors blocking build). Not rerun after final tiny guard tweak.
- Data cleanup verification: fresh local GraphQL read after cleanup confirmed `customRoles: []`, `departmentRoles: []`, `roleAccessRequests: []`, `userRoleApprovals: []`, and all 7 staff `departmentRoleId: null`. Test emulators were stopped at save time; ordinary local emulators/dev server process entries were observed, not health-checked.
- Known limitations: final Administrator-role guard and staff-cleanup script refinement happened after the full emulator/build/full-lint runs; targeted checks cover them, but full suites were not rerun to completion. `git diff --check` previously passed with only CRLF warnings; not rerun in this save.

## 8. Next Session Instructions
- Run `/load`, then verify read-only Git state (`branch --show-current`, `status --short`, `rev-parse --short HEAD`). Do not stage, commit, push, merge, change branches, deploy, or run production migrations without explicit owner commands. Preserve all existing uncommitted work.
- Inspect `workflow/save-session.md` (this snapshot), `docs/business-rules/01-roles.md` amendment, `src/server/services/role-approval.ts`, `custom-roles.ts`, `role-access.ts`, `organization.ts`, `sales-network.ts`, and new role UI/API files. For emulator verification: start disposable test emulators with `npm run emulators:test`, seed with `npm run db:seed:test`, then run `npm run test:emulators`; ordinary local emulators use different ports and must not be reset.
- Remaining risk to check first: run targeted/complete UI suite when the machine is not overloaded; verify Administrator-role guard and cleanup script behavior; decide whether to update older docs that still describe department roles; confirm local app works with the new schema if browser QA is requested. Production schema/deployment remains untouched and needs separate owner authorization.
- Source-of-truth reminder: AGENTS.md requires owner explicit commands for Git/deploy; department roles are retired for access; new business behavior is in `docs/business-rules/01-roles.md`; local test cleanup was authorized and completed only on the local test data.

## 9. Execution Recommendation
- Phase: local verification/handoff of uncommitted System/Custom role transition.
- Recommended next mode: read-only inspection plus focused targeted checks; no Git writes or deployment without owner command.
- Recommended model: Team Implementation (`omniroute-local`), medium effort; use narrow targeted checks rather than full parallel UI runs on the loaded machine.
- Effort: medium.
- Ultracode: off.
- Token optimization: read changed paths and run targeted tests only; use `workflow/save-session.md` as the handoff source.
- Reason: implementation and emulator coverage are complete locally; remaining work is owner review/QA, optional doc cleanup, and explicit authorization for any Git/deployment action.

<!-- SESSION_SNAPSHOT_END -->
