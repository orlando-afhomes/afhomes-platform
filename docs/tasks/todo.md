# Current implementation tasks

How this file works: it holds the latest implementation plan and only the work that is not finished. When a task is finished it is removed from this file, and when a new plan is approved it is added here. Phases are listed in the order they will be done, and after every addition or removal they are renumbered so the list always starts at Phase 1 with no gaps. Last updated: 2026-12-09 (Phases 1–4 finished and removed; all owner decisions recorded; only the release, three follow-up rule builds, Phase 5 and the custom domain remain).

Rules that apply to every phase (`AGENTS.md`): each phase starts only on the owner's yes. Commit, push, release, production migration, deletion and any cloud change each need the owner's direct command. Check read-only first. Report real results.

## Phase 1: Release the finished Phase 1–4 work

Phase 1–4 are implemented and verified locally: 262 of 262 tests, lint, typecheck, architecture and build pass. Four fixes are in the working tree and are not yet in production, which still runs `87d547d`. No schema migration is needed for these fixes; the production `PurgeSettings`, `PurgeRecord`, `PurgeJob`, `SystemRoleAccess` and `RoleAccessVersion` tables are already present.

- [ ] On the owner's direct command, commit the modified files, push `develop`, and release to `release/v1.0`. This carries the role-grid audit crash fix, the Discard Draft gate, the tier-change request body fix, and the Finance contract-page access.

## Phase 2: Follow-up rules from the 2026-12-09 owner decisions

The owner settled every open question on 2026-12-09 (recorded in `docs/implementation/decision-register.md`). Three answers create build work; the others confirm behavior already built.

**Settled decisions**
- Credited old-level money counts as the replacement's initial payment, so the new VIP Number issues at Finance confirmation.
- A replacement's new membership starts only when the replacement is fully paid.
- A Non-Standard contract may change level: the Super Administrator approves, then a different Finance user confirms; only the Super Administrator may do both steps.
- Business or Performance Allowance already paid on a removed Closed Deal is offset from the leader's future allowances, not collected in cash.
- A paid Personal Bonus stays manual (OCT W8).
- A same-level price reduction counts as a "lower purchasing amount" and triggers the existing clawback.
- There is no fee or waiting period before a customer may change card level.
- HR does not get the Roles screen and stays unable to edit role access.

- [ ] **Docs first.** Add dated owner amendments for the settled decisions: doc 01 (HR stays without the Roles screen); docs 05/06 (Non-Standard level changes and the Super Admin → Finance approval; membership timing on a replacement; no fee or time limit); docs 06/07 (the initial-payment wording); docs 08/13 (already-paid BA/PA offsets future allowances; the Personal Bonus stays manual; a same-level price reduction triggers the clawback); doc 09 (replacement membership starts only when fully paid).
- [ ] **Non-Standard level change with special approval.** The built flow blocks Non-Standard contracts. Replace the block with an audited special approval: the Super Administrator approves, then a different Finance user confirms; only the Super Administrator may do both steps. Tests: a Non-Standard change is refused without the approval, allowed with it, and audited.
- [ ] **Already-paid BA/PA on a removed Closed Deal.** Offset the paid Business or Performance Allowance from the leader's future allowances instead of collecting cash. Tests: a removed deal with paid BA/PA leaves an offset that reduces the next allowance.
- [ ] **Same-level price reduction.** Treat a price cut without a level change as a "lower purchasing amount" and trigger the existing clawback. Tests: a same-level reduction raises and recovers the clawback; an ordinary discount that is not a lower purchase amount does not.

## Phase 3: Excel workbook replacement (on hold, waits for the owner's company consultation)

- [ ] Remove all Excel imports from the app later (customer import, receipt-history import, property-sales history import). Exports stay. Database import tables (`ReceiptImportBatch`, `CustomerImportJob`, `CustomerImportRow`, `IgpHistoryBatch`) are dropped only by a separately approved production migration. The Monthly Check loses its `imported_receipts` measure. Rulings R11 (2026-11-12) must be superseded in docs 07, 11, 12, 06, 09 and 14.
- [ ] Bring in old data in two ways: an owner-only Claude loader skill that loads batch by batch and can be repeated and resumed, and a fast staff history-entry screen with one approval per batch.
- [ ] Scope: IST and OST accreditation and VIP sales with their existing card numbers, from January 2025 to the newest row. No old commissions, payouts or allowances. App totals must match the workbooks.
- [ ] Open: how much receipt detail to bring in (every receipt, total paid only, or none).
- [ ] Gaps to weigh then: later IGP receipts and IGP commissions are not built; allowance payout, ledger and payroll; reviews-due list; IST monthly summary; exports for payout list, roster, IGP, clawbacks and allowances; scheduled jobs and reminders; a management dashboard.

## Phase 4: Custom domain (last, separate task)

- [ ] Follow the procedure in `docs/deployment/deployment-record.md` section 3 item 1 for `platform.afhomes.com.ph`. Only the owner can sign in to Hostinger to add the DNS records.
