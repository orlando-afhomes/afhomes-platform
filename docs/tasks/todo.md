# Current implementation tasks

How this file works: it holds the latest implementation plan and only the work that is not finished. When a task is finished it is removed from this file, and when a new plan is approved it is added here. Phases are listed in the order they will be done, and after every addition or removal they are renumbered so the list always starts at Phase 1 with no gaps. Last updated: 2026-12-14 (Leader Payroll decisions finalized; go-live is a separately authorized phase).

Rules that apply to every phase (`AGENTS.md`): each phase starts only on the owner's yes. Commit, push, release, production migration, deletion and any cloud change each need the owner's direct command. Check read-only first. Report real results.

## In progress: Restore the permanent-delete switch

- [ ] Restore the default-off Super Administrator switch in Data Cleanup. Enforce it at the server for record purges, audit entries, and delete-note removal. Verify transaction ordering and recovery on disposable emulators.

## Phase 1: Retire spreadsheet imports

- [ ] Production cleanup and migration of the four retired import tables (`ReceiptImportBatch`, `CustomerImportJob`, `CustomerImportRow`, `IgpHistoryBatch`), after every issued IGP Series Number is reserved in `IssuedNumberReservation`. The local removal, cleanup preview and local schema drop are finished; this step needs the owner's separate direct command.

## Phase 2: Staff history entry (separate authorization)

- [ ] Build an in-app staff history-entry screen with one approval per batch. No workbook upload or separate workbook loader.
- [ ] Scope: IST and OST accreditation and VIP sales with their existing card numbers, from January 2025 to the newest record. No old commissions or payouts. Reconcile the entered totals with the official historical records. Paid BA/PA history is the exception and must include proof of payment. Bring in every receipt with its number, date and amount (decided 2026-12-14).
- [ ] **Already-paid BA/PA on a removed Closed Deal (deferred by the owner on 2026-12-13).** Offset the paid Business or Performance Allowance from the leader's future allowances instead of collecting cash, using the imported paid-allowance records above. Allowance reviews do not record paid disbursements today, so this cannot be built until that history exists. Paid Personal Bonus stays manual. Tests: a removed deal with paid BA/PA leaves an offset that reduces the next allowance.
- [ ] Gaps to weigh then: IGP commissions are not built; leader payroll live rollout (Phase 3); reviews-due list; IST monthly summary; exports for payout list, roster, IGP, clawbacks and allowances; scheduled jobs and reminders; a management dashboard.

## Phase 3: Leader Payroll go-live (separate authorization)

- [ ] Finance profile access: add a payroll-profile permission for the Administrator, Finance and Super Administrator. Finance may save leader profiles only; changing SM, SSM and SVD position terms still needs `commission.rates.manage`. Update the settings screen and tests.
- [ ] Enter leader data: Admin and Finance enter every eligible SM, SSM and SVD leader's appointment date, engagement end, suspensions and personal BA, PA or PB overrides. An Admin or Super Administrator confirms the live position terms. Prepare stays blocked until every leader is complete.
- [ ] Controlled sign-off: build a closed test month on the disposable emulators with known sales and collections. Print the full breakdown and have Orlando sign off the BA, PA and PB figures against the written rules. No Excel comparison or practice month.
- [ ] Legacy IGP numbers: preview every IGP receipt created before the shared claim guard, then backfill its receipt number into `IssuedNumberReservation` in the release window. Reconcile the count and stop on any duplicate.
- [ ] Production rollout: add the payroll tables through the approved migration path, confirm the PDF fonts are packaged, and run the prepare, approve, record, confirm and receipt cycle on the hosted revision. Record the rollback point before the release window.
- [ ] One release window, on the owner's direct command: deploy the approved revision, backfill the IGP claims, then enable `AFHOMES_LEADER_PAYROLL_LIVE` and `AFHOMES_LEADER_PAYROLL_EARLY_BA`. The first live month is January 2027; Orlando approves the first live payroll.

## Phase 4: Custom domain (last, separate task)

- [ ] Follow the procedure in `docs/deployment/deployment-record.md` section 3 item 1 for `platform.afhomes.com.ph`. Only the owner can sign in to Hostinger to add the DNS records.
