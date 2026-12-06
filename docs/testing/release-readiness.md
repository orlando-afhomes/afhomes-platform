# AFHomes QA1204E2E release-readiness checkpoint

**Release readiness was not established.** The core money, seller, cancellation and month-end paths now pass on staging and no staging case fails, but 39 cases are only partial and 164 remain blocked by missing credentials, missing email access, unbuilt features, or rules that need an owner decision.

**Final deployment verified:** `dpl_9eFNKHYMkhjEQ8KK2ngA4Nr1Hfz6`, Ready, created 2026-12-06T03:20:30Z (11:20 Manila), serving `afhomes-platform.vercel.app`, built from commit `4ee779c`. It replaces `dpl_DHSWt22rXoFzBPfmMkTUGDKhFXgA` and removes the generated QA checklist from the uploaded tree; no application code changed.

| Measure | Result |
| --- | ---: |
| API operations mapped against the local codebase | 210 of 210 (the retired referral-lookup route was removed on 2026-12-06) |
| Inventory drift against current route exports | 0 (187 distinct operations plus 23 expanded actions) |
| Staging cases accounted for | 382 of 382 |
| Staging passed | 178 |
| Staging failed | 0 |
| Staging partially verified | 39 |
| Staging blocked | 164 |
| Staging not tested | 1 (P27-07 final reconciliation) |
| Staging not applicable | 0 |
| Staging completion (pass plus fail, divided by applicable cases) | 178 / 382 (46.6%) |
| Local full test suite | 1,287 passed, 113 skipped (emulator suites), 0 failed |
| Local emulator suites (disposable emulators) | 172 passed, 0 skipped, 0 failed |
| Local targeted regression suites | 53 passed, 0 failed |
| Local type-check | Clean |
| Local lint | 0 errors (3 pre-existing warnings in workflow scripts) |
| Production build of the deployed tree | Passed |

## Defects

| Defect | Status |
| --- | --- |
| QA1204-003 decimal search-limit input | Fixed and unit-tested; staging retest blocked by the missing Super Administrator credential |
| QA1204-004 Turnstile ARIA role | Fixed and verified on staging; axe returns zero violations |
| QA1204-005 gold sign-in button contrast | Fixed and verified on staging; white on the deeper gold measures 5.35:1 |
| QA1204-001 missing framing headers | Fixed and verified on staging; X-Frame-Options and CSP frame-ancestors are present |
| QA1204-002 fixture selects an inactive manager | Fixed (test source only); the emulator suite passes 172 of 172 |
| QA1206-001 link text not in the accessible name (axe 4.14.0) | Fixed and verified on staging; zero axe violations on six public pages |
| QA1204-006 Clerk cannot enter a seller | Fixed and verified on staging |
| QA1204-007 Administrator cannot complete a seller entry | Fixed and verified; the Administrator can now also approve the pending accreditation |
| QA1204-008 suspended seller accepted as parent | Fixed and verified on staging |
| QA1204-009 Team Tree empty | Fixed and verified on staging |
| QA1204-010 seller sees create actions | Fixed and verified on staging |
| QA1204-011 new sellers have no default rates | Fixed and verified on staging |
| QA1204-012 Welcome Gift does not initialize | Fixed and verified on staging |

## Verified on staging

- C-N completed: Non-Standard deal approved, PHP 50,000 verified (25%), VIP `26120500012S1T06N`, sale confirmed.
- C-X completed through cancellation: PHP 21,000 verified, VIP `26120500013B1T04S`, cancellation confirmed, sale reversed, reservation fee correctly refused as non-refundable.
- Financial holds: C-B hold set by a PHP 5,000 refund and cleared by a verified PHP 5,000 top-up.
- C-S reversals returned the sale to Pending and moved its released commissions to on hold.
- Month-end against the closed November period: backdated receipts counted in December, closed figures unchanged, reconciliation entries saved, switch remains Super-Administrator-only.
- Receipt history import: one batch signed off, one batch rejected with a duplicate row skipped.
- Customer import/export: three valid drafts, three invalid rows rejected, export audited and free of government ID/TIN fields.
- IGP: project/unit lifecycle, JA&D accreditation and negatives, live sale and Series Number, band 0, correction, threshold and grant-tier changes, history import, and cancellation.
- Reports and audit: all seven reports load; collections reconcile to PHP 382,000 gross, PHP 44,500 refunds/reversals and PHP 337,500 net; actor/module/action/date audit filters pass.
- Roles: Clerk, Administrator, Finance, HR, OST1, OST2, SM1 and SSM1 checks pass for their documented scopes; suspended-account sign-in could not be tested because the SUSP account is active.
- Sign-in hardening: HSTS, X-Frame-Options SAMEORIGIN and CSP frame-ancestors 'self' are present; the robot check is a labelled group; axe returns zero violations and the gold button contrast is 5.35:1.

## Remaining blockers

- No Super Administrator credential, so QA1204-003 and Super-Administrator-only settings/switch cases cannot be retested.
- No QA mailbox access, so P7-08 to P7-10 correction-link cases remain blocked.
- No payout list can exist while December is open; closing the current staging month is excluded by the QA plan, so P15-03 to P15-07 and P17-09 to P17-12 are gaps.
- IGP receipt verification and commission release are not built; P19-10, P19-11, P19-12 and P19-17 remain blocked.
- P14-07 waiver grant/refuse must wait for the 2028 PAD.
- P17-06 is resolved: refunds on a cancelled contract are refused with 409 `contract_cancelled`, and the contract page shows the issued VIP Number marked Cancelled. Issued numbers remain reserved.
- QA1204-001, QA1204-004 and QA1204-005 are fixed and verified on staging; no staging case fails. The remaining limits are the 40 partial and 164 blocked cases above.

## Cleanup

No bulk deletion was performed. Financial records and issued-number reservations are append-only and must stay for audit; most synthetic sales, payments, customers and sellers have no delete API. The exact tagged inventory and dry-run counts are listed in the run log for owner approval.

[Run log and evidence](run-log.md) · [Coverage matrix](coverage-matrix.csv) · [API mapping](api-inventory.csv) · [Findings](errors.md)
