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

- Saved at: 2026-12-07, about 01:30 on the app clock (Asia/Manila); the shell clock read 05:33, so the time is approximate.
- Repository: `C:/Users/SSD-ORLANDO/Documents/Project/afhomes-platform`.
- Branch: `develop`. HEAD: `6165617` (`fix: refine seller dialog and password field controls`). Nothing committed this session.
- Tool and model: Claude Code desktop app. Dos switched between Sonnet 5.5 and Opus 5.5 with `/model`; the model at save time is not verified.
- Session objective (Dos's requests, in order): restore the session and run localhost with emulators; many UI and behavior refinements (below); then implementation reviews and fixes.
- Development phase: local development on `develop`; Vercel staging pilot is live from an earlier session. The conversation was compacted once, so earlier detail comes from the summary and the code.

## 2. Current Project State

- Everything below is uncommitted working-tree work (71 modified, 14 untracked). Local dev server and Firebase emulators were started this session as background tasks; their state is not verified now.
- Work done this session (all uncommitted):
  - **Camera:** `src/shared/ui/dialog.tsx` (`dimParentDialog`), `src/shared/forms/modern/camera-capture-dialog.tsx` (selfie mirror, flip camera).
  - **Add IST/OST dialog** (`sales-network-accredited-seller-dialog.tsx`): outside click ignored plus "Discard this form?", default SVD, sponsor placeholder, gray Cancel, existing employee locks name/email, dropdown shows name and position only, "No middle-name" locks the field. `text-field.tsx`: email domain ghost hint.
  - **Confirm pop-ups:** no double spinner behind them (`period-close-page.tsx`, `reconciliation-page.tsx`).
  - **Member detail page:** same actions as the table row menu, round icon back button, Deactivate beside Edit, distinct colors, new `gray` Button variant, Head shows "Self (Top level)" for an SVD.
  - **Colons** after side-by-side labels (`LABEL_COLON` in `detail-list.tsx`).
  - **Add/Edit Staff** (`staff-dialogs.tsx`): stepped form (Add 5 steps, Edit 4), landline helpers in `staff-landline.ts`.
  - **My Account** (`my-account-page.tsx`): read-only first, Edit button in the page header, 4-step edit form, Cancel with discard prompt.
  - **Sellers are not staff** (owner decision 2026-12-06): recorded in `docs/implementation/decision-register.md`; seller-only accounts hidden from Organization (`staff-access-rows.ts`, hides only when every role is a seller role); `scripts/remove-sales-staff.ts` (dry run by default, `--apply` removes; `npm run db:cleanup:sales-staff`). A dry run on the local database found nothing to remove.
  - **Card level colors:** presets plus custom hex (`tier-levels.ts`, `types.ts`, `schemas.ts`, `catalog-admin.ts`, `tier-codes-page.tsx`, and the places that show the color).
  - **Settings:** Receipt History tab restored to the full import screen with an empty state (`history-import-page.tsx`); tab order is Products, Card Levels, Payment Plans.
  - **Customers → Export merged** into Reports → Customers (full data export in the Export menu, `customer-full-export.ts`; old route redirects); server export takes optional `ids`; CSV formula text is neutralized (`spreadsheet.ts`).
  - **InfoNote** is now a tinted banner with tones; contract page notices are a two-column row and print buttons share one equal-width row (`vip-print-controls.tsx`, `sales-contract-detail-page.tsx`).
  - **Reservation Agreement PDF** (`vip-print-pdf.ts`): names centered above the PRIMARY CARDHOLDER line (center 143pt; baselines 810 on page 1, 724 on page 2; extra cardholder +288pt); the Finance box above "Verified by" prints the Reservation Fee verifier (center 351pt, baseline 788) from `verifierName` on payments (`views.ts`) via `reservationVerifierName` in `print-data.ts`.
- Work by another session, seen in the tree: Print Application button on the customer page (`customer-detail-page.tsx`, `customer-detail-panels.tsx`, `vip-print-controls.tsx`), wizard default payment method Cash, Application Form moved to the Review step, `ImagePreview` `self-start`.

## 3. Important Decisions

- Owner decisions this session: sellers (SVD, SSM, SM, OST) are not staff; an existing employee who also sells keeps their own staff record and the "Existing Employee" option stays; seller-only accounts are hidden from Organization; Receipt History tab restores the full import screen; Customers → Export moves into Reports → Customers with the full export kept behind `customers.import` and audited as `CUSTOMERS_EXPORTED`; full export ignores the report's date range; My Account matches Edit Staff (First, Middle, Last), starts read-only, and is edited only through Edit.
- Restrictions: `AGENTS.md` Git and deploy rules apply. No Git writes, deploys or infrastructure changes without an explicit command from Dos. Final reports must say no Git or deploy operations were performed.
- Assumption (not confirmed): the PDF coordinates were calibrated from screenshots at 109% zoom (about 1.8 px per point).

## 4. Completed Work

- All items in section 2 are implemented in the working tree. Findings from two implementation reviews were fixed: full export ignoring the date range, seller-only hiding using `every`, narrowed and dry-run cleanup script, export `ids` so the 5,000 cap applies after the filter, CSV formula neutralization.
- New or changed tests include: `staff-form.test.tsx`, `sales-network-accredited-seller-dialog.test.tsx`, `detail-list.test.tsx`, `report-shell.test.tsx`, `customer-growth-report-page.test.tsx`, `history-import-page.test.tsx`, `tier-codes-page.test.tsx`, `dashboard-presentation.test.ts`, `schemas.test.ts`, `spreadsheet.test.ts`, `vip-print-controls.test.tsx`, `vip-print-pdf.test.ts`, `print-data.test.ts`, `staff-access-rows.test.ts`, `my-account-page.test.tsx`, `customers.test.ts` (export by ids), `sales-network.test.ts` (IST creates no staff record).
- Verification of the last full run is in section 7.

## 5. Git Working Tree

- Staged: none (`git diff --cached --stat` empty).
- Unstaged: 71 modified tracked files (this session unless noted). The five `dataconnect/.dataconnect/schema/main/*.gql` files differ only by line endings and are not part of this work. The customer-page print items listed in section 2 came from another session.
- Untracked (14): `scripts/remove-sales-staff.ts`, `src/panels/admin/components/report-shell.test.tsx`, `src/panels/admin/dashboard/dashboard-presentation.test.ts`, `src/panels/admin/documents/vip-print-controls.test.tsx`, `src/panels/admin/pages/customer-full-export.ts`, `customer-growth-report-page.test.tsx`, `history-import-page.test.tsx`, `sales-network-accredited-seller-dialog.test.tsx`, `staff-form.test.tsx`, `staff-landline.ts`, `tier-codes-page.test.tsx`, `src/server/api/schemas.test.ts`, `src/shared/components/modern/detail-list.test.tsx`, `src/shared/lib/spreadsheet.test.ts`.
- Deleted or renamed: none. Unfinished work: none known beyond section 6.

## 6. Pending Tasks

- Dos to check in the browser, and report back:
  - the Agreement PDF name and verifier placement on pages 1 and 2 (also a Bronze and a Silver agreement, which share the coordinates);
  - My Account (read-only start, Edit button, steps), Add/Edit Staff, the contract page banners and button row, Card Levels color picker, Reports → Customers full export.
- Open: `docs/review/implementation-review.md` is rejected by the review report writer ("unrecognized or manually edited"), so review results were given in chat only. It needs a human decision to repair or replace.
- Open: the two server tests added this session were not run (they write to the local emulator database).
- Not requested, offered earlier: confirm the shared `gray` Button variant; optionally lock Middle Name, Mobile and Birth Date for existing employees; clear prefilled seller fields when switching back to "New Individual"; add Renew Accreditation to the member header; make all Cancel buttons gray.
- Open decision for Dos: whether to commit (needs an explicit command).
- Stale from the original snapshot: authenticated browser checks, 9 open review findings, Turnstile secret rotation.

## 7. Verification State

- Typecheck: `npx tsc --noEmit` clean at the last run.
- Lint: ESLint clean on all changed files at the last run.
- Architecture: `node scripts/check-architecture.mjs` passed (886 files).
- Tests: `npx vitest run src/shared src/modules src/panels/admin` and the schema test passed except 3 known failures, all from the old top-level navigation order of `vip-products`: `src/panels/admin/navigation.test.ts` (2) and `src/panels/admin/components/admin-nav-match.test.ts` (1). The diff to `navigation.ts` touches only tab lists, so these are not caused by this work.
- Build (`npm run build`): not performed.
- Server tests against the emulator: not performed.
- Browser QA: not performed by Claude for the final state. Dos views in their own Chrome at `localhost:3000`. The built-in browser could not screenshot a local PDF.
- Cleanup script: dry run only, found nothing.

## 8. Next Session Instructions

- First action: run `/load`, then ask Dos what they saw in the browser, starting with the Agreement PDF placement.
- Files to inspect: `src/panels/admin/documents/vip-print-pdf.ts` (coordinates around `fillReservation`), `src/panels/admin/pages/my-account-page.tsx`, `src/panels/admin/pages/staff-dialogs.tsx`, `src/panels/admin/pages/customer-growth-report-page.tsx`.
- Approvals needed: any Git write, deploy or database change (including `npm run db:cleanup:sales-staff -- --apply`) needs Dos's explicit command.
- Warnings: the working tree holds a lot of uncommitted work from several tasks; do not reset or clean. The 3 navigation-order test failures are old. Do not run the emulator-writing server tests without saying so.

## 9. Execution Recommendation

- Phase: local UI refinement and review follow-ups.
- Recommended next mode: normal edit mode, with a plan for anything touching data or permissions.
- Recommended model: Sonnet 5.5 for UI and PDF placement tweaks; Opus 5.5 only for permission, money or data-model changes.
- Effort: medium (high for server or permission work).
- Ultracode: off.
- Token optimization: read only the files named above; run targeted tests first.
- Reason: remaining items are small visual checks and fixes.
<!-- SESSION_SNAPSHOT_END -->
