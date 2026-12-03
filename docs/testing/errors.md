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

## QA1202R2 staging retest — 2026-12-03

A separate staging retest of the locally fixed findings began on 2026-12-03 after the owner authorized deployment of the fixed revision and the `Member.referralCode` schema change. The owner signed in as Super Administrator and the authenticated retests ran. Role-limited cases remain blocked pending the role sign-ins.

| Item | Value |
|---|---|
| Run tag | QA1202R2 |
| Target | `https://afhomes-platform.vercel.app` |
| Deployment | `dpl_8GiZZm69WKp5aTcfS57W3Awp3T2p` (`afhomes-platform-7xwkmjthn-orlando-solutions.vercel.app`) |
| Git commit | `247d2d7` (clean archive; the dirty snapshot was excluded) |
| Database | Firebase `afhomes-staging`; SQL Connect `afhomes`, `asia-east1`; Cloud SQL `afhomes-staging-instance` |
| Schema | `member_referralCode_uidx` applied; `dataconnect:sql:diff` reports an exact match; connector `server` deployed |
| Sign-in | Super Administrator completed with `orlandodelacruz.afhomes@gmail.com`; role sign-ins still pending |
| Owner account | Email changed 2026-12-03 from `orlandodelacruz@afhomes.com.ph` to `orlandodelacruz.afhomes@gmail.com` in the staff record, linked account and Firebase Auth user; reset email sent to the Gmail address |
| Results | QA1202R2 section in [run-log.md](run-log.md) |

Retest status: **QA-001, QA-003 to QA-020 are fixed on staging, except QA-002**. **QA-002 still fails** on the 2026-12-03 verification deployment: an unknown or archived experience returns HTTP 200 while rendering the not-found screen. A corrected local proxy fix is prepared and awaiting owner review and deployment. Role sessions were exercised through temporary QA sessions in the earlier run; owner browser role sign-ins remain blocked.

The five fixes were deployed for verification in `dpl_Hpx1UCjSQL9GV8RDYFG96WCgNNUS` (commit `1509b51`, alias `https://afhomes-platform.vercel.app`). QA-020 was then verified with temporary QA staff sessions. The full results are in [run-log.md](run-log.md#staging-retest-of-the-five-fixes-2026-12-03).

## Summary

The table below records the status after the 2026-12-03 staging retest of the five fixes.

| Severity | Verified on staging | Not verified | Total |
|---|---:|---:|---:|
| CRITICAL | 0 | 0 | 0 |
| MAJOR | 13 | 0 | 13 |
| MINOR | 6 | 1 | 7 |
| COSMETIC | 0 | 0 | 0 |
| **Total** | **19** | **1** | **20** |

Only QA-002 remains unverified; its first staging fix returned HTTP 200 and a corrected local fix is pending deployment. The earlier 2026-12-02 local fixes are recorded in [fixes/implementation-log.md](fixes/implementation-log.md); the 2026-12-03 local fixes are in [run-log.md](run-log.md#local-fixes-for-qa-002-and-qa-017-to-qa-020-2026-12-03). A finding stays verified only after its staging retest on the approved deployment.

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
- Retest 2026-12-03: `/offers` returns HTTP 404; no Offers link appears in the header, footer or mobile menu of the public pages checked.
- Status: Fixed — verified on staging 2026-12-03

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
- Retest 2026-12-03: `GET /experiences/does-not-exist` and a unique unknown slug both returned HTTP 200 (`x-vercel-cache: HIT`), while the browser rendered the 404 screen. `/blog/does-not-exist` returned 404, so the routing mechanism can return the correct status.
- Local fix 2026-12-03: `src/proxy.ts` now checks a single-segment `/experiences/{slug}` against `GET /api/v1/public/experiences` before the PPR page can commit its 200 shell; an unknown or archived slug rewrites to `/_not-found`. The page itself is unchanged. Evidence: `src/proxy.test.ts` 3/3; production build passed; local `next start` against the disposable test emulators returned 404 for `/experiences/does-not-exist` and an archived slug, and 200 for `/experiences/smart-wellness-hotel` with the standard "Page not found" screen for the unknown ones.
- Staging retest 2026-12-03: **FAIL** on `dpl_Hpx1UCjSQL9GV8RDYFG96WCgNNUS` (commit `1509b51`). `GET /experiences/does-not-exist` returned HTTP 200 with `X-Matched-Path: /_not-found`; a unique unknown slug and the archived `qa1203-retest-experience` also returned 200 while rendering "Page not found". The published `/experiences/smart-wellness-hotel` and the newly published QA1203 experience returned 200. The proxy rewrite runs, but the not-found status is not preserved on Vercel.
- Cause: the rewrite reaches the internal `/_not-found` route, but that route is served with HTTP 200 when reached through the rewrite. A correction must return an explicit 404 status with the not-found content, or make the page resolve the slug before it streams.
- Correction 2026-12-03: `src/proxy.ts` now fetches the not-found page HTML and returns it directly with HTTP 404 and `cache-control: no-store`, instead of rewriting to `/_not-found`. Evidence: `src/proxy.test.ts` 3/3, including an assertion on the 404 status and body; TypeScript, lint and production build passed; the local production server returned 404 for an unknown slug and for an archived slug, and 200 for a published slug. Awaiting owner commit and deployment; the staging result above remains failed.
- Status: Open — staging retest failed 2026-12-03 (unknown and archived pages return HTTP 200)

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
- Status: Fixed — verified on staging 2026-12-03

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
- Status: Fixed — verified on staging 2026-12-03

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
- Status: Fixed — verified on staging 2026-12-03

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
- Status: Fixed — verified on staging 2026-12-03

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
- Status: Fixed — verified on staging 2026-12-03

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
- Status: Fixed — verified on staging 2026-12-03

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
- Status: Fixed — verified on staging 2026-12-03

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
- Status: Fixed — verified on staging 2026-12-03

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
- Status: Fixed — verified on staging 2026-12-03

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
- Status: Fixed — verified on staging 2026-12-03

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
- Retest 2026-12-03: Approve Deal refused with "Record the approved DSC rate for Miguel Qasm" and no change; after a 500 bp DSC rate was recorded, the deal finalized and the VIP Number issued. The intended position-rate apply action returned 500; see QA-017.
- Status: Fixed — verified on staging 2026-12-03 (readiness block; position-rate apply is QA-017)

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
- Retest 2026-12-03: the Silver sale reached 96,000 (40%) while the VIP Number was blocked; after the DSC rate was recorded, VIP 26120300007S1T04S issued and the 12,000 DSC commission released without another receipt.
- Status: Fixed — verified on staging 2026-12-03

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
- Status: Fixed — verified on staging 2026-12-03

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
- Status: Fixed — verified on staging 2026-12-03

### QA-017 — Applying a position standard to a seller returns HTTP 500

- Severity: MAJOR
- Case: P5-06
- Role: Super Administrator
- URL: `POST /api/v1/commissions/position-rates/apply`
- Steps:
  1. Apply the SM/VIP/DSC position standard (500 bp, ADM-MEMO-2026-031) to SM1 with a service-terms reference.
- Expected: The standard is copied to the seller's personal rate and the action completes.
- Actual: HTTP 500 `internal_error` "Something went wrong. Try again."; no rate was saved.
- Evidence: `POST /api/v1/commissions/position-rates/apply` returned 500 with correlationId `bd530a85-3585-4dbb-8290-1b8232831240`; the Vercel runtime log for the same request is `[api bd530a85-...] Error`. The direct `POST /api/v1/commissions/rates` with the same 500 bp rate returned 201, so the seller and rate data are valid. The workaround was used to continue P10-15.
- Local fix 2026-12-03: `applyPositionRate` no longer sends `id` in the `CommissionRateSetting_Data` insert; the generated input rejects that field. Evidence: `src/server/services/commissions-f6.test.ts` position-standard case passes (6/6); it previously failed with `$d.id is not expected (did you mean details?)`.
- Staging retest 2026-12-03: **PASS** on `dpl_Hpx1UCjSQL9GV8RDYFG96WCgNNUS` (commit `1509b51`). Applying the SVD/VIP/DSC 500 bp standard to Qa Ratecheck returned 201 `{"ok":true}`; `GET /api/v1/commissions/rates` showed the seller's VIP DSC rate at 500 bp with `standardRateBp: 500`.
- Status: Fixed — verified on staging 2026-12-03

### QA-018 — Sale approval and finalization bypass the Approve Deal rate readiness gate

- Severity: MAJOR
- Case: P10-15
- Role: Super Administrator
- URL: `POST /api/v1/sales/{id}/approve`, `POST /api/v1/contracts/{id}/finalize`
- Steps:
  1. Prepare a Silver contract with closing seller OST1, who has no personal DSC rate.
  2. Submit the contract, then call the sale approval and contract finalization routes directly.
- Expected: Every approval path refuses while the required seller rate is missing, as the Approve Deal route does.
- Actual: The sale approval returned 200 and set `approval`, and contract finalization returned 200 with status `finalized`. The contract then carried `missingCommissionRates: [{ memberName: "Olive Qaostone", role: "DSC" }]` and the VIP blocker. The intended `POST /api/v1/contracts/{id}/approve-deal` on a different deal correctly returned 409 `rate_missing`.
- Evidence: sale `74f784462c024a51bd7c0786b6885fe3` and contract `fe71eb5e633d457ea028696f6305a526`; direct finalization before rates; later rate application issued VIP 26120300007S1T04S and released the DSC commission.
- Local fix 2026-12-03: new sale- and contract-specific guards check approval permission and record scope first, then reuse the Approve Deal cancellation and missing-rate checks at the direct routes. A caller who may not approve gets 403 before any rate state is read; a finalized contract keeps its idempotent retry behavior. Evidence: `src/server/api/deal-approval-bypass.test.ts` 3/3 (two rate-gate cases, previously 200 instead of 409, and a permission-order case, previously 409 instead of 403); the serial emulator suite passed 170/170.
- Staging retest 2026-12-03: **PASS** on `dpl_Hpx1UCjSQL9GV8RDYFG96WCgNNUS` (commit `1509b51`). With Qa Approvecheck carrying no DSC rate, direct `POST /sales/{id}/approve`, `POST /contracts/{id}/finalize`, and `POST /contracts/{id}/approve-deal` each returned 409 `rate_missing`; the sale stayed pending with `approval: null` and the contract stayed `submitted`.
- Status: Fixed — verified on staging 2026-12-03

### QA-019 — New Experience says a save publishes, but creates a draft and offers "Restore"

- Severity: MINOR
- Case: P4-16
- Role: Super Administrator
- URL: Settings → Experiences → New experience
- Steps:
  1. Open New experience and read the hint.
  2. Fill a valid record and choose Create Experience.
  3. Open the row's actions.
- Expected: The hint and the available action match the actual state.
- Actual: The dialog says "A valid save publishes the experience on the public website", but the record is created with `published: false` (Draft), and the action offered is "Restore" rather than "Publish". Restore does publish it after confirmation.
- Evidence: `GET /api/v1/experiences` returned `published:false` immediately after creation; the table state was Draft; the actions menu showed Edit/Restore. The public page and API were empty until Restore was confirmed.
- Local fix 2026-12-03: New Experience now says a valid save creates a draft and the row action is "Publish" instead of "Restore"; the dialog is explicit that publishing is a second step. The new-record behavior stays Draft by design. Evidence: `experience-publication.test.ts` 3/3; TypeScript check and the production build passed.
- Staging retest 2026-12-03: **PASS** on `dpl_Hpx1UCjSQL9GV8RDYFG96WCgNNUS` (commit `1509b51`). The New Experience dialog said the record is saved as a draft; Create Experience produced "Experience saved as a draft."; the row action was Publish; the confirmation title was "Publish QA1203 Retest Experience?"; the published page returned 200. Archive hid the public page and removed it from the public API. The archived page's HTTP 200 is the separate QA-002 status defect.
- Status: Fixed — verified on staging 2026-12-03

### QA-020 — Role read APIs return an empty 200 instead of 403 for modules the role does not hold

- Severity: MINOR
- Case: P23-03, P23-04, P23-05
- Role: HR, Finance, Clerk
- URL: `GET /api/v1/customers`, `/api/v1/members`, `/api/v1/staff`, `/api/v1/commissions`
- Steps:
  1. Sign in with the HR, Finance and Clerk QA sessions.
  2. Call a read endpoint for a module the role does not hold.
- Expected: Doc 01 and the QA plan P23: the menu is hidden and the API returns 403.
- Actual: The menu modules are correct (HR only dashboard/departments/staff; Finance only finance/commissions/membership/stay-points/redemption/reports; Clerk has no commissions module), but the read APIs return 200 with an empty list. HR saw 0 customers and 0 members; Finance saw 0 staff and 0 members; Clerk saw 0 commissions. No records were disclosed.
- Evidence: session module lists from `/api/v1/session`; endpoint statuses 200 with `items: []` for the cross-module reads; rates, audit and settings correctly returned 403.
- Local fix 2026-12-03: new `requireAnyModule` server check. `GET /customers` now requires `customers`, `GET /staff` requires `staff`, and `GET /commissions` requires `commissions`. `GET /members` allows `sales-network` or `customers`, because Customer Management legitimately needs seller choices; HR and Finance still receive 403. Evidence: `src/server/api/permission-reads.test.ts` 4/4, previously four 200 responses instead of 403; the serial emulator suite passed 170/170.
- Staging retest 2026-12-03: **PASS** on `dpl_Hpx1UCjSQL9GV8RDYFG96WCgNNUS` (commit `1509b51`) with temporary QA staff sessions. HR: `/customers` 403, `/members` 403, `/staff` 200. Finance: `/staff` 403, `/members` 403, `/commissions` 200. Clerk: `/commissions` 403, `/customers` 200, `/members` 200. Super Administrator: all four reads 200. Regular browser role sign-ins were explicitly deferred by the owner on 2026-12-03.
- Status: Fixed — verified on staging 2026-12-03

## Coverage gaps

Cases that could not be tested live (result GAP), with where they should be covered instead.

## Cleanup

QA records created and numbers issued so far (run tag QA1202; staging `afhomes-staging`). Reservations stay permanent unless the owner approves a staging-only reset.

The separate QA1203 retest records created on 2026-12-03 (three QA staff/accounts, two sellers, two customers, one contract/sale, one archived experience and the two AA numbers) are listed in [run-log.md](run-log.md#qa1203-retest-records). A read-only dry run on 2026-12-03 counted 3 staff, 5 accounts, 5 Auth users, 2 members, 2 customers, 1 contract, 1 sale, 1 experience, 1 rate setting and 3 role assignments; 457 audit events, 2 AA reservations, the 10 departments, the closed November month and the owner draft are preserved. The owner approved cleanup **after QA-002 passes**; nothing has been deleted, and the archived experience remains until the 404 check succeeds.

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

### QA1202R2 records and issued numbers — approved dry-run and applied cleanup (2026-12-03)

The owner approved this exact list on 2026-12-03. The cleanup was applied with `scripts/cleanup-qa1202r2-staging.ts` after a dry run. The pre-existing Orlando draft customer `675b99b31307473cb28cb2f23513d857` and Orlando's account, staff record, roles and the ten departments were **not** in the list and were preserved. Audit events are append-only and were not deleted. The closed month `2026-11` is permanent; the cleanup did not reopen it.

| Type | Count | Exact records |
|---|---:|---|
| QA staff | 5 | Clerk Clara, Administrator Ana, HR Hugo, Finance Fe, Multi Role; emails `+qa1202r2-clk, adm, hr, fin, multi@gmail.com`. |
| QA accounts | 10 | The five staff accounts above plus seller accounts for SVD Victor, SSM Sara, SM Miguel, OST Olive and SM Oscar. |
| Members / accreditations | 5 | Victor Qasvd (AAI26120011), Sara Qassm (AAI26120012), Miguel Qasm (AAI26120013), Olive Qaostone (AAO26110001), Oscar Qaosttwo (AAI26120015). |
| AA numbers reserved | 7 | AAI26120011, AAI26120012, AAI26120013, AAI26120015, AAO26110001, and the replaced AAO26120014 (Olive) and AAO26120015 (Oscar). |
| Referral codes | 4 | REF-HQNBR7S6 (Victor), REF-N9A62CAW (Sara), REF-WZ24G190 (Miguel), REF-C4A1A8M6 (Oscar). |
| Customers | 5 | 2026-0001 Qabronze Buyer, 2026-0002 Qasilver Buyer, 2026-0003 Nov Buyer, plus drafts `f25adf3e9c1f495cb543077af62b424a` (Bad1 Customer) and `a047b40b865c4e63beec3092625b2c7b` (Idretry Buyer). |
| Contracts | 3 | `a16879a9100748b3bf0f1c942c795abf` (Bronze), `fe71eb5e633d457ea028696f6305a526` (Silver), `75af359f0ae645f68a6408b41c6899a5` (November Bronze). |
| Sales | 3 | `f1c8afb263414cdc9fb1870bf687e73b` (Bronze, pending), `74f784462c024a51bd7c0786b6885fe3` (Silver, confirmed), `2cd6e6569bf2484b8a5f52847162dadc` (November, confirmed). |
| Payments | 7 | QA1202R2-B-001 (10,000), S-001 (10,000), S-002 (86,000), CLOSED-001 (5,000), NOV-001 (10,000), NOV-002 (44,000), NOV-003 (5,000). |
| Payment adjustments | 1 | 5,000 reversal on NOV-001, posted 2026-12-03. |
| Sale adjustments | 2 | Two QA sale adjustments linked to the QA sales. |
| Import batches | 2 | `a7fb488bcd084ece9c946820b2f4a849` rejected (2 rows); `3a8c44f6bd74415d9c015f553e3aca0e` signed off (1 imported receipt, 1 bad row skipped). |
| Imported receipts | 1 | QA1202R2-IMP-003 (12,000, 2026-12-01). |
| Commissions | 2 | Silver DSC 12,000 (released); November DSC 2,700 (paid). |
| Payout list | 1 | `53f9b5eb35f844dab7cf1f7b70eb8838`, November 2026, 2,700 paid and confirmed with QA1202R2-PAY-1. |
| Membership | 1 | `6ebaf5122a4d48838c8aceb54c5643e0`, Nov Buyer, active, card 26120300008B1C01S, claimed 2026-12-03, valid to 2033-12-03. |
| Closed month | 1 | 2026-11, closed 2026-12-03; sales 54,000, collections 54,000, released commission 2,700. |
| Reference entries | 2 | `ref-program-category-qa1202r2_category` (inactive) and `ref-program-category-qa1202r2_idempotent` (active). |
| Experience | 1 | `experience-qa1202r2-experience` (published). |
| Personal commission rates | 2 | Miguel Qasm VIP DSC 500 bp; Olive Qaostone VIP DSC 500 bp. |
| Customer ID files | 2 | `8334c0ad-4c19-4205-9d49-a2d6643f3dc2` (Bronze) and `51255b92-bed1-4f2e-bc96-6ffced2f19a6` (ID retry). |
| Payout evidence | 1 | QA1202R2-payout.png stored inline on the QA commission; no separate storage object. |
| IGP / JA&D | 0 | None created in this run. |

Dry-run total: **10 accounts, 5 staff, 5 members, 5 customers, 3 contracts, 3 sales, 7 payments, 1 payment adjustment, 2 sale adjustments, 2 import batches, 2 commissions, 1 payout list, 1 membership, 1 closed month, 2 reference entries, 1 experience, 2 personal rates, 2 ID files.** Issued numbers remain reserved: 5 current and 2 replaced AA numbers, 3 Customer IDs, 2 VIP Numbers, and no IGP/JA&D numbers.

**Applied result (2026-12-03):** the final live counts are 1 account, 1 staff, 10 departments, 1 customer (the owner's pre-existing draft), 0 contracts, 0 sales, 0 payments, 0 members, 0 memberships, 0 commissions, 0 payout lists, 0 import batches, 0 QA reference entries, 0 QA experiences, 1 closed month (`2026-11`), 430 audit events and 27 issued-number reservations. The two customer ID images were deleted and the ten Firebase Auth QA users were removed. The first apply pass stopped on the non-existent `Member_Data.accountId` field; the `--resume` pass completed the remaining member, staff, account, idempotency, reference, experience, file and Firebase deletes. The owner account, staff record, ten departments, audit history, reservations and the closed November month were preserved.
