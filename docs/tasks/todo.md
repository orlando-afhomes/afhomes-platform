# Current implementation tasks

How this file works: it holds the latest implementation plan and only the work that is not finished. When a task is finished it is removed from this file, and when a new plan is approved it is added here. Phases are listed in the order they will be done, and after every addition or removal they are renumbered so the list always starts at Phase 1 with no gaps. Last updated: 2026-12-08 (renumbered; earlier phases are closed and removed).

Rules that apply to every phase (`AGENTS.md`): each phase starts only on the owner's yes. Commit, push, release, production migration, deletion and any cloud change each need the owner's direct command. Check read-only first. Report real results.

## Phase 1: Change Card Level (upgrade and downgrade) — plan approved by Dos on 2026-12-08 (waits for the owner's yes to start)

Why: a customer may move to another card level (Bronze, Silver, Gold) after only the ₱10,000 reservation fee, partway through installments, or when fully paid (spot cash included). The rules already say an upgrade is a new sale with a new number (NUM v6.2 §2, §5, §6; OCT R32, R33, R38; Commission Manual §4.2, §4.4; docs 06 §9.3 and 08 §14.1), but the flow was never built. No database migration is needed: statuses are plain strings and the new links live in `details` JSON.

Owner decisions (2026-12-08):
1. All money paid on the old level, the ₱10,000 fee included, is credited to the new level.
2. Downgrade: money above the new level's price goes to Finance refund review through the existing refund process.
3. No VIP Number issued yet: the level changes on the same contract (no new sale).
4. Commissions follow R32 as written: old DSC/DRI clawed back (held if unpaid); the new sale earns at its own level from zero.
5. The new number uses the standard codes (B1, S1, G1). B2 and S2 stay inactive.
6. Seller or Clerk requests, Administrator approves, a different Finance user confirms. Only the Super Administrator may do both steps.
7. The new card's validity starts on its own Card Claim Date.
8. Unused Stay Points carry over to the new card; the new level's Welcome Gift starts fresh.

Existing pieces to reuse: Terms Amendment (`src/server/services/contracts.ts` `proposeTermsAmendment` L272, `approveTermsAmendment` L323, `confirmTermsAmendment` L334); `applyCommissionTriggerFx`, `vipIssuance`, `issueVipNumberFx` (`src/server/services/commissions.ts` L162, L271, L327); IGP `reissueSale` (`src/server/services/igp.ts` L412) as the precedent for a replacement with moved payments; `changeSaleStatus` with `downgraded` (`src/server/services/sales.ts` L192); `transact` (`src/server/services/common.ts` L32); stay-points ledger `transfer` entries (`src/server/services/stay-points-ledger.ts`); `vipNumberStatus` (`src/modules/contracts/rules.ts` L15).

- [ ] **Step 1, docs first.** Amend doc 05 §13 item 7 (level may change before a number is issued), 06 §9.3 (flow built; a downgrade also gets a new number and "Replaces"), 07 (paid money, fee included, is credited to the new sale), 08 §14.1 (new `upgrade` trigger), 09 (points carry over on a level change). Add a decision-register entry. Note for Legal: the RA says the fee is non-refundable and non-transferable; crediting it is the owner's ruling for the same customer.
- [ ] **Step 2, pure rules with unit tests** (`src/modules/contracts/rules.ts`, `types.ts`; `src/modules/sales/types.ts`). `vipNumberStatus` returns UPGRADED and DOWNGRADED; add `tierChangeDirection()` and `creditTransferSplit(paid, newPrice)` (returns credit and excess). Tests: upgrade, downgrade with excess, exact fit, same level refused.
- [ ] **Step 3, Path A: before a VIP Number exists.** Let the Terms Amendment carry a new `productCode`, only while `contract.vipNumber` is null. On confirm: rebuild the schedule from the new product and plan, re-snapshot `benefits`, `validityYears`, `productConfigVersion`, `paymentCode`, and set `sale.productCode` and `valueCentavos`. Payments stay where they are. A signed reference is required. Excess goes to the existing `financeReviewNote`.
- [ ] **Step 4, Path B: after a VIP Number exists (replacement sale).** New `src/server/services/tier-change.ts` with `requestTierChange` (`contracts.prepare`; inputs: new level, plan, signed RA/Grant reference, reason, closing seller and referrer, default = old sale's), `approveTierChange` (`contracts.approve`), `confirmTierChange` (`finance.verify`, different person). Routes `tier-change`, `tier-change-approve`, `tier-change-confirm` under `src/app/api/v1/contracts/[id]/[action]/route.ts`; matching calls in `src/data/http/repositories.ts`. Confirm runs in one `transact`:
  - create the new contract (finalized, `replacesContractId`) and the new sale;
  - credit transfer: a `PaymentAdjustment` `transfer_out` on the old contract and a verified `Payment` with purpose `credit_transfer` on the new one for min(paid, new price), dated the first open business date; a downgrade's excess stays on the old contract as a Finance refund item;
  - close the old sale as `upgraded` or `downgraded` (reversal adjustment if it was confirmed), run `applyCommissionTriggerFx` with `upgrade` or `downgrade`, set `replacedByContractId`;
  - the new sale then follows the normal path: confirms at 25%, releases DSC/DRI at 40% from the credited money, and gets its number from `issueVipNumberFx` (next monthly sequence) when ready;
  - audits: `SALE_TIER_CHANGE_REQUESTED`, `SALE_TIER_CHANGE_APPROVED`, `SALE_TIER_CHANGE_CONFIRMED`, `VIP_NUMBER_REPLACED`, plus the existing `SALE_DOWNGRADED`, `VIP_NUMBER_ISSUED`, payment and commission events.
- [ ] **Step 5, money and reports.** `netVerifiedCentavos` and payment adjustments handle `transfer_out` and `credit_transfer`; allow a Finance refund on a `downgraded` old contract; check that reports and Closed Deal counts exclude `upgraded` and `downgraded` sales and never count the credited money twice.
- [ ] **Step 6, membership and points** (`src/server/services/membership.ts`, `stay-points-ledger.ts`). Cancel the old membership with the reason "replaced" and void its card; create the new membership when the new contract is fully settled; at activation, move the old card's unused points across as a `transfer` ledger pair; the Welcome Gift starts from the new contract's benefits.
- [ ] **Step 7, admin screens.** "Change Card Level" action and dialog (`src/panels/admin/pages/sales-contract-detail-page.tsx`, `components/contract-dialogs.tsx`, `actions/sales-contract-actions.ts`) with a preview (new price, credit, balance or excess, commission effect); Approve and Confirm buttons; "Replaces" and "Replaced by" links on both contracts; confirmations through `ConfirmDialog`.
- [ ] **Step 8, verification.** Emulator suite `src/server/services/tier-change.test.ts` with four cases: (a) fee only, Path A; (b) mid-installment Bronze to Gold: new number, old UPGRADED, old commissions held or clawed back, new commission released once the credit reaches 40%; (c) fully paid Bronze spot cash to Silver: membership replaced, points carried over; (d) fully paid Gold to Silver: excess goes to refund review and the refund is allowed. Also check the second-approver rule, the duplicate-confirm guard (409) and the month lock. Then `npx tsc --noEmit`, `npx eslint src scripts`, `node scripts/check-architecture.mjs`, targeted vitest, `npm run test:emulators`, `npm run build`, and a browser walkthrough on the test emulators as Clerk, Administrator and Finance (reseed with `npm run db:seed:test` after).
- [ ] **Open, not covered by any company rule** (the plan changes none of these): Business Allowance and Performance Allowance already paid to leaders on a removed Closed Deal; a paid Personal Bonus stays manual (OCT W8); Non-Standard sales changing level; whether a same-level price reduction counts as a "lower purchasing amount" clawback; any fee or time limit on a change. Ask the owner before building anything for these.

## Phase 2: Excel workbook replacement (on hold, waits for the owner's company consultation)

- [ ] Remove all Excel imports from the app later (customer import, receipt-history import, property-sales history import). Exports stay. Database import tables (`ReceiptImportBatch`, `CustomerImportJob`, `CustomerImportRow`, `IgpHistoryBatch`) are dropped only by a separately approved production migration. The Monthly Check loses its `imported_receipts` measure. Rulings R11 (2026-11-12) must be superseded in docs 07, 11, 12, 06, 09 and 14.
- [ ] Bring in old data in two ways: an owner-only Claude loader skill that loads batch by batch and can be repeated and resumed, and a fast staff history-entry screen with one approval per batch.
- [ ] Scope: IST and OST accreditation and VIP sales with their existing card numbers, from January 2025 to the newest row. No old commissions, payouts or allowances. App totals must match the workbooks.
- [ ] Open: how much receipt detail to bring in (every receipt, total paid only, or none).
- [ ] Gaps to weigh then: later IGP receipts and IGP commissions are not built; allowance payout, ledger and payroll; reviews-due list; IST monthly summary; exports for payout list, roster, IGP, clawbacks and allowances; scheduled jobs and reminders; a management dashboard.

## Phase 3: Custom domain (last, separate task)

- [ ] Follow the procedure in `docs/deployment/deployment-record.md` section 3 item 1 for `platform.afhomes.com.ph`. Only the owner can sign in to Hostinger to add the DNS records.
