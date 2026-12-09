# Current implementation tasks

How this file works: it holds the latest implementation plan and only the work that is not finished. When a task is finished it is removed from this file, and when a new plan is approved it is added here. Phases are listed in the order they will be done, and after every addition or removal they are renumbered so the list always starts at Phase 1 with no gaps. Last updated: 2026-12-09 (Phase 1 implemented; Phase 2 partly implemented: customers and audit logs only).

Rules that apply to every phase (`AGENTS.md`): each phase starts only on the owner's yes. Commit, push, release, production migration, deletion and any cloud change each need the owner's direct command. Check read-only first. Report real results.

Plan review (2026-12-08): a read-only review of the Data Cleanup, Change Card Level and Role access plans against the code found 4 high, 7 medium and 1 low issues. Every fix is now part of the phase steps below. The owner decided three of them: Data Cleanup comes before the other new features; approvals on built-in roles are editable with a warning; only the Super Administrator flips Testing mode.

## Phase 1: IST/OST accreditation status and conversion fixes — implemented 2026-12-09; automated checks pass, browser walkthrough pending

Why: the IST/OST review on 2026-12-08 (HEAD `d4f8ba4`) found that registration, approval, expiry, renewal, public verification and OST→IST conversion work. 104 unit tests and 18 Sales Network emulator tests passed. The review also found 2 high, 2 medium and 3 low issues:
- A rights suspension, resignation or termination cannot be recorded, so the doc 03 section 9 sale block never runs.
- "Deactivate" does not turn off login or selling.
- An IST→OST→IST round trip does not restore the seller's own number.
- Conversion number allocation does not retry.
- Ended records can be converted, member status changes have no stale check, and registration approval is not idempotent.

The Phase 1 grill on 2026-12-08 found five more gaps: a lifted suspension lost its dates, a mixed login would be fully locked, a team leader could turn off a login without the account permission, renewal was blocked during a rights suspension, and an ended seller had no return path. The returning-leaver flow is new work, so this phase is larger than the original seven fixes.

Owner decisions (2026-12-08):
1. **Suspend:** the Administrator or Super Administrator sets a rights suspension with a start date and a reason. New sales and sponsoring dated on or after the start date are blocked (OCT R28). Existing sales are untouched. Each suspension keeps its own start and end date, so a sale dated inside an earlier suspension is still blocked after it is lifted.
2. **Lift suspension:** back to Accredited with the same AA number and dates. The lift date must be today or earlier. The seller can sell again from the lift date. A reason is required and the change is audited.
3. **During a suspension** the seller can still log in to view their sales and commissions; only new sales and sponsoring are blocked.
4. **Resign or terminate:** the Administrator or Super Administrator records Resigned or Terminated with an end date and a reason, for IST and OST alike. Sales dated after the end date are blocked, and seller access is off after that date; a login that also carries another active role keeps that office access. A leaver is never renewed; they are accredited again under a new number (doc 03 section 5.2.2). The returning leaver reuses the same login: a new member record and accreditation are created, and the old record stays ended with its team.
5. **Deactivate (one button, effect by role):** a team leader (SVD, SSM, SM) deactivates the member only, which stops selling; the login stays on for viewing. An Administrator deactivates the member and turns off the seller login. If the login also carries another active role, that office access stays. Reactivate is Administrator only and restores both. VIP sales refuse an inactive seller or referrer, the same as IGP already does (`src/server/services/igp.ts` L156).
6. **Round trip:** a seller converted IST→OST→IST (or the reverse) gets back their own earlier number (doc 03 section 7.5). A new number is allocated only when the target number belongs to someone else.
7. **Conversion of an ended seller is blocked.** Only Pending, Accredited or Suspended accreditations convert. A Cancelled, Resigned or Terminated seller is accredited again instead.
8. **Renewal while rights-suspended is allowed.** The suspension stays until lifted, and the accreditation does not expire while suspended. A leaver is still never renewed.
9. **Reason visibility:** the suspension or end reason is visible only to the Administrator or Super Administrator and the audit log. The seller and leaders see the status and dates.
10. **Returning team:** the old closed record keeps its team. The returning member starts fresh under a sponsor, and any team move is a separate audited transfer.

- [x] **Step 1, docs.** Record decisions 1 to 10 in doc 03 (sections 5.2.2, 5.4, 7.5 and 9), doc 01 (Deactivate and login effect by role; account status permission), doc 02 (the old team stays with the closed record), doc 12 (the new suspension, lift and end audit events) and the decision register. Note that the suspension/end reason is visible only to the Administrator or Super Administrator, and renewal is allowed while rights-suspended.
- [x] **Step 2, status actions and suspension periods (High).**
  - In `src/modules/accreditation/transitions.ts`, add `suspend`, `lift_suspension` and `end` (Resigned or Terminated) to the allowed moves:
    - Accredited → Suspended;
    - Suspended → Accredited;
    - Accredited or Suspended → ended (`revoked` with `endDate`).
  - In `src/server/services/accreditation.ts`, add `suspendAccreditation(actor, id, { startDate, reason })`, `liftSuspension(actor, id, { liftDate, reason })` and `endAccreditation(actor, id, { kind: "resigned" | "terminated", endDate, reason })`. Each is Administrator or Super Administrator only, uses the stale-status guard (`expectedPrevious`), changes one field at a time, writes history and audit, and sets the period or `endDate`.
  - Store each suspension as typed `history` entries (`suspended` with the start date, `suspension_lifted` with the lift date) and derive the periods with a pure helper. No schema change: `Accreditation.history` is already `Any`. Keep `suspensionEffectiveDate` for the current open period and clear it on lift. Reject an overlapping suspension and a lift date before its start.
  - `getSellerStanding` (`src/modules/accreditation/eligibility.ts`) must check the sale date against every period, not just the current field. `evaluateSaleParties` (`src/modules/sales/accreditation-standing.ts`) and the sponsor check in `resolveReferralSponsor` use it. Confirm every VIP path calls them: customer review, contract preparation and sale approval. Today only customer review calls `evaluateSaleParties` (`src/modules/customers/review.ts` L30).
  - Routes go under `src/app/api/v1/accreditations/[id]/` with Zod bodies in `src/server/api/schemas.ts`.
  - Allow `renewAccreditation` for a `suspended` record, keeping the suspension period; keep ended records blocked.
- [x] **Step 3, login after the end date (High, decision 4).** In `src/server/auth/actor.ts`, read the current accreditation with the account. If it has an `endDate` before today (Manila), deny login only when the account has no other active non-sales role. A mixed account keeps office access; seller operations stay blocked by the standing and member checks. Read it fresh with the account, so the login turns off on its own the day after the end date without a scheduled job. Pair the end action with a reminder on the member page.
- [x] **Step 4, Deactivate (High, decision 5).**
  - `changeMemberStatus` (`src/server/services/sales-network.ts` L613):
    - A team leader (SVD/SSM/SM) changes the member status only and never the account. Deactivate stops selling; the login stays on.
    - An Administrator or Super Administrator changes the member and the seller login. On Deactivate, deactivate the account only when it has no other active non-sales role; a mixed account stays active, and the member status blocks seller actions. Record the cause on the account status event and check it on Reactivate, so an account deactivated for another reason is not turned on by a member action.
  - Enforce the `sales-network.status` operation and the account status rules in `organization.ts` (doc 01). The server, not a hidden button, is the gate.
  - Add a member-status check (`member.status !== "active"` refuses) to the VIP seller and referrer validation used by customer review, contract preparation and sale approval, matching IGP.
  - Keep the confirm wording role- and account-aware, explaining whether the login will stay on. Update `src/panels/admin/pages/sales-network-member-detail-page.tsx` L217 and `sales-network-members-page.tsx` L152.
- [x] **Step 5, conversion number (Medium, decisions 6 and 7)** in `transferMember` (`src/server/services/sales-network.ts` L452):
  - Refuse conversion when the current accreditation is `cancelled`, `revoked`, or has an `endDate`.
  - When the preferred number is reserved, check `accreditationNumbers` for its owner. If it is this member, restore it: clear `replacedOn` on that row instead of inserting, mark the current number replaced, and rename the reservation row back. Allocate a new number only when another member owns it.
  - Run the allocation through `withAaAllocation` (L728) so a clash with a simultaneous save retries instead of failing.
- [x] **Step 6, returning leaver (Medium, decisions 4, 7 and 10).**
  - Extend `createAccreditedSeller` with a returning-member path (or a small service that reuses it): the old member's current accreditation must be cancelled or ended; create a new member and accreditation with a new AA number; link the old member's existing account to the new member and set the sales role for the new designation; leave the old member, its accreditation and its team as they are. A returning seller with no existing login uses the normal new-seller flow. Skip the duplicate-email and already-linked-account checks for the returning member's own account, and reject any other duplicate.
  - The accredited seller dialog (`src/panels/admin/pages/sales-network-accredited-seller-dialog.tsx`) gets an "Accredit again" mode from an ended or cancelled member page: prefilled person details, a sponsor picker, and the person's own account allowed only in this mode. The old record stays closed with an Ended or Cancelled badge.
  - Audit the new member and accreditation events with both member ids.
  - Tests: new member and number, same login, old record and team unchanged.
- [x] **Step 7, low fixes.**
  - `changeMemberStatus` uses a conditional update on `rowVersion` with the `STALE_MEMBER` marker, like `transferMember` (L519).
  - `approveRegistration` (`src/server/services/registrations.ts` L240) becomes idempotent: if a seller already exists for this application's email, linked from this application, mark the application approved instead of failing with "Email already has account". Remove the `shortcut:` comment once handled.
- [x] **Step 8, admin screens.**
  - On the member detail page (`src/panels/admin/pages/sales-network-member-detail-page.tsx`), add Suspend, Lift suspension and Record resignation/termination actions (Administrator or Super Administrator). Each needs a date, a reason, a confirmation through `ConfirmDialog`, and a status badge with the dates. A suspension start and an end date may be today, earlier, or later; existing sales stay. A lift is today or earlier.
  - Update the accreditation badge for every state: `pending` → Pending, `active` → Accredited, `suspended` → Suspended, `revoked` with a today or future `endDate` → Ending on <date>, `revoked` with a past `endDate` → Ended, `cancelled` → Cancelled. Keep the separate expiry tag. Do not fall back to "Pending" for the new states.
  - The members list filters by accreditation status (Suspended, Ended) as well as member status. The current `status` filter is the member status, so add or rename the accreditation filter.
  - Hide the suspension/end reason from leaders and the seller in both the API projection and the UI; only the Administrator or Super Administrator sees it. The seller dashboard shows status and dates.
  - Add the re-accreditation action on an ended or cancelled member page (Step 6). Allow renewal while suspended (Step 2).
- [ ] **Step 9, verification.**
  - Automated checks passed on 2026-12-09: `npx tsc --noEmit`, `npx eslint src scripts`, `node scripts/check-architecture.mjs`, `npm run build`, 55 targeted unit tests and 26 emulator tests. Browser walkthrough is still pending.
  - Unit tests for the new transitions and standing dates:
    - a sale on the suspension start date is blocked; before it is accepted; inside a past, lifted suspension is blocked; on the lift date is accepted;
    - a sale on the end date is accepted; the day after the end date is blocked;
    - renewal is allowed while suspended; an ended seller's renewal is refused;
    - a mixed-role ended seller keeps login; a sales-only ended seller is denied.
  - Emulator tests in `src/server/services/sales-network.test.ts` and a new accreditation status suite:
    - suspend, lift and end, with history and audit rows and the period list;
    - a suspended seller can log in but cannot be named on a new VIP sale;
    - a sale backdated into a lifted suspension is refused;
    - a seller past the end date: a sales-only login is denied; a mixed-role login is allowed but seller actions are blocked;
    - leader Deactivate stops selling and keeps the login; Administrator Deactivate turns off the seller login; a mixed account keeps office access; Reactivate restores both;
    - IST→OST→IST restores the original number with no extra reservation;
    - converting a cancelled or ended seller is refused;
    - two simultaneous conversions in one month both succeed with different numbers;
    - a stale member status change gets 409;
    - a repeated registration approval ends approved with one seller;
    - a returning leaver gets a new member and number, the same login, and the old record and team stay;
    - a non-Administrator cannot see the suspension/end reason through the API or the UI.
  - Then `npx tsc --noEmit`, `npx eslint src scripts`, `node scripts/check-architecture.mjs`, `npm run test:emulators` and `npm run build`.
  - Browser walkthrough on the test emulators as Administrator, a team leader, a suspended seller, an ended sales-only seller and an ended mixed-role seller (reseed after).

## Phase 2: Super Administrator permanent delete (Data Cleanup) — local build complete 2026-12-09; production migration and external review remain

Why: the platform is still in testing. No real users exist yet, so the production deployment and database also serve as staging. Every test run leaves customers, sales, receipts, members and audit entries that are not real. Dos needs to clean them up from the web app right after testing, instead of writing delete queries in Firebase or the SQL editor. The feature is switched off once real users start. It comes right after the IST/OST fixes because testing the later phases will create more test data.

This changes approved rules. Audit history is append-only today (doc 12 section 6, `AGENTS.md` section 5, and the database trigger `dataconnect/security/audit-append-only.sql`), and doc 12 keeps a ten-year retention schedule. Step 1 records the owner's override. Legal and the Data Protection Officer should know that real financial and audit records can now be erased; tax and privacy retention duties stay with the company.

Owner decisions (2026-12-08):
1. While Testing mode is on (decision 11), the Super Administrator may permanently delete any record, real or test. Only the Super Administrator can do this, and the permission can never be given to another role.
2. Deleting a customer deletes everything linked to it: contracts, sales, receipts and adjustments, commissions and clawbacks, membership, card, Stay Points, and uploaded files. If verified money, an issued VIP Number or paid commission exists, it is still allowed after a strong warning and typing the customer's name. Past reports and payout totals will change.
3. Audit logs may be deleted by any filter: date range, user, module or action.
4. A small delete note is always kept (a new append-only table): who deleted, when, record type, record id, rows removed per table, filter used and reason. It holds no personal data and is never deleted.
5. Record types in scope: customers, audit logs, single receipts or sales, sales network members, and staff with their accounts. Build order: customers and audit first, then the rest.
6. A deleted VIP Number stays used forever and is never reused. `IssuedNumberReservation` rows are never deleted. They have no link to the contract, so they survive its delete.
7. A delete touching a closed month or a paid payout list goes through, and the month is flagged "changed after close" for Finance.
8. Safety: a preview lists every linked record that will go, then the Super Administrator types the name (or `DELETE` for audit filters) to confirm.
9. Deleting a member moves their direct downline up to the deleted member's sponsor. Sales they closed or referred stay, with the seller shown as "Deleted member", and that member's commissions are deleted.
10. Uploaded files of deleted records are deleted from private Storage too.
11. A **Testing mode** switch in the app's Settings turns permanent delete on or off at any time. Only the Super Administrator can flip it (owner confirmed). When it is off, every delete button is hidden and the server refuses every delete. Each switch change is written to the audit log. It is switched off when real users start, and can be switched on again later.
12. Ways to pick data: one record at a time, or bulk-select rows on a list and delete them together. There is no delete by date and no full reset.
13. When a record is deleted, the audit entries about that record are deleted with it, so the log stays clean on its own.
14. The delete buttons appear on the existing pages (lists with bulk tick boxes, and detail pages): Customers, Sales, receipts, Sales Network members, Staff and Audit Logs. They show only to the Super Administrator while Testing mode is on. The delete-note history sits in Settings beside the switch.

This permanent delete is separate from Phase 4's Delete box, which stays a safe archive, cancel or void action.

Progress (2026-12-09): the local build is complete. Docs, schema, delete map, Testing mode, all six record types (customers, receipts, sales, members, staff and audit logs), bulk selection capped at 50, the closed-month Finance flag and the append-only trigger were built and tested on the disposable emulators. The trigger allows only the FK's actor clear when a login is deleted, so past audit rows show "Deleted user"; every other audit update is refused. The normal and test Postgres both have the corrected trigger. Review follow-up (2026-12-09): cleanup now uses the posting month, preflights protected bulk targets, and writes a durable `PurgeJob` before deleting files so an interrupted cleanup resumes and the final `PurgeRecord` carries the real file count. The production migration now covers `PurgeSettings`, `PurgeRecord`, `PurgeJob` and the corrected audit trigger. Remaining: production schema/SQL migration on the owner's command, the full browser walkthrough, and Legal/DPO review of the audit-delete override.

- [x] **Step 1, docs and owner override.** Amend doc 12 (audit no longer append-only for the Super Administrator; delete notes are append-only), doc 01 (Super Administrator-only permanent delete), docs 04, 06, 07, 08 and 02 for the cascade, member and VIP Number effects, and the decision register. The `AGENTS.md` section 5 Audit line changes only with the owner's separate authorization. Flag the Privacy Policy and retention wording for Legal.
- [x] **Step 2, delete map (pure, unit tested).** New `src/modules/data-cleanup/` with one dependency map per record type covering every linked table in `dataconnect/schema/schema.gql` (54 tables) and the delete order, children first.
  - The map also lists the record ids kept inside JSON fields, because the database does not link these: `CommissionPayoutList.entries`, `approvedCommissionIds` and `offsets`; `AllowanceReview`; `Sale.details.commissionRates` and `team`; `Contract.details.genealogy`; and audit `relatedRecordIds`. The purge removes or rewrites those entries.
  - A unit test fails when a new table that links to a covered record is not in the map.
- [x] **Step 3, storage and database lock (local). Production migration still waits for the owner's command.**
  - New append-only table for delete notes (for example `PurgeRecord`).
  - A Testing mode setting: a new single-row settings table like `PublicSecuritySettings`, default off.
  - Change the audit trigger so it still blocks updates but allows deletes. The app allows them only through the cleanup service.
  - The local emulator rebuilds its schema and does not apply `dataconnect/security/audit-append-only.sql`, so emulator tests cannot prove the trigger. Apply the old and the new SQL by hand on the local database and rehearse: an update is refused, a delete through the service passes, and a delete note cannot be changed or deleted.
  - This is a schema and SQL change: local first, and production only on the owner's separate command. Before the first production purge, confirm Cloud SQL backups are on.
- [x] **Step 4, cleanup service** (`src/server/services/data-cleanup.ts`), new operation `data.purge` held only by the Super Administrator and never delegable:
  - every call first checks that Testing mode is on;
  - `preview(type, ids or filter)` takes one id or a bulk list and returns counts per table, JSON references to clean, money involved, VIP Numbers, closed months touched, and files;
  - `purge(...)` checks the typed confirmation, deletes in one `transact` (`src/server/services/common.ts`) in map order, including the audit entries about the deleted records and the JSON references, writes the delete note, and flags closed months;
  - bulk deletes are capped (start at 50 records per run; adjust after timing it on the emulator), because one transaction spans many tables and the hosted SQL Connect limits are not yet known;
  - `setTestingMode(on|off)` is Super Administrator only and writes an audit entry;
  - after the database commit, deletes Storage files and Firebase Auth users with the Admin SDK; any failure is retried and listed on the delete note;
  - duplicate-request protection like the other money routes.
- [x] **Step 5, cases in build order.**
  - (a) Customer with full cascade.
  - (b) Audit logs by filter.
  - (c) A single receipt or sale. Deleting a verified receipt re-runs the existing collection checks (25% confirm, 40% release, fully paid) so the sale and commissions match what is left.
  - (d) A sales network member. Re-parent the downline to the sponsor, set `sellerMember` or `referrerMember` to empty and show "Deleted member", and delete their commissions, clawbacks, accreditation and login. An IGP sale needs a seller (`IgpSale.sellerMember` is required), so a single system "Deleted member" placeholder is used there.
  - (e) Staff. Remove role links and the login; their past audit entries show "Deleted user".
- [x] **Step 6, screens.**
  - Settings gets the Testing mode switch and the delete-note history.
  - The existing pages get a Delete action on detail pages and bulk tick boxes with "Delete selected" on lists: Customers, Sales, receipts, Sales Network members, Staff. These show only to the Super Administrator while Testing mode is on, through `src/data/access-snapshot.ts`.
  - The Audit Logs page gets "Delete by filter".
  - Each delete opens a preview of everything that will go, then a typed confirmation through the shared confirm components (`src/shared/components/modern/`).
- [ ] **Step 7, verification (local evidence recorded; full suite and browser end-to-end deletes remain).** Unit tests for the delete map and the confirmation rules. Emulator suites:
  - a customer with verified money, VIP Number, paid commission, points and files leaves no orphan rows, files or JSON references, and its VIP Number is not reissued;
  - an audit filter deletes exactly the previewed count;
  - a member delete re-parents the downline and keeps the sales;
  - non-Super Administrator roles get 403, including on the Testing mode switch;
  - a wrong typed name is refused;
  - a closed month is flagged;
  - with Testing mode off, every delete returns 403 and no button shows;
  - a bulk delete at the cap matches its preview, and one over the cap is refused;
  - audit entries about deleted records are gone.

  Then the local trigger rehearsal from Step 3, `npx tsc --noEmit`, `npx eslint src scripts`, `node scripts/check-architecture.mjs`, `npm run build`, and a browser walkthrough on the test emulators (reseed after).

  Recorded 2026-12-09: `data-cleanup.test.ts` has 12 passing emulator tests (all cascades, self-delete refusal, bulk at the 50-record cap, over-cap refusal, closed-month flag, actor tombstone). The corrected trigger was applied to 5432 and 5433; a normal audit update is refused, the actor clear and audit delete pass, and `purge_record` update/delete are refused. Browser QA on the normal dev app: the Testing mode switch turned on and off, a sale delete preview listed its children, and a bulk customer preview accepted one ticked row. Both delete buttons are hidden again with Testing mode off. The full emulator suite passed 240 of 240 with none skipped after the test-cleanup fixes; `npx tsc --noEmit`, `npx eslint src scripts`, the architecture check and `npm run build` pass. Still to do: one real end-to-end UI delete on the test emulators, the production migration on the owner's command, and Legal/DPO review.

## Phase 3: Change Card Level (upgrade and downgrade) - implemented locally 2026-12-09; full suite and browser walkthrough remain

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

Existing pieces to reuse:
- Terms Amendment in `src/server/services/contracts.ts`: `proposeTermsAmendment` L272, `approveTermsAmendment` L323, `confirmTermsAmendment` L334.
- In `src/server/services/commissions.ts`: `applyCommissionTriggerFx` L162, `vipIssuance` L271, `issueVipNumberFx` L327.
- IGP `reissueSale` (`src/server/services/igp.ts` L412), the precedent for a replacement with moved payments.
- `changeSaleStatus` with `downgraded` (`src/server/services/sales.ts` L192).
- `ensureMembershipFx` (`src/server/services/membership.ts`).
- `transact` (`src/server/services/common.ts` L32).
- `vipNumberStatus` (`src/modules/contracts/rules.ts` L15).

The Stay Points `transfer` entry is not reused: it is a closure that takes points off a card for good (`transferClosure` in `src/server/services/stay-points-ledger.ts`, doc 09 section 18).

- [x] **Step 1, docs first.** Amend:
  - doc 05 §13 item 7 (level may change before a number is issued);
  - doc 06 §9.3 (flow built; a downgrade also gets a new number and "Replaces");
  - doc 07 (paid money, fee included, is credited to the new sale);
  - doc 08 §14.1 (new `upgrade` trigger);
  - doc 09 (points carry over on a level change through a new carry-in entry; this differs from the card-transfer rule, where unused points are forfeited).

  Add a decision-register entry. Note for Legal: the RA says the fee is non-refundable and non-transferable; crediting it is the owner's ruling for the same customer.
- [x] **Step 2, pure rules with unit tests** (`src/modules/contracts/rules.ts`, `types.ts`; `src/modules/sales/types.ts`). `vipNumberStatus` returns UPGRADED and DOWNGRADED; add `tierChangeDirection()` and `creditTransferSplit(paid, newPrice)` (returns credit and excess). Tests: upgrade, downgrade with excess, exact fit, same level refused.
- [x] **Step 3, Path A: before a VIP Number exists.** Let the Terms Amendment carry a new `productCode`, only while `contract.vipNumber` is null.
  - On confirm: rebuild the schedule from the new product and plan; re-snapshot `benefits`, `validityYears`, `productConfigVersion` and `paymentCode`; set `sale.productCode` and `valueCentavos`.
  - Payments stay where they are. A signed reference is required. Excess goes to the existing `financeReviewNote`.
- [x] **Step 4, Path B: after a VIP Number exists (replacement sale).** New `src/server/services/tier-change.ts` with:
  - `requestTierChange` (`contracts.prepare`; inputs: new level, plan, signed RA/Grant reference, reason, closing seller and referrer, default = old sale's);
  - `approveTierChange` (`contracts.approve`);
  - `confirmTierChange` (`finance.verify`, different person).

  Routes `tier-change`, `tier-change-approve` and `tier-change-confirm` go under `src/app/api/v1/contracts/[id]/[action]/route.ts`, with matching calls in `src/data/http/repositories.ts`. Confirm runs in one `transact`:
  - create the new contract (finalized, `replacesContractId`) and the new sale;
  - credit transfer: a `PaymentAdjustment` `transfer_out` on the old contract and a verified `Payment` with purpose `credit_transfer` on the new one for min(paid, new price), dated the first open business date; a downgrade's excess stays on the old contract as a Finance refund item;
  - close the old sale as `upgraded` or `downgraded` (reversal adjustment if it was confirmed), run `applyCommissionTriggerFx` with `upgrade` or `downgrade`, set `replacedByContractId`;
  - finish the new sale in the same transaction. `verifyPayment` does not run for the credited payment, so the confirm step itself calls the same helpers it uses: confirm at 25%, release DSC/DRI at 40%, issue the number through `issueVipNumberFx` (next monthly sequence) when ready, and create the membership through `ensureMembershipFx` when the new contract is fully settled;
  - audits: `SALE_TIER_CHANGE_REQUESTED`, `SALE_TIER_CHANGE_APPROVED`, `SALE_TIER_CHANGE_CONFIRMED` and `VIP_NUMBER_REPLACED`, plus the existing `SALE_DOWNGRADED`, `VIP_NUMBER_ISSUED`, payment and commission events.
- [x] **Step 5, money and reports.**
  - `netVerifiedCentavos` and payment adjustments handle `transfer_out` and `credit_transfer`.
  - Allow a Finance refund on a `downgraded` old contract.
  - The new values (`transfer_out` and `credit_transfer`, the `upgrade` trigger, the `upgraded` status) are plain strings checked in many places. `PaymentAdjustment.kind` today allows only `reversal | refund`. Grep every check of payment purpose, adjustment kind, sale status and clawback trigger across services, reports, the Monthly Check and reconciliation, and update each one.
  - Add tests proving that reports and Closed Deal counts exclude `upgraded` and `downgraded` sales and never drop or double-count the credited money.
- [x] **Step 6, membership and points** (`src/server/services/membership.ts`, `stay-points-ledger.ts`, `src/modules/stay-points/engine.ts`).
  - Cancel the old membership with the reason "replaced" and void its card.
  - At the new card's activation, close the old card's unused points (the existing closure entry) and add a new carry-in entry with the same points on the new membership. Teach `computePointsLedger` in the engine to count carry-in points as available.
  - The Welcome Gift starts from the new contract's benefits.
- [x] **Step 7, admin screens** (`src/panels/admin/pages/sales-contract-detail-page.tsx`, `components/contract-dialogs.tsx`, `actions/sales-contract-actions.ts`).
  - A "Change Card Level" action and dialog with a preview: new price, credit, balance or excess, commission effect.
  - Approve and Confirm buttons, and "Replaces" and "Replaced by" links on both contracts.
  - Confirmations through `ConfirmDialog`.
- [ ] **Step 8, verification (targeted tests and build pass; full suite and browser walkthrough remain).** Emulator suite `src/server/services/tier-change.test.ts` with four cases:
  - (a) fee only, Path A;
  - (b) mid-installment Bronze to Gold: new number, old UPGRADED, old commissions held or clawed back, new commission released once the credit reaches 40%;
  - (c) fully paid Bronze spot cash to Silver: the new membership is created by the confirm step, the old card is voided, and the carry-in points are available on the new card;
  - (d) fully paid Gold to Silver: excess goes to refund review and the refund is allowed.

  Also check the second-approver rule, the duplicate-confirm guard (409), the month lock, and the report and Closed Deal tests from Step 5. Then `npx tsc --noEmit`, `npx eslint src scripts`, `node scripts/check-architecture.mjs`, targeted vitest, `npm run test:emulators`, `npm run build`, and a browser walkthrough on the test emulators as Clerk, Administrator and Finance (reseed with `npm run db:seed:test` after).

  Recorded 2026-12-09: the six `tier-change.test.ts` emulator cases pass; `npx tsc --noEmit`, `npx eslint src scripts`, the architecture check and `npm run build` pass; 82 targeted unit tests pass. The full emulator suite passed 240 of 240 with none skipped after the shared-test-data fixes. Browser QA opened the Change Card Level dialog on a draft contract; the full Clerk/Administrator/Finance walkthrough remains. Two plan wordings differ from the built flow and need owner confirmation: (1) credited old-level money satisfies the replacement's initial payment, so the new number issues at confirmation; (2) the fully paid Bronze→Silver replacement is not fully settled after the credit, so its membership is created when the balance is paid. The owner should confirm the initial-payment interpretation.
- [ ] **Open, not covered by any company rule** (the plan changes none of these):
  - Business Allowance and Performance Allowance already paid to leaders on a removed Closed Deal;
  - a paid Personal Bonus stays manual (OCT W8);
  - Non-Standard sales changing level;
  - whether a same-level price reduction counts as a "lower purchasing amount" clawback;
  - any fee or time limit on a change.

  Ask the owner before building anything for these.

## Phase 4: Role access by action (View, Create, Edit, Delete) — approved by the owner and being built 2026-12-09 (large phase; action map at `docs/implementation/role-action-map.md`)

Why: today a role either sees a module or not (module grant), and actions come from fixed system-role grants (`AdminOperation` in `src/modules/identity/permissions.ts`). Dos wants each role set per module: some roles may only view, some may view, create and edit but not delete, some may do everything, and some may not see a page at all.

Owner decisions (2026-12-08):
1. Four boxes per module: **View, Create, Edit (update), Delete**. No View means the page and its menu entry are hidden. Create, Edit and Delete need View.
2. Every role gets the grid, built-in roles included (Administrator, HR, Finance, Clerk, SVD, SSM, SM, OST) and department roles.
3. Delete never erases a record. It allows the module's safe removal action only: archive, cancel, void or deactivate, as the business rules allow. Audit has no Delete box. (The Super Administrator's permanent delete is separate, in Phase 2.)
4. Approvals stay separate special permissions, as with Payout Early: approve, verify, confirm, pay, payout, clawback, refund, write-off, sign-off. Edit never means Approve. On built-in roles these approvals are editable checkboxes too. The form warns when unticking one would leave a rule-required approval (for example receipt verification or contract approval) with no active holder (owner decision).
5. Starting access keeps today's access: each role's boxes are ticked to match what it can do now, so nothing changes on day one.
6. Super Administrator always has full access, and its role is locked from editing.
7. The Super Administrator may edit every other role. The Administrator may edit roles except Super Administrator and Administrator. Nobody can give access they do not hold.

Kept as they are: record scope (own, team, downline for sellers; `sales.viewOwn`, `sales.viewTeam` and the like), the active staff, role and department chain (`departmentRoleConfersAccess`), and server checks as the real gate (hiding a button is never enough).

- [x] **Step 1, docs and the action map.** Amend doc 01 (roles), `docs/development/permission-matrix.md` and the decision register.
  - For each module, write down which screen actions are View, Create, Edit and Delete, and what Delete does there. Examples: Customers Delete = archive a draft only; Sales Delete = cancel through the cancellation rules; Finance receipts Delete = void through reversal; Audit has no Create, Edit or Delete.
  - List every existing `AdminOperation` as either a CRUD action or a special permission, and mark which special permissions are rule-required (they need at least one active holder).
  - The owner reviews this map before Step 2.
- [x] **Step 2, access model (pure, unit tested)** in `src/modules/identity/permissions.ts`.
  - Grant ids `crud:<module>:view|create|edit|delete` and `hasModuleAction(identity, module, action)`.
  - View is implied by any other box. Super Administrator is always true.
  - Defaults per built-in role come from today's `ROLE_MODULE_GRANTS` and operation grants (decision 5).
  - Keep `isModuleGranted` working as "has View" so current callers keep working.
- [x] **Step 3, storage and loading.**
  - Department roles keep using `DepartmentRole.moduleIds` with the new `crud:` ids (no migration).
  - Built-in role settings need a small new table (for example `SystemRoleAccess`: role key, grants, version, updated by and at). This is a schema change: local emulator first, and the production migration only on the owner's separate command.
  - Load saved built-in role settings in the same actor query that already loads department-role grants (`src/server/auth/actor.ts`). With no saved row, a built-in role uses its code defaults. A change takes effect on the user's next request.
- [x] **Step 4, server checks.**
  - Add `requireModuleAction(actor, module, action)` beside `requireOperation` in `src/server/auth/authorize.ts`.
  - Go through the route handlers and services that check access today (about 22 files). Put the matching action check on each create, edit and delete path; list routes check View. Special permissions stay on `requireOperation`.
  - Editing role access writes audit events (old and new boxes) and follows decision 7 through `assertCanDelegate` in `src/server/auth/guards.ts`.
  - The server refuses to save when the change would leave a rule-required approval with no active holder, unless the editor confirms the warning.
- [x] **Step 5, role form.** In `src/panels/admin/pages/role-dialogs.tsx`, plus a built-in roles screen under Organization, Roles:
  - a grid with modules down the side by group (`MODULE_CATALOG`) and View, Create, Edit, Delete across;
  - the special permissions section below it, with the no-holder warning from decision 4;
  - Super Administrator shown locked;
  - boxes the editor does not hold are disabled;
  - unsaved changes prompt through `ConfirmDialog`.
- [x] **Step 6, screens follow the boxes.** Navigation and every Add, Edit and Delete/Archive/Cancel button read `hasModuleAction` through the existing shared access layer: `src/data/access-snapshot.ts` and `src/panels/admin/navigation.ts`, not a new hook. The three Sales Network pages that check grants directly move onto it too. Each page keeps honest empty and no-access states.
- [ ] **Step 7, verification (targeted suites, build and lint pass; full emulator suite and browser walkthrough running/remaining).**
  - Unit tests for the access model and defaults: each built-in role's defaults equal today's access.
  - Server tests:
    - a role with View only gets 403 on create, edit and delete for every module;
    - Delete never hard-deletes;
    - the Administrator cannot edit Super Administrator or Administrator;
    - nobody can grant what they lack;
    - a changed built-in role takes effect on the next request;
    - unticking the last holder of a rule-required approval is warned;
    - audit rows are written.
  - Then emulator suites, `npx tsc --noEmit`, `npx eslint src scripts`, `node scripts/check-architecture.mjs`, `npm run build`, and a browser walkthrough with a View-only role, a no-Delete role and a full role (reseed after).

  Recorded 2026-12-09: the access model, `SystemRoleAccess` schema, actor loading, server checks, built-in role grid and screen gates are built. `npx tsc --noEmit`, `npx eslint src scripts`, the architecture check (923 files) and `npm run build` pass; 71 targeted access/role/navigation tests pass. The full emulator suite passed 240 of 240 with none skipped after the shared-test-data fixes. Browser QA opened the Administrator built-in role grid (modules and special permissions) and the Phase 3 Change Card Level dialog on a draft contract. One day-one visible consequence: the Administrator's Finance View box now shows the Finance tabs, per the approved map. Review follow-up (2026-12-09): saves are serialized with a shared `RoleAccessVersion` row and version-conditioned writes, Departments actions use the module boxes, and every dialog dismissal asks before discarding. The production migration now also covers `RoleAccessVersion`. The full View-only/no-Delete browser walkthrough remains.
- [ ] **Open:** the exact per-module meaning of Delete is settled in Step 1 with the owner. HR may not edit role access (today HR has no Roles module); this stays unless the owner says otherwise.

## Phase 5: Excel workbook replacement (on hold, waits for the owner's company consultation)

- [ ] Remove all Excel imports from the app later (customer import, receipt-history import, property-sales history import). Exports stay. Database import tables (`ReceiptImportBatch`, `CustomerImportJob`, `CustomerImportRow`, `IgpHistoryBatch`) are dropped only by a separately approved production migration. The Monthly Check loses its `imported_receipts` measure. Rulings R11 (2026-11-12) must be superseded in docs 07, 11, 12, 06, 09 and 14.
- [ ] Bring in old data in two ways: an owner-only Claude loader skill that loads batch by batch and can be repeated and resumed, and a fast staff history-entry screen with one approval per batch.
- [ ] Scope: IST and OST accreditation and VIP sales with their existing card numbers, from January 2025 to the newest row. No old commissions, payouts or allowances. App totals must match the workbooks.
- [ ] Open: how much receipt detail to bring in (every receipt, total paid only, or none).
- [ ] Gaps to weigh then: later IGP receipts and IGP commissions are not built; allowance payout, ledger and payroll; reviews-due list; IST monthly summary; exports for payout list, roster, IGP, clawbacks and allowances; scheduled jobs and reminders; a management dashboard.

## Phase 6: Custom domain (last, separate task)

- [ ] Follow the procedure in `docs/deployment/deployment-record.md` section 3 item 1 for `platform.afhomes.com.ph`. Only the owner can sign in to Hostinger to add the DNS records.
