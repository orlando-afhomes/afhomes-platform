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
- Saved 2026-12-17 (Asia/Manila, approximate morning). Repository `afhomes-platform`, branch `orlando/develop`, HEAD `b237547`. Tool: OpenCode; model DeepSeek V4.1 Flash 1214 Fast (`opencode-go`). Objective: improve local development speed, apply owner print/UI refinements, and keep local work verified. Earlier context came from the prior saved snapshot and this conversation; no missing context was invented.

## 2. Current Project State
- Integration commit `b237547` is pushed to `orlando/develop`, `develop`, and `claud/develop`; working changes made afterward remain uncommitted. Windows `npm run dev` now uses Turbopack with Node source maps disabled automatically in `scripts/dev-api.mjs`; `next.config.ts` keeps Webpack dev routes warm for 10 minutes. Local port 3000 was restarted with `npm run dev -- --hostname 127.0.0.1` after the Grant rule change and `/login` returned 200. Port 3100 was the prebuilt preview (`npm run preview:local`); current health was not rechecked during save.
- Owner rule in `docs/business-rules/06-issuance.md` now makes numbered Reservation Agreement and VIP Grant ready to print once the sale is approved, full scheduled reservation fee is net verified, and VIP Number is issued. Printing is dynamic from latest saved customer details and approved contract terms, keeps the same VIP Number, and does not sign, acknowledge full payment, or activate membership. Grant reprints pause below the applicable net threshold.

## 3. Important Decisions
- Owner explicitly directed the 2026-12-16 rule change above, replacing Grant requirements for signed agreement, finalized contract, and first installment. Plans without a reservation fee use the saved initial-payment threshold used for VIP issuance.
- System role table actions (Edit Access / View Access) belong inside each row's three-dot menu; locked roles only view. Contract button label is “Record Agreement”. Customer action menu uses distinct text colors only, with no solid backgrounds.
- Staged file selection must be reversible (Change / Remove) across upload fields. Removal only clears the unsaved selection/reference in the dialog; it does not delete saved signed documents or verified evidence. Print preview dialog shows all actions in the footer (no overflow dropdown), scrolls its body while keeping footer reachable, and uses short “Generated · date/time” metadata.
- Git and deployment actions require explicit owner commands. The last all-files authorization covered commit `b237547`; current edits have not been committed or pushed.

## 4. Completed Work
- Committed `31224c0` (Windows Turbopack dev startup), `81c2461` (saved notes), and `b237547` (`Enable VIP Grant printing after reservation verification`): print rule, Grant eligibility tests and print dialog behavior, system role row menu, “Record Agreement” label. `b237547` included 11 files; 61 focused tests and TypeScript passed before commit; atomic non-force push verified all three targets at `b237547`.
- Uncommitted this session:
  - Customer actions: `src/panels/admin/actions/customer-actions.ts`, `.test.ts`, `src/panels/admin/pages/customer-detail.tsx`, `src/shared/ui/button.tsx`, `src/shared/components/modern/row-menu.test.tsx`. Distinct menu text colors: Open Contract info/blue, Approve success/green, Send Back warning/amber, New Purchase violet, Correct Data orange (teal for draft/sent-back fix), Reject gray, Permanent Delete burgundy; burgundy menu style is text-only.
  - Shared reversible picker: new `src/shared/forms/modern/file-picker.tsx` and `.test.tsx`; integrated in `src/panels/admin/documents/print-controls.tsx`, `src/panels/admin/components/payment-actions.tsx`, `src/panels/admin/components/commission-shared.tsx`, and `src/panels/admin/pages/leader-payroll.tsx`. Existing photo/document uploaders and customer-wizard already had change/remove controls and were not redesigned.
  - Print dialog polish: `src/shared/ui/dialog.tsx` adds opt-in `showAllActions` footer; `print-controls.tsx` uses a flex column with scrollable content and fixed wrapping footer. Signed PDF section has short inline note “Optional PDF · 5 MB max · Not saved”; generated timestamp shown as “Generated · date/time”; Download Signed appears in footer when attached. Tests updated in `print-controls.test.tsx`.

## 5. Git Working Tree
- Branch `orlando/develop`, HEAD `b237547`. Staged: none.
- Unstaged modified (all this-session): `src/panels/admin/actions/customer-actions.test.ts`, `src/panels/admin/actions/customer-actions.ts`, `src/panels/admin/components/commission-shared.tsx`, `src/panels/admin/components/payment-actions.tsx`, `src/panels/admin/documents/print-controls.test.tsx`, `src/panels/admin/documents/print-controls.tsx`, `src/panels/admin/pages/customer-detail.tsx`, `src/panels/admin/pages/leader-payroll.tsx`, `src/shared/components/modern/row-menu.test.tsx`, `src/shared/ui/button.tsx`, `src/shared/ui/dialog.tsx`.
- Untracked (new, this-session): `src/shared/forms/modern/file-picker.tsx`, `src/shared/forms/modern/file-picker.test.tsx`.
- No deletions or renames. During this save only `workflow/save-session.md` is modified (this-session, unstaged); no Git writes occurred.

## 6. Pending Tasks
- Owner review and explicit commit/push/merge instruction for the current uncommitted UI/upload changes. Do not include unrelated work or infer push authorization.
- Verify final uncommitted changes after the last layout/Generated timestamp edits; a signed-in browser check of the print dialog, menus, and upload change/remove behavior is still outstanding.
- Earlier release gates remain separate: rerun the 50-record bulk-cleanup emulator timeout test before full emulator confirmation; obtain exact VIP Grant legal wording sign-off; reconcile `docs/review/implementation-review.md` status contradiction; review and separately authorize production schema/migration/deployment. Do not push or deploy without explicit owner instruction.

## 7. Verification State
- Latest `src/panels/admin/documents/print-controls.test.tsx`: 14/14 passed after the “Generated” metadata change; `git diff --check` passed for the working tree.
- Earlier this session: FilePicker + print-controls 15/15 passed; file-picker, profile-uploader, print-controls, leader-payroll, commission-shared total 30/30 passed; customer-actions + row-menu 23/23 passed after gray/orange changes. TypeScript passed before the last Print dialog layout/Generated timestamp refinements; `check-names` passed earlier during the FilePicker integration. Full lint, full production build, and full emulator suite were not rerun after the latest uncommitted edits. No live browser QA was performed for the latest UI changes.
- Prior full emulator run recorded 432 passed, 1 timed out (`bulk deletes exactly the previewed records at the 50-record cap` at 120000 ms); prior browser checks were limited to local HTTP/Turbopack pages.

## 8. Next Session Instructions
- Run `/load`, verify branch/HEAD and the unstaged/untracked changes above. Inspect `print-controls.tsx`, `file-picker.tsx`, `dialog.tsx`, `customer-actions.ts`, and their tests before editing further.
- If owner authorizes verification, run focused Vitest files for changed areas, `npx tsc --noEmit`, and a signed-in browser check of print dialog layout, footer actions, timestamp, menu colors, and uploads. Wait for explicit owner command before Git staging/commit/push or deployment. Preserve existing uncommitted work and local emulator data.

## 9. Execution Recommendation
- Phase: local UI refinement and verification handoff.
- Recommended next mode: focused implementation/verification after owner authorization; medium effort; current model `DeepSeek V4.1 Flash 1214 Fast` (`opencode-go`). Ultracode not needed. Token optimization: targeted reads and focused tests only; reason to resume is finishing/reviewing current local changes before any explicit integration instruction.

<!-- SESSION_SNAPSHOT_END -->
