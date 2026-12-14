# Current implementation tasks

How this file works: it holds the latest implementation plan and only the work that is not finished. When a task is finished it is removed from this file, and when a new plan is approved it is added here. Phases are listed in the order they will be done, and after every addition or removal they are renumbered so the list always starts at Phase 1 with no gaps. Last updated: 2026-12-13 (Leader Payroll local build finished; live rollout is a separately authorized phase).

Rules that apply to every phase (`AGENTS.md`): each phase starts only on the owner's yes. Commit, push, release, production migration, deletion and any cloud change each need the owner's direct command. Check read-only first. Report real results.

## Phase 1: Retire spreadsheet imports

- [ ] Production cleanup and migration of the four retired import tables (`ReceiptImportBatch`, `CustomerImportJob`, `CustomerImportRow`, `IgpHistoryBatch`), after every issued IGP Series Number is reserved in `IssuedNumberReservation`. The local removal, cleanup preview and local schema drop are finished; this step needs the owner's separate direct command.

## Phase 2: Staff history entry (separate authorization)

- [ ] Build an in-app staff history-entry screen with one approval per batch. No workbook upload or separate workbook loader.
- [ ] Scope: IST and OST accreditation and VIP sales with their existing card numbers, from January 2025 to the newest record. No old commissions or payouts. Reconcile the entered totals with the official historical records. Paid BA/PA history is the exception and must include proof of payment.
- [ ] **Already-paid BA/PA on a removed Closed Deal (deferred by the owner on 2026-12-13).** Offset the paid Business or Performance Allowance from the leader's future allowances instead of collecting cash, using the imported paid-allowance records above. Allowance reviews do not record paid disbursements today, so this cannot be built until that history exists. Paid Personal Bonus stays manual. Tests: a removed deal with paid BA/PA leaves an offset that reduces the next allowance.
- [ ] Open: how much receipt detail to bring in (every receipt, total paid only, or none).
- [ ] Gaps to weigh then: later IGP receipts and IGP commissions are not built; leader payroll live rollout (Phase 3); reviews-due list; IST monthly summary; exports for payout list, roster, IGP, clawbacks and allowances; scheduled jobs and reminders; a management dashboard.

## Phase 3: Leader Payroll go-live (separate authorization)

- [ ] Owner calculation sign-off: run the automated rule tests and review one sample month's BA, PA and PB against the written rules before the first real payout. No Excel comparison or practice month is required.
- [ ] Set every eligible SM, SSM and SVD leader's appointment date, engagement end, suspensions and any personal BA, PA or PB override in Commissions > Leader Payroll > settings, and confirm the live SM, SSM and SVD position terms. Prepare stays blocked while a leader has no appointment date.
- [ ] Finish and verify the IGP receipt submit/verify workflow (in progress 2026-12-14) with one shared receipt-number guard across VIP and IGP.
- [ ] Production rollout: add the payroll tables through the normal approved migration path, package the PDF fonts in the release check, and rehearse the prepare, approve, record, confirm and receipt cycle on the approved hosted revision. The same cycle already passed on the disposable local emulators on 2026-12-13.
- [ ] Owner enables `AFHOMES_LEADER_PAYROLL_LIVE` and `AFHOMES_LEADER_PAYROLL_EARLY_BA` (excess early BA carries into the next month's BA, decided 2026-12-14) and commands the deployment. The first live month is January 2027.

## Phase 4: Custom domain (last, separate task)

- [ ] Follow the procedure in `docs/deployment/deployment-record.md` section 3 item 1 for `platform.afhomes.com.ph`. Only the owner can sign in to Hostinger to add the DNS records.
