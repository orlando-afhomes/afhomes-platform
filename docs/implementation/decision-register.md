# Decisions and Gaps

Source: Workflow Atlas `2026-11-12.3` (`develop @ b784e30`). The atlas now shows G01 to G12 as Decided, except G09 (Pending the signed IST addendum). The register below and the round results state the current owner rulings (R1 to R13, 2026-11-12). Each feature still needs explicit owner authorization before it is built.

Related list: `AGENTS.md` section 5 "Unresolved decisions" covers the same ground from the business-rule side (Gold price, RA numbering, claim versus activation date, module-level permissions, and so on). The two lists overlap and neither replaces the other.

## Decision basis (owner, 2026-11-12)

- When a company workbook source and a platform rule document disagree, the workbook (the live manual process) wins by default. Exceptions where the stricter rule wins: signed contracts, privacy, legal and Finance control rules. Dated owner rulings outrank both.
- The company sources are in the owner's `AFHomes Document\Business Rules` folder, which is not in the repo. The current set is defined by `MASTER_FILE_REGISTER-issue29-2026-11-07`. Atlas abbreviations map as follows:
  - NUM: `AFhomes_VIP_numbering_guidelines-v6.2`.
  - AUG: Ruling Addendum 2026-08-20.
  - OCT: Ruling Addendum Issue 3 (24 Sep, revised 4 Oct; R27 to R40, I1 to I12).
  - OPS: Commission System User Manual v2.3.
  - ROLL: Rollout Guide v1.4.
  - REG: Master File Register.
  - GRANT: the signed VIP Grant contracts.
- AUG and OCT count as approved company practice. The IST Commission and Clawback Addendum was approved by the company president (2026-12-08, see below) and is applied for each IST only after that IST's signing date is recorded.
- Decisions are made in domain rounds (R1 to R13). Each answer is written directly into the affected business-rule document as a dated owner amendment.

## Round results

- **R1, cleanup and contracts (2026-11-12): Decided.** Recorded in doc 05 items 13 to 16 and §10.2, with matching edits in docs 06, 07, 08 and 09.
  - Silver is Php 240,000 under the updated contract.
  - Move A and Move B take effect on 2026-11-09.
  - Non-Standard policy: only price and schedule may differ; the Super Administrator approves, then Finance confirms; there is no price floor; commission is based on the actual TCP.
  - The stale Move B1/B2 and Move written-approval text was corrected.
- **R2, numbering and identity (2026-11-12): Decided (closes G05).** Recorded in doc 06 (sections 1 to 9 and 16 to 20 rewritten, amendment items 4 to 8), with matching edits in docs 04, 05, 07 and 09.
  - NUM v6.2 is adopted: one VIP Number for the Reservation Agreement, the Grant and the card. It is issued when the signed Reservation Agreement is recorded and uses a monthly sequence.
  - Validity starts on the Card Claim Date under the signed Grant. **Amended 2026-12-13 by the owner:** validity now starts on the Membership Activation Date so Valid Until is set at activation; the Card Claim Date still anchors the Stay Points schedule (doc 06 §4.3). This departs from the signed Grant wording; Legal should confirm.
  - The NUM upgrade rule is adopted and will be built later.
  - Numbers are never reused.
  - Left for R10: the Stay Points cycle anchor in doc 09 (activation date versus the Grant's Points Activation Date).
- **R3, network and accreditation (2026-11-12): Decided (closes G02 and G04; U05 Acting SM removed from scope by A5).** Recorded in docs 02 and 03 (owner amendments).
  - An expired seller can still log in, sell, refer and sponsor, with a reminder. The public check shows them as Expired.
  - A suspended, resigned or terminated seller cannot take new sales or sponsor.
  - A renewal is recorded in the expiry month or later and gives a new AA number; all history moves to it.
  - The AA sequence is monthly (NUM §8). The owner confirmed this on 2026-11-12.
  - A new seller needs two steps: one user enters, a second approves. Later changes, including renewals and transfers, are made by the Administrator or the Super Administrator (amended by the authority rule below).
  - A vacant seat earns nothing, and its downline counts toward the next active level.
  - No Acting SM (final; owner answer A5, 2026-11-12). A seat is filled only by promotion (doc 02 section 8) or team transfer (doc 02 section 6).
  - Settled in R9: team allowance credit follows the current upline (AUG R23); sale reports keep the original seller and team (doc 02 §6.3).
- **Authority rule (owner, 2026-11-12).** The Administrator can do everything. The Super Administrator has full control with no blocks. Both may approve their own entries, and the audit trail shows it. Finance may also approve its own receipt entries and a payout list it prepared itself (owner answer A3), flagged in the history like receipts. Clerks only enter information. Sellers only view.
- **R4, roles (2026-11-12): Decided.** Recorded in doc 01 and the permission-matrix proposal.
  - Director = Super Administrator; Supervisor = Administrator; a new Clerk job (enters only); Finance unchanged.
  - Sellers view only: SVD, SSM and SM see their own and their team's records; OST sees only its own.
  - Opening a page allows viewing; sensitive actions need separate permissions.
- **R5, customers and the website (2026-11-12): Decided (G01, G03, U01 to U04).** Recorded in docs 03 and 04.
  - The closing seller is credited, plus an optional referrer, who may be a different person.
  - A seller starts a customer draft, the clerk completes it, and the Administrator approves.
  - The public OST application is kept and reviewed by the office.
  - Home gets links to seller login and the seller check.
  - Forgotten passwords are reset by an Administrator.
- **R6, payments (2026-11-12): Decided (G06, U06).** Recorded in doc 07.
  - A clerk enters each receipt with an OR or reference number.
  - Finance, the Administrator or the Super Administrator approves it.
  - Reference numbers are unique across the system.
  - A returned receipt can be fixed and resent.
  - A reversal is a dated reversal with a reason, never a deletion.
- **R7, sales counting (2026-11-12): Decided (G07).** Recorded in docs 13, 07 and 11.
  - A sale counts at 25% collected (Closed Deal), which replaces the D25 rule.
  - Months are closed, and late receipts go into the first open month.
  - A sale with no payment for 90 days is listed; an Administrator marks it Defaulted.
- **R8, commissions (2026-11-12): Decided (G08).** Recorded in doc 08.
  - Each person has set rates (DSC, DRI), frozen on the sale.
  - Only the closing seller and the referrer earn commission per sale.
  - VIP commission is paid 100% at the month-end of the month 40% is collected. The 7-day wait is removed; no company paper contained it.
  - Commission survives the person leaving (OCT R27).
- **R9, allowances and recovery (2026-11-12): Decided (G09, U07, U12).** Recorded in doc 08.
  - The system computes BA, PA and PB. The Excel parallel run is replaced for Leader Payroll only by automated rule tests and the project owner's sign-off before the first real payout (owner decision, 2026-12-13; doc 08 §16.1). The DSC/DRI switch is unchanged (doc 08 §16).
  - Team credit follows the current leader.
  - Clawbacks are recorded as owed. Automatic recovery waits until the IST addendum is signed.
  - When a Defaulted sale is reinstated, the clawback is written off.
- **R10, points (2026-11-12): Decided (G10, U13).** Recorded in doc 09.
  - The signed Grant's Annual Welcome Gift rule applies; Spend-to-Earn is removed.
  - Spending is entered by office staff with a receipt number.
  - A refund delays a tranche that has not been released yet.
  - A waiver can be approved by an Administrator or the Super Administrator.
- **R11, scope and records (2026-11-12): Decided (G11, G12, U08 to U12).** Recorded in docs 11 and 12.
  - There is no public card check.
  - IGP is built together with VIP.
  - Redemption rules are documented in doc 10.
  - Records are kept forever until legal advice.
  - History is imported and run in parallel.
  - The CMS is deferred.
- **R12, Redemption (2026-11-12): Decided (U11).** Recorded in doc 10. The live build stays disabled; the staff prototype was retired on 2026-11-26 (doc 10 amendment).
  - Points pay only for room stays, using weekday or weekend points.
  - The Admin-maintained points-per-night table is fixed per card at its Card Claim Date.
  - Admins keep a holiday calendar.
  - Cancelling in time returns the points.
  - Staff make the bookings.
- **R13, IGP (2026-11-12): Decided (U10).** Recorded in new doc 14.
  - Only AFhomes-channel sales are in scope.
  - Each sale has a 16-character Series Number.
  - The JA&D ID is stored separately.
  - Closed Deal at 10%; commission 40% at 40% collected, the rest at full payment.
  - The documents are tracked as a checklist only.

## Follow-up decisions (2026-11-12)

Recorded in the "Owner rulings amendment (2026-11-12, follow-ups)" section of each named document.

1. No override for AFhomes leaders; per-sale pay goes only to the closing seller (DSC) and referrer (DRI); "Override" is a JA&D pay item only (docs 08, 02).
2. An OST clawback is recorded as owed and collected directly; no automatic deduction without a signed OST agreement (doc 08).
3. A sale counts at 25% once the Admin approves the sale record; contract finalization is tracked separately and not required (docs 13, 07, 05, 08).
4. Only a Super Administrator can create, give or remove the Super Administrator role (doc 01, matrix).
5. Sellers may upload a payment slip photo for their own customer, as proof only (docs 07, 01, 04, matrix).
6. Sellers do not prepare contracts; the Clerk prepares and the Admin approves (docs 05, 04, 01, matrix).
7. Non-Standard: the Admin approves and Finance confirms; only the Super Administrator may do both (doc 05 §10.2, matrix).
8. Imported history receipts are "Approved (imported)"; an Admin signs off each import batch once (docs 07, 11, 12). **Superseded on 2026-12-13: spreadsheet import and batch sign-off are retired.**
9. A Gold supplementary holder's qualifying spend counts toward the yearly minimum (doc 09).
10. A tranche due during a Financial Hold is released when the hold ends, if it still qualifies and the card is valid (doc 09).
11. No redemption before the card is claimed (docs 09, 10).
12. Cancelling a points booking after the cut-off forfeits the points, like a no-show (doc 10).
13. Points plus cash for a stay is allowed; the split is by whole nights, each night paid entirely in points or entirely in money (owner answer A1, doc 10).
14. IGP with a TCP over ₱9M is blocked until a band code is defined (doc 14).
15. A seller without a JA&D accreditation number cannot be salesperson or referrer on an IGP sale (doc 14).
16. IGP refund amounts are decided outside the system; the system records the cancellation, refund amount and date, and any clawback (doc 14).
17. From company rules: stamp date is the later of the triggering receipt's date and the latest counted receipt (OCT O3); a non-Active sale loses its Closed Deal (OCT R33); Year 1 is capped at the first 24 months after full settlement (Grant §I-B(d)(i)); Clerk-entered resort bills are approved like receipts (docs 13, 09).
18. Points bookings are made by staff with the Bookings permission, without a separate approval; all audited; Admins can cancel or correct (docs 10, 12, matrix).
19. The first redemption is the first stay where points are actually used at check-in (docs 09, 10).
20. After an approved card transfer the old holder's unused points are forfeited; the new holder gets only future tranches (docs 09, 10).
21. On the cardholder's death, the heirs request a written transfer approved by management; the same rules apply (docs 09, 10).
22. A returned public OST applicant corrects the same application through a private link; the office sees the history (doc 03).
23. The Admin can approve a seller-started customer, send it back to the Clerk with a reason, or reject it with a reason; nothing is deleted (doc 04).
24. HR creates, activates and reactivates office staff accounts, cannot give Admin or Super Admin roles and cannot manage seller accounts (doc 01, matrix D3; owner answer A4).
25. Finance views all reports, view only (doc 01, matrix D5).
26. Website content editing is deferred (matrix D8; R11).
27. IGP property details: project name, unit or lot number, Property Owner name, TCP and payment plan (doc 14).
28. IGP cancel and reissue moves payments to the new number, recalculates commission on the new TCP, and keeps the old number as Replaced (doc 14).
29. IGP buyer VIP grant benefits are not defined in any company paper; listed as outstanding (doc 14).
30. This summary and the still-open list below.

### Alignment follow-ups (2026-11-12)

- Require the actual closing seller at approval. A blank draft may omit it.
- When one person is both closing seller and referrer, a Clerk records a short reference to an existing dated referral. The approving Administrator or Super Administrator verifies it before referral commission can attach.
- Pause VIP Number issuance when an applicable approved rate is missing. Explicit approved zero is a rate.
- Allow a provisional first-stay room hold under venue rules. Confirm points at successful check-in; cancelled or failed check-in does not set the Points Activation Date. Live Redemption stays disabled; the staff prototype was retired on 2026-11-26.
- Plan the approved AFhomes-channel IGP sales flow and track grant paperwork. Grant terms gate IGP VIP memberships and benefits.

### Payout day decisions (2026-11-12)

The owner answered these directly on 2026-11-12. Recorded in the "Owner rulings amendment (2026-11-12, payout day)" section of doc 08.

- **D-A, payout day.** A VIP commission payout may be recorded from the first day of the month after the month in which net verified collections first reached 40%. Doc 08 says the release is paid in that month's month-end payout, made after the month is closed. Until a month-close feature exists, the start of the next calendar month stands in for month close. The 7-day wait is removed from the code.
- **D-B, which date sets the month (historical interim decision).** The verification date was previously used in code. The counted receipt date in doc 13 is now reconciled in the prototype. See the 2026-11-23 entry below.

### Owner answers to the audit questions (2026-11-12)

The owner answered the questions raised by the documentation audit on 2026-11-12.

- **A1, points plus cash stay.** Split by whole nights: each night is paid all in points or all in money. The live redemption build stays disabled; the staff prototype was retired on 2026-11-26 (docs 10, 09).
- **A2, Customer ID.** Keep Customer ID `YYYY-NNNN`, assigned at submit. It identifies the person only and is never the Reservation Agreement, Grant or card number (the VIP Number) (doc 04).
- **A3, payout list approval.** Finance, the Administrator or the Super Administrator may approve a payout list they prepared themselves; it is flagged in the history like receipts (docs 08, 12).
- **A4, HR and accounts.** HR may activate and reactivate office staff accounts, never Administrator or Super Administrator accounts and never seller accounts. The app code already does this (doc 01, matrix).
- **A5, Acting leader.** Final: there is no Acting or temporary leader, ever. The vacant seat rule stays. A seat is filled only by promotion (doc 02 section 8) or team transfer (doc 02 section 6) by the Administrator or Super Administrator. U05 is removed from scope (doc 02).
- **A6, renewal and account status.** Renewal is allowed while the login is Suspended or Deactivated; the login stays off until turned on. "Deactivated" is an account status, not resigned or terminated. Leavers are never renewed; a returning leaver gets a new AA number (doc 03).
- **A7a, card transfer and bookings.** When a card transfer takes effect, the former holder's future points bookings are cancelled. Staff inform the holder before the transfer is finalized (docs 10, 09).
- **A7b, Year 1 condition at first redemption.** If the Year 1 condition is not met at first redemption, follow the signed Grant: tranche 1 is not released and not carried over. A late-entered bill dated within the period still counts. A waiver is possible (docs 09, 10).
- **A8, My Sales.** My Sales lists sales where the member is the closing seller. A separate "Referred by me" list shows sales where the member is the referrer; these are never added to My Sales totals. The app code already does this (doc 13).

### Promo Points ruling (2026-11-13)

- **P1, separate Promo Points wallet.** Promo Points are separate from the Annual Welcome Gift (Grant Stay Points). They are earned only under admin-defined promos and never add to, change or convert into Grant points. Grant rules in docs 09 and 10 are unchanged (docs 09, 10).
- **P2, promo setup.** An Administrator or the Super Administrator defines each promo: name, start and end dates (Asia/Manila business dates), earn outlets, earn rate (pesos spent per 1 point), redeem outlets, and an optional points expiry date.
- **P3, earning.** Points are earned on Finance-approved resort bills at the promo's earn outlets, dated inside the promo dates. Whole points, rounded down. One bill earns once.
- **P4, refunds.** A refund reverses only that bill's earned promo points. It never touches Grant points or Qualifying Spend rules beyond doc 09.
- **P5, uses.** Staff record each use at a redeem outlet. A use can be voided with a reason; entries are never deleted.
- **P6, no cash value.** Promo Points have no cash value and are never cashed out. They never count toward Grant qualifying spend changes and never add Grant points.

### Admin interface rulings (2026-11-15)

These rulings change presentation and navigation only. Business rules, permissions, repository contracts and data are unchanged.

- **UI1, one page per area, with tabs.** The sidebar becomes a short flat list of areas. Related pages become tabs on one area page. Old links still open the right tab. Each person sees only the tabs they are allowed to use, under the same rules as before.
- **UI2, sample-data notices removed.** Sentences such as "Sample table. Replace with the approved table." and the "Sample" badges and labels are removed from the screens. This overrides the earlier "clearly marked sample" wording. The `sample` flags stay in the data.
- **UI3, at most 5 table columns.** A table shows at most 5 data columns plus the row menu. Each column holds one value. Everything else moves to "View full details".
- **UI4, same brand colors and fonts.** Only layout, spacing, hierarchy and clutter change. The design tokens in `src/theme/tokens.css` stay as they are.
- **UI5, button colors by purpose.** The main action is dark green. Approve, Confirm and Verify are green. Reject, Cancel (a record), Delete and Decline are red. Send back, Return, Adjust, Correct and Hold are amber. Export, Download, Print and View records are blue. Cancel and Close inside pop-ups are neutral white. The colors are built from the existing tokens; the tokens do not change.
- **UI6, tables.** Links in tables are not underlined, and row menus have no "View full details" item: the whole row opens the record. A full details page shows its action buttons once, in the page header; the row "..." menu appears only on table rows. An empty value shows an em dash. Each column holds one value, and a details view shows every value of the row. This refines UI3, where the extra values moved to "View full details".
- **UI7, page actions at the heading.** The action buttons of a page sit at the right of the page heading, not under the tabs.
- **UI8, plain wording for staff.** Screens show no "version" labels and no technical IDs. The points table is shown as "From <date>", a venue that is not yet open is shown as "Coming soon", and reports use a From and To date range instead of a preset.
- **UI9, VIP tier levels and product details.** An Administrator manages the VIP tier levels (add, rename, set the colour, retire); a level is never deleted while it is used. Each VIP product has an optional image and description. A new product code must be one letter and one digit and may not be a reserved or historical code. The code segment of the VIP Number is not changed (doc 05 §3 and §4.1).
- **UI10, IGP JA&D number and property catalog.** Staff type the JA&D number in a guided form: JAI or JAO, then YYMM from the approval date, then 4 digits from the JA&D paper. The platform never invents it. An Administrator manages the IGP projects and units, and the property owner is set on the unit. A sale keeps a copy of the project, unit and owner names. A unit change on an issued sale still means cancel and reissue (doc 14 §5.3).

### Simpler staff workflows (2026-11-16)

The owner asked for fewer steps and clicks (keep it simple). Every business event is still recorded and audited; only the clicks change.

- **UI11, one row action shows as a button.** When a table row has exactly one action, that action is a direct button in the row instead of a "..." menu. Rows with two or more actions keep the menu.
- **UI12, confirmations only for risky actions.** An "Are you sure?" pop-up stays for one-way, money-out, cancel, delete, reject and close-month actions. Routine actions run at once: Verify receipt and Activate membership have no pop-up (a mistaken verification is fixed with the audited Reverse).
- **UI13, customer to contract in one pass.** Submitting a new customer also submits the contract; staff do not reopen the contract to submit it. Due dates are not typed; they follow the reservation date. Customer acceptance is asked once. New applications default to Standard (S). The success pop-up is replaced by a short message (doc 05 items 26 to 29).
- **UI14, receipts.** Finance "Payment history" and "Verification" are one "Receipts" tab with a Show filter (All, Waiting, Exceptions). The tab opens on All unless its link specifies a filter. "Start review" is no longer offered. The receipt form pre-fills the purpose and amount of the next unpaid line and today's date (doc 07 follow-up items 4 and 5). The Administrator dashboard shows the receipts waiting for approval.
- **UI15, fewer daily tabs.** The "VIP Products" menu is renamed "Settings" and also holds the setup tabs Points table, Holidays, Venues, Lists, Historical import and IGP projects. The Scheme guide moves to Sales. Finance "Holds" becomes the "On financial hold" option of the Collections filter. Permissions of every moved tab are unchanged, and old links redirect.
- **UI16, Clerk to-do dashboard.** The Clerk sees a small to-do list (returned receipts, contracts and customers to finish or fix) instead of an empty dashboard.
- **UI17, Approve deal.** One "Approve deal" Administrator action replaces four approvals: customer, sale, signed Reservation Agreement (VIP Number) and finalization. Each step is still recorded and audited on its own, and a held contract is finalized by running it again (doc 05 items 30 and 31; doc 04 item 24; doc 06 item 10; doc 12, 2026-11-16).
- **UI18, month-end payouts in bulk.** Closing a month prepares the payout list automatically. After the list is approved, payouts are recorded and confirmed for all ready commissions at once, each still audited (doc 08, 2026-11-16). The Payouts tab joins the Commissions tab.
- **Open for the owner:** the Clerk no longer sees the Commissions area (its only task there, preparing the list, is now automatic); there is no Hold action to leave one commission out of a bulk payout.

### Plain screen words (2026-11-16)

- **UI19, plain words on every screen.** The owner asked that no screen use hard words. Screens now use plain words; the business-rule documents keep their official terms. Company words stay in brackets where staff know them, for example "Property Sales (IGP)". Only labels changed: routes, `?tab=` keys, stored values, audit codes and rules are the same.

| Screen word now | Official term in the documents |
|---|---|
| Property Sales (IGP), Property Projects (IGP) | IGP sales, IGP projects (doc 14) |
| Payment Plan Guide, Payment Plans, Payment plan | Scheme Guide, Payment Schemes (docs 05, 07) |
| Card Levels, Card level | Tier levels (doc 05 item 21) |
| Points per Night | Points table (doc 10) |
| Programs, IDs & Banks | Lists |
| Import Old Records | Historical import (doc 11 §26) |
| Close the Month | Month-end close (doc 13) |
| Compare with Spreadsheet, difference, Confirm | Reconciliation, variance, sign-off |
| Commission Paybacks, Payback, Not collected | Clawback recovery, clawback, written off (doc 08) |
| Leader Allowances; Basic Allowance, Performance Allowance, Performance Bonus | Allowances; BA, PA, PB (doc 08) |
| Confirm Paid Out, Payment sent | Disbursement (doc 08) |
| Ready-to-Pay Date | Release date (doc 08) |
| Confirmed Sale; When a Sale Counts; minimum paid | Closed Deal; Sale Counting Rule; threshold (docs 07, 13, 14) |
| Ready to Activate | Activation queue (doc 09) |
| Gift Exceptions, Gift Exception | Compassionate Waiver (doc 09 §14) |
| yearly gift, Given, Lost, Spending that counts | Tranche, released, forfeited, Qualifying Spend (doc 09) |
| Card Points | Cardholder points (doc 10) |
| Team Tree, Team below, Leaders above, Position | Genealogy, downline, upline, designation (doc 02) |
| Internal Seller (IST), Outsourced Seller (OST), Seller Applications | IST, OST, OST registrations (doc 03) |
| Accreditation Number | AA number (doc 03) |
| Stopped Paying | Defaulted (doc 13) |
| Undo, Undo or Refund Payment | Reversal (doc 07) |
| Payment Hold | Financial Hold (docs 07, 09) |
| Cancelled, Payments Kept; Amount the company keeps | Cancelled with forfeiture (doc 07) |
| Contract type | Contract classification (doc 05) |
| Extra cardholder | Supplementary cardholder (doc 09) |

Kept as official names: VIP Number, Reservation Agreement, Grant, Series Number, OR number, Accreditation, JA&D, Standard / Non-Standard, Welcome Gift, Resort Bills, Promo Points, Payout List, Collections, Cardholder, Special Arrangement.

### Non-Standard approval (2026-11-16)

- **UI20, Non-Standard terms and approval.** Staff choosing Contract type Non-Standard enter the total price, the number of monthly payments (1 to 12; amended by the owner on 2026-11-24) and a reason, next to the normal terms. The schedule is the plan's reservation fee and then equal monthly payments (the last takes the leftover centavos); the payment code is `T` plus the months. The Administrator approves inside "Approve deal" with the signed-approval reference; Finance then confirms or sends back from the contract page ("Confirm Non-Standard Terms", "Send Back"). The Finance dashboard lists "Non-Standard Terms to Confirm", linking to Collections filtered to them. A send-back clears both approvals (doc 05 item 32).
- **Known limit:** commission amounts must be exact centavos (no approved rounding, D14), so a Non-Standard price whose commission does not divide exactly is refused when the VIP Number is issued. A rounding rule from the owner would remove this limit.

### Late bill and Non-Activated tranche (2026-11-19)

- **GATE-1, late bill versus Non-Activated.** A tranche not released at its due date is not finally closed. A bill dated inside that tranche's measurement period but approved after the due date still counts; if it completes the tier minimum, the tranche is released on the approval date (doc 09 section 12 item 5). It closes for good only at the end of the Validity Period or on an approved card transfer, except through a waiver (doc 09 section 19 item 2, amended 2026-11-19). The engine already behaved this way (`src/modules/stay-points/engine.ts`; the late-bill case is in `src/modules/stay-points/engine.test.ts`); the doc 09 glossary, section 19 item 2 and the doc 11 reporting example were corrected, and a regression test now pins the status change.

### Allowance table ratification (2026-11-19)

- **GATE-2, doc 11 versus doc 08.** Doc 11 section 24 listed the SM ₱1,000,000 target and the SVD 2% as invented targets. Verified against the AFhomes Commission System User Manual v2.3 §6.2 Table A and the signed IST SM, SSM and SVD service contracts v2.4 (2026-08-21): the figures are contractual (SM 1%, SSM 3%, SVD 2% PB rates; BA/PA 15,000 / 25,000 / 50,000). Owner ratified the Table A figures as the approved, configurable baseline. Doc 11's example was corrected; doc 08 section 15.4 now records the ratification. The 2% is an SVD PB rate, not a per-sale commission. No code change; `src/modules/commissions/allowances.ts` already uses the ratified values.

### Owner decisions, 2026-11-22 (items that were waiting on others)

The company papers in `Documents\AFHomes Document\Business Rules` were searched first. Where they gave no answer, the owner decided and the rule was built into the prototype. Details and acceptance checks: fixes/05-decisions.md.

- **JA&D grant and band (doc 14):** band digit `0` for a TCP above ₱9M; `SUPERSEDED` means `Replaced`; the Formal VIP Grant carries Bronze from ₱1M, Silver from ₱2M and Gold from ₱4M, editable and frozen at signing.
- **IST Clawback Addendum (doc 08):** the Administrator records each IST's signing date; open paybacks raised on or after it are offset automatically from payouts and then allowances, capped at the amount payable. Others are collected directly. The company president approved the addendum on 2026-12-08, so nothing waits for Legal.
- **Points table, holidays and cut-offs (doc 10):** adopted starting table, calendar to December 2027, and 48 h Hotel and 72 h Resort cut-offs; an Administrator can publish a new dated version.
- **Retention and privacy (doc 12):** working ten-year schedule and a public Privacy Policy at `/privacy`; Legal and the Data Protection Officer may replace them.

### Reconciled 2026-11-23

- **Commission stamping (D-B):** Stage 1 uses the counted receipt date under doc 13 (OCT O3), with late receipts posted to the first open month. Monthly payout-list preparation requires the release month to be closed.

### Owner decisions, 2026-12-01 (Help Center production readiness)

- **Support ticket retention (doc 12):** one year after the last reply, then delete the form response and the email thread. Recorded in the 2026-12-01 amendment to doc 12, `src/modules/audit/retention.ts`, and the public Privacy Policy at `/privacy`.
- **Help Center scope:** Google Forms remains the production intake; an in-app ticketing module is not authorized. Go-live requires the owner setup, `npm run check:help-center`, and the checklist in [Help Center runbook](help-center/runbook.md). Legal and the Data Protection Officer should review the privacy wording before production.

## Firebase Stack Transition

The current [implementation roadmap](02-full-stack/README.md) supersedes the earlier MongoDB/Mongoose, Better Auth, and DigitalOcean/Docker Compose deployment direction. The planned replacements are Firebase Auth, server-only SQL Connect with PostgreSQL, and private Cloud Storage for Firebase. The mock demo may use Vercel. Production uses Firebase App Hosting if verified in staging, with Cloud Run in the same Google project as the fallback.

Build and test in Localhost → Staging → Production order, with an optional early sample-data preview. Release all approved modules together after full staging sign-off. Import approved business records only. Existing business decisions and per-feature authorization requirements continue to govern.

Open **technical** checks are hosted SQL Connect concurrency and rollback, authentication on the chosen runtime, App Hosting qualification, and approved production region, domain, capacity, costs, and recovery settings. The earlier stack's compatibility checks are historical. Trial and approval evidence belongs in the corresponding environment guide.

## Decisions (G01 to G12)

| ID | Title | Status | Journeys | Blocks features |
|---|---|---|---|---|
| G01 | Public route discoverability and OST intake | Decided 2026-11-12 (R5) | J01, J02 | F2.1, F3.8 |
| G02 | Accreditation dates, expiry and seller standing | Decided 2026-11-12 (R3) | J02, J04 | F3.4 |
| G03 | OST preparation, SM handoff and attribution | Decided 2026-11-12 (R5) | J04, J05, J06 | F4.4, F4.5 |
| G04 | Vacant seat and Acting SM delegation | Decided 2026-11-12 (R3; No Acting SM, final, A5) | J04, J12 | F3.5, F3.6, F11.5 |
| G05 | Unified VIP number and card validity | Decided 2026-11-12 (R2) | J06, J10 | F5.6, F9.2, F9.3 |
| G06 | Receipt matching and verification authority | Decided 2026-11-12 (R6) | J05, J06, J07 | F6.3, F6.4 |
| G07 | Sales milestones and adjustments | Decided 2026-11-12 (R7) | J06, J07, J08 | F5.5, F6.6, F7.5 |
| G08 | Commission release, wait and disbursement | Decided 2026-11-12 (R8); code updated: payout from the first day of the next month | J08, J09 | F8.2, F8.4 |
| G09 | Allowances and signed recovery | Decided 2026-11-12 (R9; recovery waits for the signed addendum) | J08, J09, J12 | F7.5, F8.5, F8.6, F11.4 |
| G10 | Contract-specific benefits and points | Decided 2026-11-12 (R10) | J10, J11 | F9.4, F10.3, F10.4 |
| G11 | Reports, Public Customer Lookup and CMS | Decided 2026-11-12 (R11; no public lookup, CMS deferred) | J01, J02, J12 | F2.6, F11.6 |
| G12 | IGP, Redemption and Services scope | Decided 2026-11-12 (R11–R13; IGP in scope, Redemption staff prototype retired 2026-11-26, live build disabled) | J06, J11 | F5.7, F10.5 |

### What each decision asked for (historical, before the 2026-11-12 rulings)

- **G01.** Approve where public links go and what an OST application needs to be submitted. Then add supported discovery paths and real application decision states.
- **G02.** The company workbook rule is that an Expired seller can still sell with a warning, while an effective suspension or departure blocks new sales, and renewal creates a new AA from the actual renewal date (OCT R28, R37 to R40, NUM section 8). The web prototype applies P03 helpers, and different login, verify and sales paths need separate treatment. Resolve the action-specific meaning and the date and alias compatibility.
- **G03.** The documented same-OST rule in P04 section 7.8 differs from the two UI selectors. Compare a separate OST referral lead with a role-scoped customer draft. If a referral lead is approved, keep authorized Staff and IST creation and authorized finalization as they are. DRI mapping is separate.
- **G04.** Model an effective-dated vacancy with no seat earnings and the applicable roll-up (AUG R1, R23, R25, OCT I1 to I4). If an Acting SM is wanted, it needs a named approver, authority, duration, pay treatment, audit trail and handback.
- **G05.** The company numbering guideline uses one VIP number across RA, Grant and Card, and its sections 2 and 6 differ on the trigger wording. The prototype has a separate RA and an activation-based Card ID with activation-based validity. Preserve historical identifiers and signed validity terms. Approve the issuance trigger and namespace before any new real numbers.
- **G06.** Decide what Supervisor and Finance each attest, the required payment per scheme, duplicate scope and which receipts count. Add the correction and resubmit control (U06). Keep human verification. Record the effective Move date and signed templates.
- **G07.** Closed Deal, the 40% stage and 100% settlement are distinct measures. Decide whether to keep all of them, derive them from one verified ledger, and show linked reversals. Confirm period and scope rules. Late admission, default and cure are Director decisions in the workbook.
- **G08.** Approve release policy by product and effective date. Compare the workbook's separate stages (DSC and DRI rates, monthly release) with the platform's release wait. Route a post-initiation adjustment to Finance review without hiding a recorded disbursement. Missing-date payout recording is already blocked in the working copy.
- **G09.** Leader Payroll calculation review for allowances (BA, PA, PB) was authorized and built locally on 2026-12-13. Live use still needs the owner's calculation sign-off and a separate deployment command. Actual offsets or retroactive application need the applicable signed authority.
- **G10.** Preserve signed entitlements. Document prospective Spend-to-Earn. Approve the resort evidence source, cap restoration, refund treatment, rounded amounts and exceptional servicing.
- **G11.** A read-only, scoped Public Customer Lookup only after approved disclosure. The CMS role and publishing model are pending separately. Add period close and history import before replacing the workbook, and reconcile live source totals.
- **G12.** Decide whether the workbook IGP flow is in scope. Keep disabled features labeled and decide their future approval separately.

## Scenario gaps (U01 to U13)

| ID | Title | Status | Journey | Decision | Feature |
|---|---|---|---|---|---|
| U01 | Public OST application submission | Decided: keep, office reviews (R5) | J02 | G01 | F3.8 |
| U02 | Sales sign-in and AA discoverability from Home | Decided: add Home links (R5) | J01 | G01 | F2.1 |
| U03 | Account recovery | Decided: reset email only, no generated or typed password (owner ruling 2026-11-27; temporary-password entry removed 2026-12-02) | J01 | G01 | F2.4 |
| U04 | OST draft and SM finalization handoff | Decided: seller draft, clerk completes, Admin approves (R5) | J05 | G03 | F4.5 |
| U05 | Acting SM delegation | Removed from scope (no Acting SM, final; R3, A5) | J04 | G04 | F3.6 |
| U06 | Returned payment submitter correction | Decided: Fix and resend (R6); implemented in the local full-stack build | J07 | G06 | F6.4 |
| U07 | Live Finance process and paid commission recovery | Decided (R9); automatic recovery after the addendum is signed | J09 | G09 | F8.5 |
| U08 | Public Customer Lookup and Customer Portal | Lookup out of scope by owner (R11); portal stage 1 reported as approved 2026-12-27, later stages deferred | J02 | G11 | F11.6 |
| U09 | CMS | Deferred by owner (R11) | J01 | G11 | F2.6 |
| U10 | IGP web flow | In scope (R13, doc 14); implemented in the local full-stack build within doc 14 restrictions | J06 | G12 | F5.7 |
| U11 | Redemption and Services | Rules decided (R12, doc 10); staff prototype retired 2026-11-26; live Redemption separately unauthorized | J11 | G12 | F10.5 |
| U12 | Durable payroll, period close and historical import | Decided (R7, R9, R11); period close and historical receipt preview built in the local full-stack build; Leader Payroll (`AFHOMES_LEADER_PAYROLL_LIVE` flags) built locally with live actions off; durable payroll transition pending | J12 | G09 | F11.4 |
| U13 | Resort spend intake and card servicing | Decided: office entry with receipt number (R10); resort spend entry implemented in the local full-stack build, card servicing walkthrough pending | J10 | G10 | F9.4, F10.3 |

U01 to U13 descriptions are in the atlas `COVERAGE.md` section "Incomplete and unverified journeys".

## Known stale or conflicting documents

- ~~Doc 07 amendment item 7 (per-contract Move approval wording) is stale against doc 05 item 12.~~ Fixed in R1 (2026-11-12): item 7 is marked superseded, and the Move effective date is 2026-11-09.
- ~~The atlas baseline `a0bdcef` predates `fc060bb`.~~ Refreshed on 2026-11-12 (atlas `2026-11-12.3`, baseline `b784e30`).
- ~~Code and rule disagree on the commission release wait: R8 removes the 7-day wait, but `src/modules/commissions/rules.ts` still defines `PAYOUT_RELEASE_WAIT_DAYS` and the payout milestone shows "Payout opens <date>". The atlas records this under G08 (Conflicting). It is for the owner to authorize a code change.~~ Fixed 2026-11-12: the wait was removed; payout opens on the first day of the month after 40% (owner decision D-A).
- A retired prototype feature checklist had stated that the public result shows Valid Until for OST only. The amended accreditation rule governs public verification fields.

### Public seller check and staff Customer Look Up (2026-11-16)

- **UI21, pages copied from the earlier project.** The process and the shown data are copied from the earlier project; the screens are new.
  - **Customer Look Up is a standalone staff page at `/admin/customer-lookup`.** Earlier bookmarks for the Customers tab redirect to this page.
    - It is open to the Super Administrator, Administrator, Clerk and Finance, through the new `customers.lookup` operation. Sellers do not get it.
    - The search needs at least 2 characters and is a partial match on the name, Customer ID, VIP Number or email. Only active, unexpired memberships are returned, up to 50.
    - Up to 6 suggestions are shown. The card shows the tier card, the name, the VIP Number, Valid Until, and total, weekday and weekend points.
  - **The public seller check (`/verify`)** adds the v2 output and steps. The output is the masked name, the photo, Copy ID, and the support and bank block. The steps are the privacy tick, the visitor's contact details (kept for 24 hours) and a per-device search limit (3 searches per 24 hours at launch; since 2026-12-02 set by the Super Administrator). It keeps the doc 03 rules: Expired is shown, and no validity date is shown publicly for any type; staff screens keep it (owner ruling, 2026-11-19; doc 03 section 9.4).
  - **The public header, footer and home have a new look**, with the same links.
  - **The support and bank values are copied from the v2 settings.**
- **Known limits:**
  - The visitor receipt lives in browser memory and resets on reload. The search limit and the robot check moved to the server on 2026-12-02 (doc 03 section 9.4 amendment): every search counts per device, the Super Administrator sets the tries and reset time, and Cloudflare Turnstile protects the visitor form, the logins and the OST application. The login password is still checked by Firebase in the browser before the server runs, so Turnstile does not stop password guessing against Firebase itself (Firebase App Check or reCAPTCHA Enterprise would, a separate decision).
  - The privacy notice is a draft and needs legal review. Its privacy contact is the company email; the earlier personal address was not reused.
  - The v2 government-ID side of the card is not built, because v3 stores no ID images.
  - Valid Until uses the provisional membership end date (D12).

### Restaurant reservations and Earn Points wording (2026-11-23)

- **Restaurant table reservations (owner, 2026-11-23).** The public site says the ALM Japanese Restaurant takes reservations only and no walk-ins, so New Booking now offers a restaurant table reservation next to the Smart Wellness Hotel room stay and the Hotspring & Ecofarm Resort villa stay.
  - **No points, no money.** Doc 10 still allows Stay Points only for overnight stays at the two AFhomes Direct Operations; a reservation only records the guest, date, time, number of guests and notes. Prototype data in browser memory, audited, cancellable with a reason.
  - **Sample limit.** The party size ceiling of 20 is a placeholder because no restaurant capacity rule exists. The owner should confirm it, the opening hours and any deposit or cancellation rule before live use.
- **Earn Points form wording.** "Gross pre-discount amount" is now "Total Bill Amount" and "Excluded amount" is "Amount Not Eligible for Points". The receipt number is issued by the system and the bill date starts at today. The business rules (doc 09) keep their own terms.

### Department role modules (2026-11-24)

- **Every module can be given to a department role (owner, 2026-11-24).** The earlier four-module limit (Dashboard, Departments, Roles, Staff) and the S3-01 limit on Staff Access are replaced. The Create Role checklist lists all modules in groups. Parent navigation scopes are still never granted.
  - **Still guarded.** A creator can only give modules they hold themselves, so the checklist shows the others locked ("Not held"). A module only opens its page; sensitive actions still need their operation permission from a system role.
  - **Accreditation changes.** Mark Accredited, Revert Pending and Cancel Accreditation moved from a dropdown in the Members table into the row menu; the Accreditation column is a plain badge. Same rules, reason and confirmation as before.
  - **Member menu names and colors (owner, 2026-12-29).** Labels have at most two words and no two items of one menu share a color. Transfer is now Make IST or Make OST, Revert Pending is Set Pending, Delete is Remove Member (keeps past sales and pay), and Delete Permanently is Delete Forever, the only red item. The actions themselves did not change.

### New public website (2026-11-16)

- **UI22, public website rebuilt from the old WordPress site.** The content of afhomes.com.ph is carried over; the design and layout are new.
  - **Pages:** Home, About, three Experiences (Hotspring & Ecofarm Resort, Smart Wellness Hotel, ALM Japanese Restaurant), VIP Privilege, Compliance, FAQ, Blog (9 posts with a category filter) and Contact. The seller check (`/verify`), Sales Sign-In and the OST application stay where they were. Content lives as typed data in `src/modules/public-site/content/`.
  - **Pictures:** 64 pictures were downloaded from the old site and shrunk (max 1600 px, WebP) into `public/images/site/`. The three VIP card pictures already in `public/images/cards` are reused.
  - **Contact form:** it checks the fields and opens the visitor's email app addressed to info@afhomes.com.ph. Nothing is stored or sent by AFhomes.
  - **VIP page:** the old numbers (15/20/25 percent; 10,000/20,000/25,000 points a year) match docs 05 and 09. The old wording "upon activation" is replaced by the doc 09 rule: each year's points are released when that year's qualifying spend is met.
  - **Not added:** room rates, booking, a public customer or card lookup (R11), and the old site's comment forms and blog search.
- **Open items (not blocking):**
  - The old site gives two hot-spring counts ("over 10 eyes" on About, "over 5" in the FAQ), so no number is shown until the owner confirms it.
  - The old blog posts are copied as written. The REBAP post (Nov 2024) mentions a 50% VIP discount promotion and "potential investors", and the Expo post (Oct 2024) gives "over 20 hectares of hot springs and resort areas" and "more than 600 staycation units". Confirm whether to keep, edit or archive them.
  - The old "Teppanyaki Lounge" post says four lounges in the text and two in a caption.
  - Whether the HR email (hrconnect@afhomes.com.ph) should be shown publicly. It is not shown now.
  - The older site listed November 2026 for the Smart Wellness Hotel. The owner confirmed on 2026-12-03 that it is still closed. Show “Coming Soon” until the owner confirms a new date.
  - A legal review of the disclaimer and the compliance statements, and a privacy policy page (the old site has none).
  - The old rooms-and-amenities and "what is a homestyle resort" pages were not carried over as separate pages. Their content is in the resort page and the FAQ.

### Delete a rejected customer application (2026-12-04)

- **Owner ruling:** after rejecting an application, the Administrator or the Super Administrator may choose to permanently delete it at once, to keep the customer records clean. Rejecting and deleting stay two separate steps.
- **What is erased:** the customer record, its personal details and both ID images. The audit history stays, and a `CUSTOMER_REJECTED_DELETED` event (no personal data) is added.
- **Guard:** an application with a contract attached is refused, so sales, receipts and memberships are never removed with it.
- **Replaces:** "Nothing is deleted" for rejected applications (doc 04 sections 10 and 22, follow-up 23) and the 2-year keep rule for rejected applications (doc 12 retention table).

### No refund after a cancellation forfeits the money (2026-12-06)

- **Owner ruling:** after a contract cancellation is confirmed and the paid amount is recorded as forfeited, Finance cannot refund any payment on that contract. The system refuses it with a clear message.
- **Still allowed:** a reversal to correct an entry error. The reservation fee stays non-refundable at all times.
- **Source:** QA1204 residual finding on case P17-06; doc 07 section 21, item 5.

### VIP Number status shown from the contract (2026-12-06)

- **Owner decision:** a cancelled contract shows its VIP Number with the status CANCELLED (doc 06 section 7.1). The status is derived from the contract status, with no database change. The number is never deleted or issued again.

### IGP receipt verification and commission release are not built (2026-12-06)

- **Gap recorded** from the implementation review (finding IR-A151994567F7AA9E) and QA cases P19-10, P19-11, P19-12 and P19-17: no server code verifies IGP receipts or creates IGP commissions.
- **What exists:** IGP sales with Series Numbers, JA&D accreditation, status changes that now apply only while the sale is unchanged (approve, default, cancel, correction, document signing, reissue), and permanent Series Number reservations. Spreadsheet history import is retired (2026-12-13).
- **Open:** building the receipt and commission pipeline needs separate owner authorization (doc 14 section 8; doc 08). Two actions on a sale in the same status can still overwrite each other's details until a version column is approved.

### Sellers are not staff (2026-12-06)

- **Owner decision:** SVD, SSM, SM and OST sellers are not regular employees. They are paid by their own sales and quota, so they do not get staff records and are not listed in Organization → Staff.
- **Management:** sellers are managed only in Sales Network.
- **Organization:** seller-only sign-in accounts are hidden from the Staff directory, including its Pending Approvals count.
- **Existing employees:** a real employee who also sells keeps their own staff record and department. The Add IST/OST "Existing Employee" option lists only real employees, and one already linked to a seller stays listed but disabled as "already a seller".

### Customer ID reuse after delete (2026-12-07)

- **Owner decision:** the automatic Customer ID may be given again after its customer is permanently deleted. No reservation table or counter is added.
- **Scope:** uniqueness is required among current customers only (doc 04 §7.7). Audit events keep the earlier number in their details.
- **Closes:** review finding IR-C0236443471FC0A6.

### Allowance Review fills both periods (2026-12-07)

- **Owner decision:** each IST leader gets a service contract start date, and the Allowance Review fills the Qualifying and Extended Periods from it. The reviewer checks the figures instead of typing them.
- **Rule:** Qualifying Period = start date to one month later, less a day (IST service contracts v2.4; allowance workbook RevE, R18). No start date: the whole month is the Extended Period and the review says so (doc 08 section 15.3).
- **Still manual:** assumed credit on inherited accounts, the appointment-to-post filter, and engagement-end or suspension dates have no source records.
- **Database:** one additive nullable column, `Member.contractStartDate`. Staging needs the separate migration go-ahead.


### Clawback addendum approved (2026-12-08)

- **Owner decision:** the company president has confirmed (approved) the IST Commission and Clawback Addendum. No approval date was given.
- **Effect:** Legal confirmation is no longer awaited before real payouts. Offsets still apply only to an IST whose signing date the Administrator or Super Administrator has recorded, for clawbacks raised on or after that date; everyone else is collected directly. No platform behavior changes.
- **Recorded in:** doc 08 (owner amendment, 2026-12-08) and the deployment record section 3 item 3.

### IST/OST status and returning leaver (2026-12-08)

- **Suspend:** the Administrator or Super Administrator records a rights suspension with a start date and a reason. New sales and sponsoring dated on or after it are blocked; existing sales stay. Every suspension keeps its own start and end date, so a sale dated inside a past suspension is still blocked after it is lifted.
- **Lift:** the seller returns to Accredited with the same AA number and dates. The lift date is today or earlier. A reason is required and audited.
- **During suspension:** the seller may sign in to view sales and commissions; only new sales and sponsoring are blocked.
- **Resign or terminate:** the Administrator or Super Administrator records the kind, end date and reason. Sales dated after the end date are blocked. Seller access is off after it, but a login that also carries another active role keeps that office access. A leaver is never renewed.
- **Returning leaver:** the same login is reused for a new member record and accreditation under a new AA number. The old record stays ended with its team; any later team move is a separate audited transfer.
- **Deactivate:** one button by role. Team leaders change the member status only and stop selling; the login stays on. Administrators also turn off the seller login when the account has no other active office role. Reactivate is Administrator only.
- **Conversion:** an IST→OST→IST round trip restores the seller's own earlier number when it is free. A number owned by another member is never reused. Cancelled and ended sellers are not converted; they are accredited again.
- **Renewal:** allowed during a rights suspension; the suspension stays. Ended sellers are still never renewed.
- **Reason visibility:** only the Administrator or Super Administrator and the audit log see the suspension or end reason. Sellers and leaders see the status and dates.
- **Recorded in:** doc 03 §5.2.2, §5.4, §7.5 and §9; doc 01; doc 02; doc 12 (all owner amendments, 2026-12-08). Phase 1 of `docs/tasks/todo.md` builds it.

### Super Administrator permanent delete (2026-12-09)

- **Owner decision (2026-12-14):** Restore the default-off, server-enforced Permanent Delete switch. Only an active Super Administrator can change it or use permanent delete. It gates record purges, selected Audit Logs entries, and individual or bulk delete-note removal. This supersedes the December 13 removal. Existing preview, confirmation, in-use rules, and delete-note safeguards remain in effect.
- **Scope:** customers with their full linked history, specifically ticked audit entries, single receipts or sales, sales network members, and staff with their accounts. Delete by date and full reset are not offered.
- **Where:** the records are ticked and deleted from their own list screens (Customers, Sales, Sales Network, Staff, Finance receipts, or Audit Logs). Settings → Data Cleanup holds the switch and delete notes.
- **Safety:** a preview lists every linked row, file and money effect; the Super Administrator types the record name (or `DELETE` for a selection). Bulk deletes are capped. A selection may span pages of the same list; changing its search or filters clears it.
- **Delete note:** a new append-only `PurgeRecord` keeps who deleted, when, record type, record ids, rows removed per table, filter, reason and file/login failures. It holds no personal data. The Super Administrator may remove one note or clear all notes from Data Cleanup only while the switch is on; removing a note writes no audit entry and leaves no replacement note (owner instruction, 2026-12-10, amended 2026-12-14).
- **Numbers:** a deleted VIP Number stays used forever and is never reissued. `IssuedNumberReservation` rows are never deleted.
- **Audit:** specific ticked audit entries may be deleted (the Testing-mode gate was removed 2026-12-13), and audit entries about a deleted record are deleted with it. The rest of the audit log stays append-only. The Database trigger now blocks updates but allows deletes; the application service is the only delete path.
- **Closed months and payout lists:** a delete touching a closed month or a paid payout list goes through and the month is flagged "changed after close" for Finance.
- **Owner authorization:** the `AGENTS.md` section 5 Audit line change was explicitly authorized on 2026-12-09. Legal and the Data Protection Officer should review the override and the Privacy Policy wording.
- **Recorded in:** doc 01, doc 02, doc 04, doc 06, doc 07, doc 08 and doc 12 (owner amendments 2026-12-09; note removal 2026-12-10; list-screen deletion 2026-12-11), plus `AGENTS.md` section 5.

### Card level change (2026-12-09)

- **Owner decisions:** (1) all verified money paid on the old level, the ₱10,000 fee included, is credited to the new level; (2) on a downgrade, money above the new price goes to Finance refund review; (3) before a VIP Number exists, the level changes on the same contract and sale; after it exists, a replacement contract and sale are created; (4) old DSC/DRI follow OCT R32; (5) new numbers use B1/S1/G1 and B2/S2 stay inactive; (6) Seller or Clerk requests, Administrator approves, a different Finance user confirms; only the Super Administrator may do both; (7) the new card's validity starts on its own Card Claim Date; (8) unused Stay Points carry over to the new card and the new Welcome Gift starts fresh.
- **Carry-over exception:** this differs from a card transfer, where unused points are forfeited.
- **Implementation interpretation:** credited money is treated as satisfying the replacement level's initial payment, so the new number is issued at confirmation when the rates and payment code are ready. Owner confirmed 2026-12-09. A fully paid Bronze→Silver replacement is not fully settled by the credit, so its membership waits for full payment; the owner confirmed this too.
- **Decided 2026-12-09:** BA/PA already paid on a removed old Closed Deal are offset from the leader's future allowances; a paid Personal Bonus stays manual (OCT W8); Non-Standard level changes are allowed through a special approval; a same-level price reduction counts as a "lower purchasing amount" and triggers the clawback; there is no fee or time limit on a change.
- **Recorded in:** doc 05 §13 item 7, doc 06 §9.3, doc 07 §7.5/§14 and the 2026-12-09 amendment, doc 08 §14.1 and the 2026-12-09 amendment, doc 09 §18 and the 2026-12-09 amendment. Phase 3 of `docs/tasks/todo.md` builds it.

### Non-Standard card level changes (2026-12-13)

The owner authorized both paths under doc 06 §9.3: amend the same contract and sale before issuance, or link a new contract, sale and VIP Number after issuance. Keep N, the signed price, 1–12 installments, and written reason. A Seller or Clerk with access can request it. The Super Administrator records separate approval evidence; Finance confirms unless the same Super Administrator does both. Return and correction restart both review steps; keep the audit history. Card level determines direction, while the signed price controls credit and commission amounts. Excess goes to Finance review even on an upgrade. The special approval chain, pre-issuance path and direction rule are owner extensions; Legal confirmation of reservation-fee credit wording and signed clawback recovery authority remains separate.

**Paid BA/PA offset deferred (2026-12-13):** the app records allowance reviews but not actual payouts. The offset depends on recording paid BA/PA history with proof of payment in the future staff history-entry workflow. Old commissions and other payouts stay out. Paid Personal Bonus stays manual.

### Spreadsheet import retirement (2026-12-13)

The owner chose to retire customer, historical receipt and IGP history imports (Excel, CSV and server routes), keep exports, and remove the Monthly Check's imported-receipts measure. This supersedes the spreadsheet history process in R11 item 5, not unrelated R11 decisions. A separately authorized in-app staff workflow will enter legacy records with one approval per batch. Receipt detail is still undecided. The four import tables are removed in the same local change after preview of the cleanup (including any import-created customers). The former Settings → Historical import tab, its `history-import` permissions and its unread entries are removed; historical audit records stay readable. Every IGP Series Number already issued stays reserved by an `IssuedNumberReservation` row before any batch table is dropped. Production deletion and migration require a separate owner command.

### Role access by action (2026-12-09)

- **Owner decision:** every role carries four boxes per module: View, Create, Edit and Delete. View opens the module and its menu entry; Create, Edit and Delete need View. The approved per-module action map is `docs/implementation/role-actions.md`.
- **Delete is safe:** the Delete box allows only the module's archive, cancel, void or deactivate action, as the map and the business rules define it. It never erases a record. Audit has no Delete box. The Phase 2 permanent delete is separate and stays Super Administrator-only.
- **Approvals stay separate:** Approve, Verify, Confirm, Pay, Payout, Clawback, Refund, Write-off, Sign-off, Import and Export remain named special permissions and stay on `requireOperation`. Edit never means Approve. They are editable checkboxes on built-in roles too.
- **Rule-required warning:** the server refuses a save that leaves a rule-required approval with no active holder unless the editor confirms the warning. The proposed rule-required set is `contracts.approve`, `finance.verify`, `finance.refund`, `customers.approve`, `membership.activate`, `commission.approve`, `commission.payout` and `commission.clawback.collect`. The five operations the map still marks "owner decision" are not settled here.
- **Day-one defaults:** each built-in role starts with today's `ROLE_MODULE_GRANTS` and `ROLE_OPERATION_GRANTS` converted to boxes, so the access model changes no one's effective access until the owner edits a role. A built-in grid is stored in the new `SystemRoleAccess` table; with no row, the code default applies, and a save takes effect on the next request.
- **Editing and delegation:** the Super Administrator is locked and always full. The Super Administrator may edit every other role; the Administrator may edit every role except the Super Administrator and the Administrator. Nobody can give a box or special permission they do not hold. `data.purge` and `admin.protected` stay Super Administrator-only and non-delegable.
- **Audit:** saving a built-in role grid writes an audit event with the old and new boxes; department-role saves keep their existing create, update and delete audit events and now carry the action grants.
- **Recorded in:** doc 01 (owner amendment, 2026-12-09) and `docs/development/permission-matrix.md` (role access by action amendment, 2026-12-09). Implementation is Phase 4 of `docs/tasks/todo.md`.
- **Open:** the nine questions in `docs/implementation/role-actions.md` section 5 remain open and waiting for the owner. This decision does not answer them.

### Card level and role access follow-up decisions (2026-12-09)

- **Initial payment:** the owner confirmed that credited old-level money counts as the replacement's initial payment, so the replacement VIP Number is issued at confirmation when the rates and payment code are ready.
- **Membership timing:** the owner confirmed that a fully paid Bronze→Silver replacement is not fully settled by the credit, so the new membership starts only when the balance is fully paid.
- **Already-paid BA/PA:** Business or Performance Allowance already paid on a removed Closed Deal is offset from the leader's future allowances, not collected in cash.
- **Personal Bonus:** stays manual under OCT W8.
- **Non-Standard level changes:** allowed through a special approval: the Super Administrator approves, then a different Finance user confirms; only the Super Administrator may do both steps. The current block must be replaced and the approval audited.
- **Same-level price reduction:** counts as a "lower purchasing amount" and triggers the existing commission clawback.
- **Fee or time limit:** none; a customer may change level at any time.
- **HR:** HR does not get the Roles screen and stays unable to edit role access.
- **Recorded in:** this register, and the dated amendments to docs 01, 05, 06, 08, 09 and 13 tracked in `docs/tasks/todo.md` Phase 2.

### Leader Payroll local build (BA, PA, PB) (2026-12-13)

- **Owner authorization:** build the four Leader Payroll phases: automated calculation, monthly register, lock/approve/payment tracking, and exports with payment receipts.
- **Calculation:** uses verified platform records only. No Excel input, comparison or practice month is required. Excel may be an export, not an input. This replaces the Excel parallel-run requirement for BA, PA and PB only; the DSC/DRI switch is unchanged. Before the first real payout, automated rule tests against the written rules and the project owner's separate sign-off are required.
- **Own sales:** a leader's own eligible direct and referred sales count once in that leader's Team Closed Deal TCP, even when more than one path would credit the leader (doc 08 §15.2, owner decision).
- **Workflow:** Finance prepares; a different Administrator or Super Administrator approves. Calculated, Released, Partially Paid and Paid are separate states. Released means approved for payment, not paid. Only confirmed external payments reduce the balance. The platform does not move money.
- **Payment records:** actual date, amount, method, reference and a private proof file are recorded. A payment receipt is issued only after the payment is confirmed.
- **Early BA:** BA only, at most two installments, with verified eligibility. PA and PB wait for month-end. **Decided 2026-12-14:** confirmed early BA above the month's final BA is deducted from the leader's BA in the next month only, never from PA or PB.
- **Closed months:** locked figures stay locked. A signed correction against a closed month is dated and posts in the first open month; the closed figures are never rewritten. Draft exports are marked "Draft - Not for Payment".
- **First live month (decided 2026-12-14):** January 2027. Preparing any earlier month is refused (`PAYROLL_START_MONTH`); earlier months stay with the present process.
- **IGP (decided 2026-12-14):** build the IGP receipt submit and verify workflow now, so verified IGP collections count in Leader Payroll from the start.
- **Live flags:** `AFHOMES_LEADER_PAYROLL_LIVE` and `AFHOMES_LEADER_PAYROLL_EARLY_BA`, both default off. Approval, payment recording and confirmation return a preview or disabled response until the owner enables them.
- **Recorded in:** doc 08 §15.2 and §16.1, this register, and `docs/tasks/todo.md` Phase 3 (go-live remaining work). Local build only; no deployment or live action was authorized.

### Signed Reservation Agreement PDF (2026-12-17)

- **Required upload:** recording the signed Reservation Agreement requires uploading the signed PDF; the date cannot be recorded without it. Only a non-empty PDF up to 10 MB is accepted and it is stored privately.
- **Replace history:** replacing the signed PDF requires a reason and keeps every earlier version in the contract version history and audit log; the latest version is current.
- **Viewer access:** anyone who can view the contract can preview or download every stored version; uploading, attaching or replacing requires `contracts.approve`.
- **Legacy backfill:** contracts recorded before this rule keep their recorded date, show a "Signed PDF Missing" notice, and may have the missing PDF attached at any time without changing the date.
- **Print Agreement:** reuses the latest stored signed PDF instead of asking for another upload; the temporary merge copy picker remains only for legacy contracts with no stored PDF.
- **Recorded in:** doc 06 §8.3 and doc 05 owner amendment (2026-12-17), this register.

### Payment purpose amount, cash receipt numbers and receipt upload (2026-12-17)

- **Purpose and Amount:** Purpose stays editable on Submit Payment. Changing Purpose fills Amount with that purpose remaining unpaid amount: Reservation uses the remaining reservation fee, Down payment the remaining down payment, Installment the next unpaid installment remaining amount, and Full payment the Outstanding Balance (contract price minus verified payments). Amount stays editable for partial payments; a fully paid purpose clears Amount.
- **Cash receipt numbers:** replace `OR-YYYYMMDD-NNNN` with `RES-` Reservation, `DWN-` Down payment, `INS-` Installment, `FUL-` Full payment and `SPB-` Stay Points bill receipt, format `PREFIX-YYYYMMDD-NNNN`, each prefix with its own daily sequence. Applied to all auto-assigned cash receipts: VIP payments, customer reservation payments, IGP receipts and Stay Points bills. `PAY-YYYYMMDD-NNNN` is unchanged. Existing recorded numbers are never renumbered; uniqueness checks and paper-number reservations work across all prefixes and earlier OR numbers.
- **Cash copy and upload:** disabled Cash receipt field shows "Assigned Automatically"; helper text reads "Payment reference is generated automatically." Other methods keep their placeholders. Receipt upload uses a dashed card with circular camera icon, "No image selected" or selected file name, "Image or PDF up to 10 MB.", green Select File, outline Take Picture and Remove with preview for images and PDFs.
- **Recorded in:** docs 07, 09 and 14 owner amendments (2026-12-17), this register.

### Date-effective commission rate schedule (2026-12-17)

- **Owner decision:** DSC and DRI rates are set by dated rate periods instead of fixed per-seller standards with an approval reference.
- **Schedule design:** separate periods per product (VIP / IGP), position (SVD / SSM / SM / OST) and commission type (DSC / DRI). Each period has a rate 0–100%, effective from and optional effective until (both inclusive). Overlapping periods for the same key are rejected; gaps are shown as a warning.
- **Automatic application:** the rate period covering the VIP Number or IGP Series Number issuance date (Asia/Manila) applies automatically to all sellers in that position and is frozen on the sale. If the date is uncovered and the seller has no approved override, number issuance is paused until a rate is recorded. No approval reference is used, and no manual "apply standard" step remains.
- **Seller-specific overrides:** an approved seller-specific rate remains as an exception, takes precedence including an approved zero, applies to future issuances only, and is logged and listed for month-end review.
- **Editing:** expired periods are read-only; current and future periods may be edited or removed by an Administrator or Super Administrator (`commission.rates.manage`), with every change audited. Rates already frozen on issued sales never change, except through the audited one-row recorded-rate correction decided on 2026-12-18.
- **Source-pack basis:** AFhomes Commission System User Manual v2.3 and Accreditation workbook Director Console show the configurable shipped defaults — DSC VIP 10%, DSC IGP 8%, DRI VIP 5%, DRI IGP 4% (Director-only, changes logged; per-person deviations logged and re-approved, AUG R16–R17). Workbook 2 freezes the salesperson's DSC and referrer's DRI at issue for both VIP and IGP. The platform hardcodes no rate. The dated schedule replaces the workbook behavior where a changed standard binds only people added later. JA&D's IGP rates and SVD Override are a separate company and do not apply to AFHomes.
- **Recorded in:** doc 08 section 9 amendment (2026-12-17), doc 14 section 8 amendment (2026-12-17), this register, and `docs/tasks/todo.md` Phases 1–6.

### Recorded commission rate edit (2026-12-18)

- **Owner decision:** an Administrator or Super Administrator must be able to edit the recorded DSC or DRI rate on a seller commission row from the Seller Commissions Actions menu.
- **Scope:** edits only that one commission row's recorded rate and recalculates its amount from the same contract TCP basis and product stage share (VIP 100%; IGP 40% Stage 1 / 60% full payment). It does not change the dated schedule, seller-specific overrides or other sales.
- **Cutoff:** allowed while the row is `Released` or on an unapproved `On hold`, including after release into a ready-to-pay month, and locked once the commission is included in an approved payout list, has a recorded payout, or is `Paid`; cancelled rows are not editable. A prepared but unapproved payout list entry is updated in the same transaction.
- **Concurrency and closed-month report:** edits, payout-list preparation, month close, list approval and concurrent rate edits are serialized through the month lock; stale operations retry or refuse. If the release month is already closed, only its released commission total snapshot is adjusted by the same old-to-new amount in the same audited transaction so the frozen report matches the prepared payout list; all other closed-month figures stay frozen.
- **Validation and audit:** required reason; rate 0–100% including an approved zero; old and new rate and amount, actor, date, reason and affected payout list are logged in commission history and audit history.
- **Permission:** `commission.approve` (Administrator and Super Administrator). Clerks, sellers and other users cannot edit a recorded commission rate.
- **Recorded in:** doc 08 sections 9.3 and 2026-12-18 amendment, doc 14 IGP commission amendment (2026-12-18), this register, and the seller commission screen.

### Allowance rate periods (2026-12-22)

- **Owner decision:** allowances get the same structure as commissions: a Leader Allowances tab and an Allowance Rates tab with add, edit and delete.
- **Periods:** start month only; current and future periods are editable and deletable; leader overrides move to the new tab and are dated.
- **Supersedes:** the same day's "a change starts next month" rule, once the new screens are released.
- **Recorded in:** doc 08 section 15.4, `docs/tasks/allowance-rates.md` and `docs/tasks/todo.md`.

### Leader overrides on Leader Allowances (2026-12-22)

- **Owner decision:** overrides are managed from the Leader Allowances table with one Override button, not a separate table. Rows show an Override badge; the leader's details list every override. Finance sees but cannot change them.
- **Recorded in:** doc 08 section 15.4 and `docs/tasks/allowance-rates.md`.

### Report graphs (2026-12-23)

- **Owner decision:** the company rulebook is the primary rule; owner decisions fill only what it does not cover.
- **Graphs:** new Teams report (Closed Deal TCP, Collections, Reservations) plus commission and allowance graphs, with optional printing. Each sale counts once under the closing seller's team at the time of the sale.
- **Seller and referrer:** they may be in different SVD teams, as the company memo of 24 September 2026 (D2) allows; upper management on the sale is the closing seller's, and allowance credit follows ruling I1. This replaces the same-team instruction of 2026-11-20. The four forms no longer limit the referrer by team (built 2026-12-23, not released). Seller accounts see only their own sellers, so the office records a referrer from another team; a seller's draft keeps it.
- **Library:** D3, only the packages needed.
- **Recorded in:** docs 11 and 13 amendments (2026-12-23), the permission matrix and `docs/tasks/implementation-plan.md`.

### Sales Performance chart (2026-12-23)

- **Owner decision:** follow the President's sample: TCP (Closed Deals only) beside current and previous month collections per team, also on the management Dashboard, with a Show by choice and a picture download instead of a PowerPoint file.
- **Pending:** the President to confirm the meaning of "Collected Previous Month/s" and whether reserved-only sales belong in the TCP bar.
- **Recorded in:** docs 11 and 13 amendments (2026-12-23), the permission matrix and `docs/tasks/implementation-plan.md`.

### Graph views (2026-12-23)

- **Owner decision:** "customizable" means choosing Bar, Line or Pie on every report graph; the Customize graphs panel is removed.
- **Pending:** the President to confirm this meaning.
- **Recorded in:** doc 11 amendment (2026-12-23) and `docs/tasks/implementation-plan.md`.

### Member portal, stage 1 (2026-12-27)

- **Decision, reported by the collaborator:** build the member portal; stage 1 lets a VIP member read their own card, points, gifts, bills and history and keep a picture. The project owner confirms this through the Pull Request.
- **Access:** one-time code given in person by Finance, Administrator or Super Administrator (`membership.app-code`), then VIP Number and own PIN. This separate sign-in is the exception to `docs/development/security.md` section 6.2.
- **Not included:** redemption, booking, buying, QR, Gold Supplementary Cardholder access, production migration, secrets, release and deployment.
- **Pending owner decision:** how long the member picture and the access and session records are kept.
- **Recorded in:** docs 01, 04, 06, 09, 10, 11 and 12 amendments (2026-12-27), the permission matrix and `docs/implementation/member-portal/README.md`.

### Member portal, stage 2 (2026-12-27)

- **Decision, reported by the collaborator:** build buying with the card, receipts and claiming points. The project owner confirms this through the Pull Request.
- **QR code:** the member QR code retired on 2026-11-26 returns for purchases only; it finds the record and nothing more.
- **Claiming** is an acknowledgement on the screen and changes no points.
- **Pending owner decision:** whether to keep the red dot that a member receipt lights on Stay Points, and how long member receipts are kept.
- **Recorded in:** docs 01, 04, 09, 10 and 12 amendments (2026-12-27), the permission matrix and `docs/implementation/member-portal/README.md`.

### VIP cards, Stay Points and counters (2026-12-27)

- **Owner decisions:** sell only B1, S1 and G1; validity from the Card Claim Date, through the day before the anniversary (reverses 2026-12-13); late payments hold the gifts, with date fix and Recheck or Confirm loss; earlier lateness stays counted after a new schedule; yearly gifts start at first actual use; waiver only on member request; upgrade points held without expiry until the Upgrade Agreement; extra years typed in under a signed notice; two people for VIP actions (Super Administrator may do both with a reason); 1 point = ₱1 of published price; Saturday, Sunday and holiday are weekend; points and money may share a night; points held at booking, taken at check-in, lost on no-show or late cancellation; lost card stopped at once with a new issue number; POS data by CSV upload; member emails through EmailJS.
- **Review conflicts and solutions:** (1) approved dates could not be corrected: add an approved date fix. (2) A new schedule could erase lateness: keep it counted. (3) Rules 06 §9.3 and 09 moved points on upgrade: now held. (4) Held points could expire with the old card: they do not. (5) Rule 01 §3.7 self-approval: exception for VIP actions only. (6) Rule 10 whole-night split, Finance approval and deduction after stay: replaced. (7) Companion status is needed before misuse cases: record the status first. (8) No termination status or Grant basis: termination stays off. (9) Card QR had a format but no server: to be built. (10) Only Payout Early could be delegated: add VIP permissions. (11) No server schedule: protected address and Google schedule, set up only on the owner's command. (12) Privacy Policy does not cover EmailJS: new wording needs owner approval.
- **Package versus platform:** the package starts validity at claim (now followed), closes old points on upgrade, marks B1, S1 and G1 as "Legacy" and four new levels as "Open" (not followed), puts card and issue number in the QR (platform uses a random code), and cites numbering guide v5.0 (platform keeps v6.2). It is a test version, not an approved release.
- **Waiting for company documents:** see `docs/tasks/company-requests.md`.
- **Recorded in:** docs 01, 05, 06, 07, 09, 10, 11 and 12 amendments (2026-12-27), the permission matrix, `docs/tasks/vip-plan.md` and `docs/tasks/todo.md`. Approval of the plan does not authorize building a phase.

### Missing daily work built (2027-01-02)

- **Request, reported by the collaborator:** build what was missing and can be built without company papers, with the member portal first. Nothing existing was to be changed. The project owner confirms this through the Pull Request.
- **Built:** the rest of the member portal, VIP desk work (paper slips, scanning, role templates, statements), property (IGP) seller commission, old records, and the daily follow-up work.
- **Repair to existing code:** after a defaulted sale was reinstated, each later receipt could release the same commission again. It is now released once more only, as doc 08 section 14.6 says.
- **Questions for the owner:**
  1. Doc 08 section 14.6 says that after a reinstatement the recovered amount is refunded **and** the commission pays once more. The seller then gets the same commission twice. Is that intended?
  2. A reinstated sale that is stopped a second time raises no new payback for a commission that already had one. Should it? Until then, the system refuses to record the old refund while the sale is stopped.
  3. Each old record is saved on its own: one record that fails does not stop the others. Is that acceptable?
  4. An old card keeps the points that its member has not used yet. Is that right?
  5. An old sale that first reached 25% in January 2027 or later counts as a Closed Deal in Leader Allowances for that month. Is that right?
  6. The first use of a yearly gift is not undone when its counter slip is voided (doc 09). Keep it?
- **Recorded in:** `docs/implementation/follow-up.md`, `docs/implementation/member-portal/README.md`, the permission matrix and `docs/deployment/deployment-record.md`. The business rules were not changed.
