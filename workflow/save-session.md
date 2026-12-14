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
- Saved: 2026-12-14 20:39 Asia/Manila. Repository: `afhomes-platform`; branch: `orlando/develop`; HEAD: `eef2207` (unchanged; latest release record still `80fea90` / evidence `eef2207`).
- Tool: OpenCode. Long working session; earlier turns were summarized in a checkpoint, the later turns are in direct context. Objective: local UI/logic improvements for the admin app plus `/save`. No Git writes or deployments occurred in the session.

## 2. Current Project State
- Verified: `npx tsc --noEmit` exit 0; `npm run lint` (eslint + check-names + check-architecture) passed (architecture 952 files); `npx vitest run src/panels/admin src/shared --no-file-parallelism` = 129 files / 890 tests passed, none skipped.
- All work sits uncommitted on `orlando/develop` (82 modified files, 20 untracked; see section 5). Local dev app at `localhost:3000` serves the changes; local dev DB on emulator ports 9099/9399/9199.
- Focus areas this session: auto-issued signed amendment references (AM), shared button/menu Title Case, 2-buttons-then-overflow rule for all headers and modal footers, Correct Data contract lock, Contracts/Sales tab redesign, and full parity between details-view heading/footer buttons and table row "..." menus.

## 3. Important Decisions
- Signed amendment references auto-issued server-side at submit as `AM-YYYY-NNNN` (yearly series via `IssuedNumberReservation`, numberType `"AM"`); transactional claim with retry on unique conflict; never reused; returned/re-requested change keeps its existing reference; typed references still accepted for compatibility. Non-Standard approval reference stays manually typed. Applies to Change Card (before/after VIP number) and Amend Terms; inputs are read-only "Assigned on submit (AM-YYYY-NNNN)".
- Owner UI rules (2026-12-14): all input labels and button labels and dropdown menu items Title Case via CSS `tw:capitalize` (acronyms preserved); detail-panel headers/footers and all modal footers show at most 2 buttons (`[btn1] [btn2] [...]`), exactly 2 or fewer show all with no menu; rule is dynamic per status/permission; narrow screens shrink labels with ellipsis instead of hiding the second button.
- Correct Data: once a customer has a contract, VIP card, payment plan and contract type are read-only there; one "Existing Contract" card with card art, plan, type and "Open Contract"; wizard starts at Customer Details; only Customer Details / Sales and Consent / Review steps; those three fields are omitted from the correction payload when a purchase exists.
- Row menu and details-view main button group must offer the same actions, same labels and same order everywhere. Owner chose: use the detail-view names (e.g. Correct Data, Edit Product, Delete Permanently); only heading/footer button groups count (in-body section buttons stay); tables with a details view but no row menu get one. Implemented as one shared builder per record type rendered in both places.
- Permission gates reconciled to server checks (nothing loosened): contract edit/amend/submit requires `contracts.prepare` + `sales:edit` + preparer-or-broad; submit payment `payments.submit`; cancel contract also `sales:delete`; product approve operation-only; Make Unavailable requires module delete; card-level edit/status requires module edit; stay-points refund requires `stay-points.refund`; member delete admin active; IGP project Delete Permanently `data.purge`.
- Cancellation self-decision stays hidden from the requester on both surfaces (stricter than server, which allows and marks self-approved) - owner confirmation pending.
- `src/server/services/views.ts` extended: contract detail `actionFlags` and list `rowFlags` now carry sale/approval facts so row menus can evaluate the same gates without per-row fetches.
- Prior launch restrictions still apply: no live payroll flags, no production/Git/deploy actions without direct owner commands.

## 4. Completed Work
- AM signed references: new `src/server/services/signed-references.ts`; `src/server/services/tier-change.ts`, `src/server/services/contracts.ts` (claim + retry), `src/server/api/schemas.ts`, `src/data/contracts/contract-repository.ts`, `src/data/http/repositories.ts`, `src/data/business-queries.ts`, `src/panels/admin/components/contract-dialogs.tsx`; test added in `src/server/services/tier-change.test.ts`.
- Contract dialogs polish: "Submit Change" button (before VIP number), concise description, icons + colons on New Price / Verified Money Credited / Balance After Credit rows, horizontal rule with spacing, read-only Signed Reference.
- Shared styling: `src/shared/ui/button.tsx` (`tw:capitalize`), `src/shared/ui/dropdown-menu.tsx` (`tw:capitalize`), related tests.
- Overflow rule: `src/shared/components/modern/detail-actions.tsx` (rank: next step, safe, destructive, menu-last; always two primary; removed width folding), `src/shared/components/dashboard/page-actions.tsx` (`keep="start"` headers first two always; `keep="end"` footers last two safe; no width fold; label truncation classes), `src/shared/ui/dialog.tsx` (DialogFooter wraps children in `PageActions keep="end"`), `src/shared/components/modern/row-menu.tsx` (unavailable delete uses `deleteLabel`); tests `detail-actions.test.tsx`, `page-actions.test.tsx`, new `dialog-footer.test.tsx`.
- Correct Data lock: `src/panels/admin/pages/customer-form.tsx` (queries contracts for corrections, loading/error handling, passes `purchase`), `src/panels/admin/pages/customer-wizard.tsx` (Existing Contract card via PlanCardImage, step mapping `correctionSteps`, history index mapping, payload omission), `src/data/business-queries.ts` (`useContractsPage` `enabled` option), test `customer-form.test.tsx`.
- Contract/Sales tab redesign: `src/panels/admin/components/customer-panels.tsx` (`TabSummary` heading + StatusBadge, `FactsGrid` cards, summary props, "Not issued yet", "Not confirmed yet"), `src/panels/admin/pages/customer-detail.tsx` callers, `customer-panels.test.tsx`.
- Customer actions parity: `src/panels/admin/actions/customer-actions.ts` (+test) now emits labelled items (Open Contract, Continue Contract, New Purchase, Prepare Contract, Correct Data/Edit Draft/Fix And Resubmit, Approve/Send Back/Reject, Permanent Delete) and `deleteLabel` (Discard Draft/Delete Permanently); `customers-page.tsx` uses them (row purge dialog, generic Edit slot suppressed); `customer-detail.tsx` header renders via `DetailActions` from the same list and shows NoticeDialog for blocked delete; `src/server/services/customers.ts` + `src/data/contracts/customer-repository.ts` add `openContractEditable`.
- Full row/detail parity implemented via shared builders across: sales-contract (`actions/sales-contract.ts`, `contracts-table.tsx`, `contract-detail.tsx`, `sales-page.tsx`, `contract-dialogs.tsx` new `TierChangeDialogForContract`, `contract-repository.ts`, `views.ts`); sales-network (`actions/sales-network.ts`, `network-members.tsx`, `member-detail.tsx` incl. Renew Accreditation on header); payments/collections/cancellations (`payment-actions.tsx`, `finance-collections.tsx` (removed VIP Number + Next Due columns to fit MAX_DATA_COLUMNS=5), new `components/cancellation-actions.tsx`, `finance-cancellations.tsx` new row menu, `cancellation-detail.tsx`, `membership-table.tsx`, `reconciliation-page.tsx` new row menu on measures); catalog (`vip-products.tsx`, `tier-codes.tsx`, `payment-schemes.tsx`, `experiences-page.tsx` Open Public Page hidden when unpublished, `stay-points.tsx`, `commission-assignment.tsx`, `commission-settings.tsx`); organization (`staff-page.tsx`, `staff-dialogs.tsx`, `account-dialogs.tsx`, `roles-page.tsx`, `role-dialogs.tsx`, `departments-page.tsx`, `department-dialogs.tsx`); IGP/payroll/applications (`igp-page.tsx`, `igp-projects.tsx`, `leader-payroll.tsx` row menu + flat Export CSV/XLSX/PDF/Print, `components/payroll-settings.tsx` replaced `PayrollSettingsButton` with `PayrollSettingsDialog`, `registration-applications.tsx` Copy Link in both); `commission-payouts.tsx` row "..." menu + DetailActions footer; many new/updated tests (see untracked list).
- Earlier-session uncommitted work still in tree: referral date autofill, VIP Position Rates spacing, change card naming, Approve Deal copy, Export dropdown, leader payroll UI, label-case Title Case for form labels.
- Local dev DB earlier: false Payment Hold on Maria demo Gold membership cleared with audit note `FINANCIAL_HOLD_RELEASED` (from pre-checkpoint context; not re-verified today).

## 5. Git Working Tree
- Staged: none (`git diff --cached --stat` empty). Deleted/renamed: none observed. All changes are this session or earlier turns of the same working session (pre-existing uncommitted UI work was already modified at session start per prior snapshot).
- Modified (82), unstaged: `src/data/{business-queries.ts,contracts/contract-repository.ts,contracts/customer-repository.ts,http/repositories.ts}`; `src/panels/admin/actions/{customer-actions,sales-contract,sales-network}.ts` + their tests; `src/panels/admin/components/{contract-dialogs,contracts-table,customer-panels,customer-sections,membership-table,payment-actions,payroll-settings}.tsx` + tests (`customer-panels.test.tsx`, `payment-parity.test.ts`, `payroll-settings.test.tsx`); `src/panels/admin/pages/{account-dialogs,allowances-report.test,cancellation-detail,commission-assignment,commission-payouts,commission-settings(.test),contract-detail,customer-detail,customer-form,customer-wizard,customers-page,department-dialogs,departments-page,experiences-page,finance-cancellations,finance-collections,igp-page,igp-projects,leader-payroll(.test),member-detail,my-account.test,network-members,payment-schemes,reconciliation-page,registration-applications,role-dialogs,roles-page,sales-page,staff-dialogs(.test),staff-form.test,staff-page,stay-points,tier-codes(.test),vip-products}.tsx`; `reconciliation-pages.test.tsx`; `verify-panel.test.tsx`; `src/panels/public/login/staff-login.test.tsx`; `src/server/api/schemas.ts`; `src/server/services/{contracts,customers,tier-change(.test),views}.ts`; `src/shared/components/dashboard/page-actions.tsx`; `src/shared/components/modern/{detail-actions(.test),row-menu}.tsx`; `src/shared/forms/modern/{business-fields,customer-fields.test,field-shell,modern-fields.test,text-field}.tsx`; `src/shared/ui/{button-variants.test,button,dialog,dropdown-menu,label}.tsx`; `workflow/save-session.md`.
- Untracked (20): `src/panels/admin/components/{cancellation-actions.tsx,customer-sections.test.tsx,membership-table.test.tsx}`; `src/panels/admin/pages/{commission-assignment,commission-payouts,customer-form,experiences-page,finance-cancellations,finance-collections,igp-page,igp-projects,organization-actions,payment-schemes,registration-applications,stay-points,vip-products}.test.tsx`; `src/server/services/signed-references.ts`; `src/shared/lib/{label-case.ts,label-case.test.ts}`; `src/shared/ui/dialog-footer.test.tsx`.
- Git reported LF-to-CRLF warnings on several files; no files were deleted. Exact list: run `git status --short` / `git ls-files --others --exclude-standard`.

## 6. Pending Tasks
- No explicit implementation task is open; wait for the owner. Recommended before commit: run emulator tests (`npm run emulators:test` + `npm run db:seed:test` + `npm run test:emulators` or targeted `npx vitest run src/server/...`) because `src/server/services/views.ts` changed (`rowFlags`/`actionFlags`) and `src/server/services/customers.ts` changed (`openContractEditable`).
- Owner confirmations pending: (a) Collections table lost VIP Number and Next Due columns due to 5-column DataTable limit; (b) Leader payroll Export is now four flat menu items instead of a dropdown; (c) Cancellation requester still cannot approve own request; (d) sales row "Correct Commission" may show for a non-approver after first verified receipt because sales list lacks receipt flag; (e) reconcile-queries follow-up: `src/data/reconciliation-queries.ts` entries query has no `enabled` option (agent note).
- Carry-over from prior snapshot (unverified): payroll register Net vs payable ledger early-BA excess doc 08 §16.1; deferred AA No., calculation trail, configurable 40% collection rule and PB floor, per-receipt assumed-credit rounding, Reviews Due; go-live prerequisites (payroll live flags off, profile permissions, legacy IGP backfill).
- Git operations (stage/commit/push/PR/deploy) need explicit owner command; nothing authorized yet.

## 7. Verification State
- Verified this session: `npx tsc --noEmit` exit 0; `npm run lint` passed (check-names no violations; architecture 952 files); `npx vitest run src/panels/admin src/shared --no-file-parallelism` = 129 files / 890 tests passed, 0 skipped; targeted lint on changed files clean; `git diff --check` warnings only LF/CRLF.
- Emulator-backed server tests: earlier targeted runs passed (`tier-change.test.ts` 11/11 including new auto-AM test; `contracts-f4.test.ts` + `pilot.test.ts` 14/14) before emulators were stopped; NOT re-run after `views.ts` parity changes. `npm run test:emulators` not performed.
- Browser QA (Chrome, localhost:3000): Change Card read-only Signed Reference; Existing Contract start screen in Correct Data; Staff profile footer (`Change Status`, `Edit`, ⋯ with `System Roles`, `Delete Permanently`); receipt sheet two buttons no menu; customer row menu and page header both `Open Contract / New Purchase / Correct Data / Permanent Delete`; contract row menu (`Submit Payment`, `Change Card`, `Amend Terms`, `Request Cancellation`); Contract/Sales tab screenshots reviewed.
- Earlier flaky/timeouts: parallel `npm test` runs timed out (200s/550s) because emulator suites wait on the running DB and `my-account.test.tsx`/`seller-dialog.test.tsx` are slow under load; sequential targeted runs passed. `commission-payouts.test.tsx` initially failed on async menu timing; fixed with `findByRole`.
- Checks not performed: production build, emulator suites after latest changes, phone-width visual check, hosted/prod checks.

## 8. Next Session Instructions
- Verify branch/HEAD and working tree, then wait for owner direction. Read `AGENTS.md`; do not commit/push/deploy without a fresh explicit owner command.
- Before committing: start test emulators, seed test DB, run `npm run test:emulators` (or the server suites touching `views.ts`, `customers.ts`, `tier-change.ts`, `contracts.ts`).
- Ask the owner the pending confirmations in section 6 before changing those behaviors (columns, payroll export shape, cancellation self-decision, sales flag gap).
- Avoid overlapping edits to the shared components `detail-actions.tsx`, `page-actions.tsx`, `row-menu.tsx`, `dialog.tsx`, `button.tsx`, `dropdown-menu.tsx` without re-running the shared tests.

## 9. Execution Recommendation
- Phase: owner review and verification wrap-up of uncommitted UI work.
- Recommended next mode: run missing emulator verification, then owner-authorized commit/PR on `orlando/develop`.
- Recommended model: keep current session model; do not switch without need.
- Effort: focused, verify-then-report.
- Ultracode: off; work from focused diffs and tests.
- Token optimization: on; run targeted suites instead of the full parallel `npm test`.
- Reason: 890 local tests and checks pass, but server-view changes and a few owner confirmations are outstanding before release.
<!-- SESSION_SNAPSHOT_END -->
