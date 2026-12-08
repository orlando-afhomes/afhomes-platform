# Current implementation tasks

How this file works: it holds the latest implementation plan and only the work that is not finished. When a task is finished it is removed from this file, and when a new plan is approved it is added here. Last updated: 2026-12-08.

Rules that apply to every phase (`AGENTS.md`): each phase starts only on the owner's yes. Commit, push, release, production migration, deletion and any cloud change each need the owner's direct command. Check read-only first. Report real results.

Releases: Phase 3, Phase 5 fixes and Phase 5b go live together in one release at the end (push or PR into `release/v1.0` on the owner's command, then production smoke checks).

## Phase 5b: Early commission payout button (built 2026-12-08, release step left)

Built and tested in `develop`: the new permission `commission.payout.early` (Finance, Administrator, Super Admin, and any department role granted it as a special permission), the one-step Pay Early action with paybacks taken out first, audit events, duplicate protection, and list exclusion. No database change is needed. Doc 08, doc 01 and the permission matrix are updated.

- [ ] Release it to production: commit, push and merge to `release/v1.0` on the owner's command, then the production smoke checks. After that, remove Phase 5b from this file.
- [ ] Owner: after release, tick "Payout Early" on any custom role that should have it (Organization, Roles).

## Phase 6: Excel workbook replacement (on hold, waits for the owner's company consultation)

- [ ] Remove all Excel imports from the app later (customer import, receipt-history import, property-sales history import). Exports stay. Database import tables (`ReceiptImportBatch`, `CustomerImportJob`, `CustomerImportRow`, `IgpHistoryBatch`) are dropped only by a separately approved production migration. The Monthly Check loses its `imported_receipts` measure. Rulings R11 (2026-11-12) must be superseded in docs 07, 11, 12, 06, 09 and 14.
- [ ] Bring in old data in two ways: an owner-only Claude loader skill that loads batch by batch and can be repeated and resumed, and a fast staff history-entry screen with one approval per batch.
- [ ] Scope: IST and OST accreditation and VIP sales with their existing card numbers, from January 2025 to the newest row. No old commissions, payouts or allowances. App totals must match the workbooks.
- [ ] Open: how much receipt detail to bring in (every receipt, total paid only, or none).
- [ ] Gaps to weigh then: later IGP receipts and IGP commissions are not built; allowance payout, ledger and payroll; reviews-due list; IST monthly summary; exports for payout list, roster, IGP, clawbacks and allowances; scheduled jobs and reminders; a management dashboard.

## Phase 7: Custom domain (last, separate task)

- [ ] Follow the procedure in `docs/deployment/deployment-record.md` section 3 item 1 for `platform.afhomes.com.ph`. Only the owner can sign in to Hostinger to add the DNS records.
