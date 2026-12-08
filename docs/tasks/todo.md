# Current implementation tasks

How this file works: it holds the latest implementation plan and only the work that is not finished. When a task is finished it is removed from this file, and when a new plan is approved it is added here. Last updated: 2026-12-08.

Rules that apply to every phase (`AGENTS.md`): each phase starts only on the owner's yes. Commit, push, release, production migration, deletion and any cloud change each need the owner's direct command. Check read-only first. Report real results.

Releases: Phase 3, Phase 5 fixes and Phase 5b go live together in one release at the end (push or PR into `release/v1.0` on the owner's command, then production smoke checks).

## Phase 5: Workflow testing on local emulators (planned)

Order: easiest to hardest.

Browser checks as all roles were done on 2026-12-08 against the disposable test emulators (production-mode build on localhost:3100). Passed: sign-in and role limits for Finance, Administrator, Super Admin, Clerk, HR, GSD, two OST sellers and a deactivated account; receipt verify (+PHP 5,000 exact); month close (totals match hand-worked figures); PDF preview; Allowance Review calculation and save; keyboard use; discard prompts on forms. Details are in `05-rehearsal.md`.

- [ ] 1. Leftovers from the browser checks:
  - Fixed on 2026-12-08 (uncommitted, not released): GSD "Scan Member QR" button removed, Allowance Review now asks before leaving with unsaved figures, report PDF assets fetched with plain addresses (PDF preview verified working in the automated browser), and `dataconnect-staging/` and `firebase.staging.json` deleted. They reach production with the next release.
  - Owner: after the release, open Reports, Payments Received, Export, Print once in your own Chrome on production to confirm the PDF preview.
  - Not clicked through: commission payout list and bulk payout (the test data has no commissions; the emulator suites cover it), and the SVD, SSM, SM and multi-role sign-ins.
- [ ] 2. Two hosted database checks (many requests at once, and rejecting a token from another Firebase project) as a short, off-hours production test that the owner approves.
- [ ] 3. Fix what fails in steps 1 and 2, one small task at a time. (Size depends on what is found.)
- [ ] 4. Optional: reconcile report totals with the company workbooks (the hand-worked checks used the business-rule examples; the workbook calculations were not recomputed). Needs the owner's direction on which months and workbooks.

## Phase 5b: Early commission payout button (new feature, after Phase 5)

- [ ] Add a button to pay a commission that has already been released by the 40% rule, at any time, without waiting for the month-end payout list. Automatic release at 40% stays unchanged. Unreleased commissions cannot be paid early.
- [ ] Who can use it: Finance, Administrator, Super Admin and any role the owner grants a new permission (for example `commission.payout.early`).
- [ ] One step: the button records the payment (date, method, reference, optional proof, reason) and marks it Paid at once.
- [ ] Open clawback balances of that seller are deducted first, same rule as the month-end list.
- [ ] Safety: audit entry, duplicate-payout protection, and an early-paid commission is excluded from later month-end payout lists.
- [ ] Update doc 08 with a dated owner amendment.
- [ ] Tests: permission, unreleased commission refused, offset math, no double payment, list exclusion.

## Phase 6: Excel workbook replacement (on hold, waits for the owner's company consultation)

- [ ] Remove all Excel imports from the app later (customer import, receipt-history import, property-sales history import). Exports stay. Database import tables (`ReceiptImportBatch`, `CustomerImportJob`, `CustomerImportRow`, `IgpHistoryBatch`) are dropped only by a separately approved production migration. The Monthly Check loses its `imported_receipts` measure. Rulings R11 (2026-11-12) must be superseded in docs 07, 11, 12, 06, 09 and 14.
- [ ] Bring in old data in two ways: an owner-only Claude loader skill that loads batch by batch and can be repeated and resumed, and a fast staff history-entry screen with one approval per batch.
- [ ] Scope: IST and OST accreditation and VIP sales with their existing card numbers, from January 2025 to the newest row. No old commissions, payouts or allowances. App totals must match the workbooks.
- [ ] Open: how much receipt detail to bring in (every receipt, total paid only, or none).
- [ ] Gaps to weigh then: later IGP receipts and IGP commissions are not built; allowance payout, ledger and payroll; reviews-due list; IST monthly summary; exports for payout list, roster, IGP, clawbacks and allowances; scheduled jobs and reminders; a management dashboard.

## Phase 7: Custom domain (last, separate task)

- [ ] Follow the procedure in `docs/deployment/deployment-record.md` section 3 item 1 for `platform.afhomes.com.ph`. Only the owner can sign in to Hostinger to add the DNS records.
