# AFHomes Platform — QA Findings

Bugs and errors found while running the [QA test plan](plan.md). The run started on 2026-12-02. It covered Phases 0 to 22 as the Super Administrator; the owner skipped the role-limited cases; Phase 27 cleanup is done.

## Run details

| Item | Value |
|---|---|
| Run tag | QA1202 |
| Target | `https://afhomes-platform.vercel.app` (Firebase `afhomes-staging`) |
| Deployment id | afhomes-platform-hlkxcibl9 (alias afhomes-platform.vercel.app) |
| Git commit | 3f1f2c8 plus the privacy-notice fix (clean copy deploy) |
| Started | 2026-12-02 about 08:00 Manila |
| Finished | 2026-12-02 (Asia/Manila) |
| Tester | Claude in the owner's Chrome; sign-ins by the owner |

## Summary

| Severity | Open on staging | Fixed locally | Total |
|---|---:|---:|---:|
| CRITICAL | 0 | 0 | 0 |
| MAJOR | 11 | 11 | 11 |
| MINOR | 5 | 5 | 5 |
| COSMETIC | 0 | 0 | 0 |

The local fixes were implemented on 2026-12-02 in the `full-stack` worktree; evidence is in [fixes/implementation-log.md](fixes/implementation-log.md). A finding stays verified only after its staging retest on the next approved deployment.

Results by phase: see run-log.md. Role-limited cases were skipped by the owner on 2026-12-02 and are listed as BLOCKED or N/A there.

## Findings

Add one entry per bug, newest last, using the template below. Never paste passwords, tokens, cookies or full personal data.

```markdown
### QA-001 — <short title>

- Severity: CRITICAL | MAJOR | MINOR | COSMETIC
- Case: P<phase>-<number>
- Role: <role signed in>
- URL: <page>
- Steps:
  1. ...
- Expected: <what the plan or business rule says, with the doc reference>
- Actual: <what happened>
- Evidence: console error text; API method, path, status and correlationId; screenshot file name
- Status: Open
```

### QA-001 — /offers still advertises Promo Points as a live feature

- Severity: MAJOR
- Case: P1-07 (also P24-04)
- Role: signed out (also seen signed in)
- URL: https://afhomes-platform.vercel.app/offers
- Steps:
  1. Open /offers.
  2. Read the headline and the "How it works" section.
- Expected: Promo Points, member QR scans and promo offers were retired on 2026-11-26 (AGENTS.md section 5, doc 10 amendment). No public page should promise them.
- Actual: The page title is "Promo Points Offers | AFhomes". The headline is "Earn on the bill. Return for more." It says "Earn points on approved bills. Spend them on named rewards at AFhomes outlets" and "A scan identifies you; it never adds points by itself". It also shows "LIVE OFFERS: No active offers right now".
- Evidence: page text read from the rendered page; the route is in the public nav under Offers.
- Status: Fixed locally — pending staging retest

### QA-002 — Unknown experience address returns HTTP 200 instead of 404

- Severity: MINOR
- Case: P1-04
- Role: signed out
- URL: https://afhomes-platform.vercel.app/experiences/does-not-exist
- Steps:
  1. Open the URL.
- Expected: A not-found response (404), as /blog/does-not-exist gives.
- Actual: HTTP 200 with the message "This experience is not available. It may have been archived, or the address may be wrong." The page title stays "Experiences | AFhomes". Search engines will index wrong addresses as real pages.
- Evidence: navigation response status 200; same behaviour for /register/ost/correct/fake-token (that one is acceptable: it shows "Link not valid").
- Status: Fixed locally — pending staging retest

### QA-003 — Sellers created in the app have no referral code, so nobody can sponsor an OST application

- Severity: MAJOR
- Case: PS-04, P6-17, P7-01 to P7-12 (BLOCKED)
- Role: Super Administrator
- URL: /admin/sales-network, `POST /api/v1/members/accredited-seller`, `/register/ost`
- Steps:
  1. Create an SVD, SSM, SM or OST through Complete Now.
  2. Open the member, or call `GET /api/v1/members`.
  3. Look for the referral code.
- Expected: A seller who can sponsor gets a referral code that an applicant enters at `/register/ost` (doc 03 section 9.2; the page says "You need the referral code from the person who invited you").
- Actual: Every member created in the app has `referralCode: null`. No screen or API sets it (`src/server/services/sales-network.ts` sets `referralCode: null` at creation, and `MemberBody` and `MemberPatch` have no such field). Only the seed data has codes. So the public OST application cannot start for any real seller.
- Evidence: `GET /api/v1/members` returns `referralCode: null` for all 7 QA sellers; no code path writes a non-null value.
- Status: Fixed locally — pending staging retest

### QA-004 — Complete Now seller form still needs an admin-typed temporary password

- Severity: MINOR
- Case: PS-04
- Role: Super Administrator
- URL: `POST /api/v1/members/accredited-seller`
- Steps:
  1. Submit the Complete Now seller request without `tempPassword` and `confirmPassword`.
- Expected: Owner ruling 2026-11-27 (doc 01 section 6.2.1): no password is generated or shown; new accounts get a reset email only.
- Actual: The request is refused with "Password too short." The Super Administrator must type a temporary password, which the seller then replaces by reset. (decisions-and-gaps U03 still lists the temporary password as superseded.)
- Evidence: 422 `validation_failed` "Password too short." for all 7 sellers until a password was supplied.
- Status: Fixed locally — pending staging retest

### QA-005 — Seller account stays Pending after Complete Now, although the seller is Active and accredited

- Severity: MINOR
- Case: PS-05
- Role: Super Administrator
- URL: Organization, Staff and Access; `GET /api/v1/accounts`
- Steps:
  1. Create a seller with accreditation status Accredited.
  2. Check the seller's status and the account's status.
- Expected: The seller can sign in once accredited (or the screen says a second approval is needed).
- Actual: The member is Active with an AA number, but the linked account is Pending and cannot sign in until someone approves it in Staff and Access. Nothing on the seller creation result says so.
- Evidence: all 7 QA seller accounts were `pending` right after creation.
- Status: Fixed locally — pending staging retest

### QA-006 — Reference Lists: Add, edit and deactivate show "not connected to the real backend"

- Severity: MAJOR
- Case: P4-14, P4-15
- Role: Super Administrator
- URL: /admin/vip-products?tab=lists
- Steps:
  1. Open Settings, Reference Lists.
  2. Click "Add program category", type "QA1202 Category", click Add.
- Expected: The value is saved and appears in the list (Settings owns program categories, ID types and banks; doc 12 and AGENTS.md section 8 say no unfinished controls on production screens).
- Actual: The dialog stays open and shows "This part of the app is not connected to the real backend yet." The repository only has a list call (`referenceLists` and `outlets` in `src/data/http/repositories.ts` implement `list` only), and `/api/v1/reference-lists` and `/api/v1/outlets` are read routes. Add, edit and deactivate controls are visible but cannot work.
- Evidence: screenshot of the dialog; UI message text above.
- Status: Fixed locally — pending staging retest

### QA-007 — Experiences: New experience cannot be saved ("not connected to the real backend")

- Severity: MAJOR
- Case: P4-16
- Role: Super Administrator
- URL: /admin/vip-products?tab=experiences
- Steps:
  1. Open Settings, Experiences, New experience.
  2. Fill every required field (title, page address, category, status label, image path, image description, card summary, overview) and click Create Experience.
- Expected: The experience is saved and, once published, shows on the public website.
- Actual: The form shows "This part of the app is not connected to the real backend yet." Only `GET /api/v1/experiences` exists. Create, edit, publish and archive cannot work.
- Evidence: screenshot of the form after submit.
- Status: Fixed locally — pending staging retest

### QA-008 — A Gold payment plan priced at 780,000 pesos is accepted

- Severity: MAJOR
- Case: P4-12
- Role: Super Administrator
- URL: `POST /api/v1/payment-schemes`
- Steps:
  1. Send a Spot Cash (C01) plan for G1 with `priceCentavosByTier: { G1: 78000000 }`.
- Expected: Doc 05 items 5 and 11: a Gold `C01` (Spot Cash) plan must resolve to ₱312,000; ₱780,000 is rejected. The ₱390,000 catalog price applies to the 4-Month Installment and Move B paths, not Spot Cash.
- Actual: 201 Created. The plan was stored as available. (It was set to unavailable afterwards, but plans cannot be deleted.) Only the installment sum is checked, not the Spot Cash or Move A price against the product price.
- Evidence: response 201 for label "QA1202 Gold 780k".
- Status: Fixed locally — pending staging retest

### QA-009 — A commission rate of 200% is accepted

- Severity: MAJOR
- Case: P5-07
- Role: Super Administrator
- URL: `POST /api/v1/commissions/rates`
- Steps:
  1. Set SSM1 VIP DSC to `rateBp: 20000` with a reason.
- Expected: A rate above 100% (more than the sale price) is refused; doc 08 sets 5% and 2% position rates and rates are reviewed by Admin.
- Actual: 201 Created; the rate 20,000 bp was stored. `CommissionRateBody` only requires `rateBp >= 0`. The rate was set back to 500 bp with a reason.
- Evidence: response 201; rates list showed `rateBp: 20000` until restored.
- Status: Fixed locally — pending staging retest

### QA-010 — Changing OST to SM does not change the AA number or accreditation class

- Severity: MAJOR
- Case: P6-20
- Role: Super Administrator
- URL: `POST /api/v1/members/{id}/transfer` with `designation`
- Steps:
  1. Create an OST (AAO25120001).
  2. Transfer it to a new parent with `designation: "SM"`.
  3. Read the member and its accreditation.
- Expected: Doc 02 section 7 and doc 03: conversion is atomic; the AA prefix changes with the class (AAO to AAI, same digits); accreditation date, expiry and history are kept.
- Actual: The member shows designation SM but the AA number stays AAO25120001 and the accreditation class stays OST. The member is an IST in the tree but an OST for the public check, allowances and commission rules. A later renewal also issued an AAO number (AAO26120009) to this SM.
- Evidence: `GET /api/v1/members/{id}` designation SM, aaNumber AAO25120001; `GET /api/v1/accreditations` classification OST.
- Status: Fixed locally — pending staging retest

### QA-011 — Accreditation date correction is not available

- Severity: MAJOR
- Case: P6-30, P6-31
- Role: Super Administrator
- URL: Sales Network, member detail; `/api/v1/accreditations`
- Steps:
  1. Look for a way to correct the original accreditation date of a member (with a reason).
- Expected: Doc 03: the Administrator or Super Administrator can correct the accreditation date with a reason; the expiry and AA YYMM are recomputed when there is no renewal; the audit records old date, new date, reason and actor.
- Actual: There is no route (only issue, resolve, status and renew exist under `/api/v1/accreditations`) and no screen for it.
- Evidence: route list for `/api/v1/accreditations`; search of `src/panels/admin` finds no date-correction control.
- Status: Fixed locally — pending staging retest

### QA-012 — Customer submit accepts invalid mobile numbers, a future birth date, a city outside the province, and names with digits

- Severity: MAJOR
- Case: P9-10
- Role: Super Administrator (API)
- URL: `POST /api/v1/customers` then `POST /api/v1/customers/{id}/submit`
- Steps:
  1. Submit a customer with `mobileNumber: "08171234567"` (and another with `"0917123"`).
  2. Submit one with `dateOfBirth: "2030-01-01"`.
  3. Submit one with `address.city: "Makati"` and `address.province: "Laguna"`.
  4. Submit one with `firstName: "B0b123"`.
- Expected: Each is refused with a field message (mobile 09XXXXXXXXX; birth date not in the future; city inside the province; names letters only), as the Customer form and Complete Now seller form do.
- Actual: All four were accepted and became Submitted customers with their Customer IDs (2026-9006, 9007, 9008, 9009 and 9011). Only missing consent, missing certification, a blank first name and an invalid plan were refused. The checks exist in the screen but not on the server.
- Evidence: `GET /api/v1/customers` shows these records with status `submitted`.
- Status: Fixed locally — pending staging retest

### QA-013 — Position standard commission rate is not applied; VIP Number issuance stops silently

- Severity: MAJOR
- Case: P10-15, P12-10
- Role: Super Administrator
- URL: contract and sale screens; `POST /api/v1/payments/{id}/verify`
- Steps:
  1. Create sellers with no personal rate (all QA sellers).
  2. Approve a deal where the closing seller is an OST or SVD (or the referrer has no DRI rate), sign the agreement, and cover the first scheduled payment.
  3. Read the contract's VIP Number.
- Expected: Doc 08 §9.1 and the owner decision of 2026-12-02: a position standard must be applied to the seller record by an authorized administrator before it counts. Doc 06: the VIP Number is issued once the sale is approved, the agreement signed and the first scheduled payment covered. Approve deal is refused with nothing changed if a required seller rate is missing; the reason names the seller and the rate.
- Actual: Approve deal and the receipts all succeeded, but no VIP Number was issued for C-S, C-G and C-X. `vipIssuance` in `src/server/services/commissions.ts` needs a personal `CommissionRateSetting` row for each seller and referrer and returns a blocker instead of using the position standard. Nothing in the API result tells the user why the number is missing. C-B and C-N were issued because SM1 had a personal rate. After personal rates were entered, the numbers issued.
- Evidence: contract `vipNumber` null for C-S, C-G, C-X until `POST /api/v1/commissions/rates` for each seller; then 26120200003 to 26120200005 were issued.
- Status: Fixed locally — pending staging retest

### QA-014 — Commission is not released when a late-issued VIP Number reaches 40%

- Severity: MAJOR
- Case: P15-02
- Role: Super Administrator
- URL: `GET /api/v1/commissions`
- Steps:
  1. Collect 96,000 on C-S (40% of 240,000) while its VIP Number is blocked (QA-013).
  2. Record the missing rates so the VIP Number issues.
  3. List the commissions.
- Expected: Doc 08: commission is released in the month collection reaches 40%; once the number is issued the release is evaluated.
- Actual: No commission existed for C-S or C-G after the number issued. They appeared only after an unrelated extra receipt (QA1202-S-004 and QA1202-G-003, 1,000 each) was approved.
- Evidence: `GET /api/v1/commissions` returned 1 row before the extra receipts and 5 rows after.
- Status: Fixed locally — pending staging retest

### QA-015 — Leader allowance assembly shows zero TCP and collections for leaders with confirmed sales

- Severity: MINOR
- Case: P16-01
- Role: Super Administrator
- URL: `GET /api/v1/commissions/allowances/assemble?month=2026-12`
- Steps:
  1. Confirm sales for QA sellers (for example SVD1 closes C-G, 390,000, and SM1 closes C-B and C-N).
  2. Assemble the December allowance review.
- Expected: Doc 08: KPI uses the team's Closed Deal TCP and collections; at least SVD1 and SM1 show non-zero figures.
- Actual: All 7 leaders show 0 own and team TCP and 0 collections. The result lists open items (the Qualifying and Extended split has no boundary rule on record; no assumed-credit records). It may be intended that the Administrator types the figures, but the screen gives no figures even for the confirmed sales.
- Evidence: `ownTcpCentavos`, `teamTcpCentavos`, `teamCollectionsCentavos` all 0.
- Status: Fixed locally — pending staging retest

### QA-016 — Self-approval is flagged on receipts only

- Severity: MINOR
- Case: P22-03
- Role: Super Administrator
- URL: Audit Logs
- Steps:
  1. Create a customer and approve it as the same person; approve a sale and an account the same way.
  2. Open the audit events CUSTOMER_APPROVED, SALE_APPROVED and ACCOUNT_STATUS_CHANGED.
- Expected: Doc 12 and doc 01 section 3.7: every approval where the same person entered and approved shows "same person entered and approved".
- Actual: Only PAYMENT_VERIFIED events carry the note 'Self-approved: the approver also submitted or corrected this receipt.' The other approval events have no reason and no flag.
- Evidence: `GET /api/v1/audit?action=CUSTOMER_APPROVED` shows `reason: null`.
- Status: Fixed locally — pending staging retest

## Coverage gaps

Cases that could not be tested live (result GAP), with where they should be covered instead.

## Cleanup

QA records created and numbers issued so far (run tag QA1202; staging `afhomes-staging`). Reservations stay permanent unless the owner approves a staging-only reset.

**Staff and accounts (7):** QA1202 Admin Ana, HR Hugo, Clerk Clara, Finance Fe, Second Super, Multi Role, Suspend Sam. Emails are `orlandodelacruz.afhomes+qa-<key>@gmail.com` (adm, hr, clk, fin, sa2, multi, susp).

**Sellers (11) and accounts:** Victor Qasvd (AAI26120001), Sara Qassm (AAI26120002), Miguel Qasm (AAI26120003), Olive Qaostone (AAO26120004), Oscar Qaosttwo (AAO26120005), Tina Qaosttemp (AAO26120006), Vilma Qasvdtwo (AAI26120007), Sol Qassmtwo (AAI26120008), Marco Qasmtwo (AAI25110001), Dina Qaostdue (AAO25120001 then renewed AAO26120009), Cora Qaostclosed (AAO24120001 then renewed AAO26120010). Seller emails `...+qa-svd1, ssm1, sm1, ost1, ost2, ostt, svd2, ssm2, sm2, ostd, ostc@gmail.com`.

**Commission rates (personal):** SM1 DSC 6%; OSTT DRI 0%; OST1 DSC 5%; SSM1 DSC 5% and DRI 2%; SVD1 DSC 5%; OST2 DRI 2%.

**Customers:** 2026-0001 (Bronze), 2026-9001 (Silver) and 9002 to 9012 (Gold 9002, Non-Standard 9003, Reject 9004, Cancel 9005, negative-test customers 9006 to 9011, Payout 9012); about 7 further drafts including 2 blank drafts and several negative-test drafts. Test email domain `example.com`.

**Contracts and sales (6):** C-B, C-S, C-G, C-N, C-X (cancelled), C-P (backdated November). **VIP Numbers (6):** 26120200001B1C01S, 26120200002S1T06N, 26120200003B1T04S (cancelled contract), 26120200004S1T04S, 26120200005G1T12S, 26120200006B1C01S.

**Receipts (22):** QA1202-B-001 to B-003, S-001 to S-004, G-001 to G-003, N-001 and N-002, X-001 and X-002, P-001 and P-002 (the last two dated November), with reversals of S-003 (36,000) and B-002 (5,000). **Resort bill:** QA1202-OR-001 (1,200, part refunded 200).

**Membership:** C-B active, card claimed 2026-12-02, valid to 2033-12-02. **Commissions:** 7 rows (C-B DSC, C-S DSC and DRI on hold, C-G DSC and DRI, C-P DSC, and the held rows).

**Catalog and settings:** payment plans 'QA1202 Plan X' and 'QA1202 Gold 780k X' (set unavailable, cannot be deleted); IGP project 'QA1202 Project' with units Lot 1 and Lot 2; JA&D JAI26120901 and JAI26120902; IGP series A26120200012T12S (Replaced) and A26120200022T12S; IGP threshold restored to 10%; Public Verify limit currently 20 tries per 24 hours (restore to 3 in Phase 8 or 27).

**Not created (blocked):** closed months, payout lists, clawbacks, allowance reviews, seller applications.

**Left for Phase 27:** deactivate and archive all QA staff and seller accounts, restore the Public Verify limit to 3 searches per 24 hours, then (after the owner approves) delete the QA business records with a dry run first.

**Cleanup done (2026-12-02, owner approved).** `scripts/cleanup-qa1202-staging.ts` removed the QA business records, 18 QA accounts, 7 QA staff, 11 members and 18 Firebase sign-ins (dry run first). Left in place on purpose: the 290 audit events (append-only), the issued-number reservations, Orlando's account and the 10 departments. Public Verify is back to 3 searches per 24 hours.
