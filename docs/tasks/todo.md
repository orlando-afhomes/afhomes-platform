# Current implementation tasks

How this file works: it holds the latest implementation plan and only the work that is not finished. When a task is finished it is removed from this file, and when a new plan is approved it is added here. Phases are listed in the order they will be done, and after every addition or removal they are renumbered so the list always starts at Phase 1 with no gaps. Last updated: 2026-12-27 (VIP plan approved; VIP phase 1, the rules, is done and not committed).

Rules that apply to every phase (`AGENTS.md`): each phase starts only on the owner's yes. Commit, push, release, production migration, deletion and any cloud change each need the owner's direct command. Check read-only first. Report real results.

## Phase 1: Date-effective commission rate schedule — rules and documentation

- [x] Update `docs/business-rules/08-commissions.md` section 9 and `docs/business-rules/14-igp.md` section 8, plus the decision register, to replace fixed position-standard rates and the approval reference with dated rate periods. Keep the seller-specific approved override as the exception, and keep rates frozen on a sale at VIP Number / IGP Series Number issuance.
- [x] Record the source-pack basis: AFhomes Commission System User Manual v2.3 and Accreditation workbook Director Console (standard DSC VIP 10%, DSC IGP 8%, DRI VIP 5%, DRI IGP 4% as shipped configurable defaults; per-person deviations logged and re-approved, R16-R17), and Workbook 2 freezing DSC/DRI at issue for VIP and IGP. JA&D rates and SVD Override are a separate company and do not apply to AFHomes.

## Phase 2: Date-effective commission rate schedule — domain rules

- [x] Add schedule types and pure rules for periods keyed by product (VIP / IGP), position (SVD / SSM / SM / OST) and commission type (DSC / DRI): rate 0-100%, effective from and optional effective until (both inclusive), no overlapping periods, gap detection, status Active / Scheduled / Expired, and the period covering an issuance date (Asia/Manila).
- [x] Rate resolution at issuance: seller-specific approved override first, otherwise the schedule period covering the issuance date; if neither exists, block issuance with a clear message. Add unit tests for boundaries, gaps, overlaps, leap dates and missing rates.

## Phase 3: Date-effective commission rate schedule — data and backend

- [x] Replace/retire `VipPositionRate` with a new `CommissionRatePeriod` table; keep `CommissionRateSetting` only for seller-specific overrides. Update the local schema copy; the production schema migration needs a separate owner command.
- [x] Add audited save / edit / remove services and API with validation, concurrency guard and expired-period locking (expired read-only; current and future editable or removable). Record audit events for every rate-period change.
- [x] Update VIP issuance to resolve rates from the override or the schedule period for the issuance date and freeze them on the sale; recheck ready VIP numbers after a schedule change. Wire IGP rate resolution and freezing (closing seller DSC and referrer DRI) at Series Number issuance. Full IGP commission release/payout stays separate (see Phase 12 gaps).
- [x] Update seed/sample data: replace test seller rates and position rates with editable sample rate periods for VIP and IGP, keeping at most one sample seller override to exercise the exception.

## Phase 4: Date-effective commission rate schedule — UI

- [x] In the Commission Rates settings, replace "VIP Position Rates" and its approval-reference dialog with a Commission Rate Schedule table (Product, Position, Commission type, Rate, Effective from, Effective until, Status) with filters and Add / Edit / Remove dialogs, gap and overlap notices, and clear Active / Scheduled / Expired labels.
- [x] Remove the manual "Apply position standard" flow and the approval-reference field. Show seller-specific rates as overrides and make clear that all other sellers follow the schedule automatically.

## Phase 5: Date-effective commission rate schedule — verification

- [x] Add service, API and UI tests for period save/edit/lock/audit, overlap and gap handling, override precedence, VIP and IGP rate freezing, and blocked issuance when no rate applies.
- [x] Run targeted Vitest tests, typecheck, lint, name and architecture checks, build, local emulator integration checks, and browser QA with the Super Admin account: set an earlier and a later percentage period, confirm the issuance date picks the correct rate automatically, and confirm issued sales keep their frozen rate after a period is edited.

## Phase 6: Date-effective commission rate schedule — rollout preparation (separate owner command)

- [x] Prepare the local schema migration and rollback notes in [rollout.md](../implementation/rate-schedule/rollout.md): align `dataconnect-production` for only the commission-rate changes, record the expected diff, pre-migration exports, active-period checklist, sequencing and rollback SQL.
- [ ] On the owner's direct command: before production go-live, enter the active schedule periods for the current date so VIP and IGP issuance is not blocked, then run the reviewed migration, connector deploy, smoke checks and deployment record update.

## Phase 7: Allowance rates — rules and domain logic

Plan: [allowance-rates.md](allowance-rates.md). Approved 2026-12-22.

- [x] Amend business rule 08 section 15 and the decision register, and add the period logic with tests.

## Phase 8: Allowance rates — data and API

- [x] New period and override tables, add, edit and delete services, payroll and report read them (no existing rate data needed carrying over).

## Phase 9: Allowance rates — screens

- [x] Allowance Rates tab; remove rate controls from Leader Allowances and Payroll Settings.

## Phase 10: Allowance rates — verification

- [x] Same figures before and after the data move, checks and browser QA.

## Phase 11: Retire spreadsheet imports

- [ ] Production cleanup and migration of the four retired import tables (`ReceiptImportBatch`, `CustomerImportJob`, `CustomerImportRow`, `IgpHistoryBatch`), after every issued IGP Series Number is reserved in `IssuedNumberReservation`. The local removal, cleanup preview and local schema drop are finished; this step needs the owner's separate direct command.

## Phase 12: Staff history entry (separate authorization)

- [ ] Build an in-app staff history-entry screen with one approval per batch. No workbook upload or separate workbook loader. (Built locally 2027-01-02, off on the live site until `AFHOMES_OLD_RECORDS_LIVE=true`. Still to do: the release, the entry itself and the comparison with the official records. Paid BA/PA history is not built.)
- [ ] Scope: IST and OST accreditation and VIP sales with their existing card numbers, from January 2025 to the newest record. No old commissions or payouts. Reconcile the entered totals with the official historical records. Paid BA/PA history is the exception and must include proof of payment. Bring in every receipt with its number, date and amount (decided 2026-12-14).
- [ ] **Already-paid BA/PA on a removed Closed Deal (deferred by the owner on 2026-12-13).** Offset the paid Business or Performance Allowance from the leader's future allowances instead of collecting cash, using the imported paid-allowance records above. Allowance reviews do not record paid disbursements today, so this cannot be built until that history exists. Paid Personal Bonus stays manual. Tests: a removed deal with paid BA/PA leaves an offset that reduces the next allowance.
- [ ] Gaps to weigh then: IGP commissions are not built; leader payroll live rollout (Phase 13); reviews-due list; IST monthly summary; exports for payout list, roster, IGP, clawbacks and allowances; scheduled jobs and reminders; a management dashboard.

## Phase 13: Leader Payroll go-live (separate authorization)

- [ ] Finance profile access: add a payroll-profile permission for the Administrator, Finance and Super Administrator. Finance may save leader profiles only; changing SM, SSM and SVD position terms still needs `commission.rates.manage`. Update the settings screen and tests.
- [ ] Enter leader data: Admin and Finance enter every eligible SM, SSM and SVD leader's appointment date, engagement end, suspensions. An Administrator or Super Administrator enters any leader override on the Leader Allowances tab and confirms the position rates on the Allowance Rates tab. Prepare stays blocked until every leader is complete.
- [ ] Controlled sign-off: build a closed test month on the disposable emulators with known sales and collections. Print the full breakdown and have Orlando sign off the BA, PA and PB figures against the written rules. No Excel comparison or practice month.
- [ ] Legacy IGP numbers: preview every IGP receipt created before the shared claim guard, then backfill its receipt number into `IssuedNumberReservation` in the release window. Reconcile the count and stop on any duplicate.
- [ ] Production rollout: add the payroll tables, including `AllowanceRatePeriod` and `AllowanceOverride`, through the approved migration path before any release merge (a release deploys the app). Check production for saved `PayrollPositionTerms` rows and `PayrollProfile` overrides, which the app no longer reads, and carry any over. Then confirm the PDF fonts are packaged, and run the prepare, approve, record, confirm and receipt cycle on the hosted revision. Record the rollback point before the release window.
- [ ] One release window, on the owner's direct command: deploy the approved revision, backfill the IGP claims, then enable `AFHOMES_LEADER_PAYROLL_LIVE` and `AFHOMES_LEADER_PAYROLL_EARLY_BA`. The first live month is January 2027; Orlando approves the first live payroll.

## Phase 16: VIP 4: POS card list check

- [ ] Import the POS card list into the real POS and read a card QR there. Then set `AFHOMES_POS_LIST_LIVE=true` on the owner's command.

## Phase 17: VIP 5: Extra years, points correction and contact change

- [ ] Build and verify VIP phase 5 of [vip-plan.md](vip-plan.md). Starts only on the owner's command.

## Phase 18: VIP 6: POS bill file upload

- [ ] Build and verify VIP phase 6 of [vip-plan.md](vip-plan.md). Starts only on the owner's command.

## Phase 19: VIP 7: Points QR, emails and scheduled runs

- [ ] Build and verify VIP phase 7 of [vip-plan.md](vip-plan.md). Starts only on the owner's command.

## Phase 20: VIP 8: Hotel stay with points (needs VIP phase 11 before live)

- [ ] Build and verify VIP phase 8 of [vip-plan.md](vip-plan.md). Starts only on the owner's command.

## Phase 21: VIP 9: Entrance desk and companions

- [ ] Build and verify VIP phase 9 of [vip-plan.md](vip-plan.md). Starts only on the owner's command.

## Phase 22: VIP 10: Card misuse cases

- [ ] Build and verify VIP phase 10 of [vip-plan.md](vip-plan.md). Starts only on the owner's command.

## Phase 23: VIP 11: Counter slips, daily check and backup

- [ ] Build and verify VIP phase 11 of [vip-plan.md](vip-plan.md). Starts only on the owner's command.

## Phase 24: VIP 12: Monthly review, statements, reports and complaints

- [ ] Build and verify VIP phase 12 of [vip-plan.md](vip-plan.md). Starts only on the owner's command.

## Phase 25: VIP 13: Upgrade points (needs the Upgrade Agreement)

- [ ] Build and verify VIP phase 13 of [vip-plan.md](vip-plan.md). Starts only on the owner's command.

## Phase 26: VIP 14: Full test, training and go-live

- [ ] Build and verify VIP phase 14 of [vip-plan.md](vip-plan.md). Starts only on the owner's command.

## Phase 27: Custom domain (last, separate task)

- [ ] Follow the procedure in `docs/deployment/deployment-record.md` section 3 item 1 for `platform.afhomes.com.ph`. Only the owner can sign in to Hostinger to add the DNS records.
