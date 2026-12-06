# QA1204E2E findings

Deployment `dpl_2Vt2SBWquxPEcir4pU1KfUvYw6Va`. Recorded 2026-12-04. Hosted and local evidence are identified below.

## QA1204-001 — Staging pages omit browser framing controls and CSP

- **Severity:** Medium hardening gap. **Case:** P26-11. **Actor:** Signed out. **Status:** Confirmed, known coverage gap.
- **Reproduce:** Read the HTTP response headers for `/`, `/help`, `/login`, and `/login/sales` on the approved staging alias.
- **Expected:** Record the presence of CSP, X-Frame-Options and HSTS per P26-11. Missing controls remain visible for the release review.
- **Actual:** Each response was HTTP 200 with HSTS. Neither `Content-Security-Policy` nor `X-Frame-Options` was present on the sampled responses. This check establishes the observed headers only.
- **Evidence:** `curl.exe -sS -D - -o NUL` on all four URLs. No application change made.

## QA1204-002 — Two isolated hierarchy tests select an inactive manager

- **Severity:** Medium QA fixture issue. **Coverage:** PS-04 and P6-20, with related referral coverage in QA-003. **Environment:** Disposable `demo-afhomes` emulator.
- **Reproduce:** Seed the disposable emulators and run `npm run test:emulators`. The targeted retest was `node node_modules/vitest/vitest.mjs run --no-file-parallelism src/server/services/sales-network.test.ts` with `AFHOMES_REQUIRE_TEST_EMULATORS=1`.
- **Expected:** The referral issuance and OST-to-SM conversion cases start with an eligible manager so they reach the intended assertions.
- **Actual:** Both fail at setup with “The receiving manager must be active and eligible: accredited, and not suspended, resigned or terminated.” They fail before referral and conversion behavior is asserted. The focused suite repeated both failures.
- **Cause:** Both tests select the first SM returned in ID order and reuse that seller's parent. The actual fixture query found that parent was an inactive SSM with a recorded end date of 2026-09-20. The eligibility guard rejects that ended parent. Ensure these positive tests choose an eligible fixture when work on the test source is authorized.

## Environment and casebook differences

- **P0-01:** Vercel labels the CLI build with parent SHA `525fc67` and `gitDirty=1`. It serves the newer hotel copy and matches the saved deployment ID. The available manifest contained Vercel build output and `.vercel` input, with no exact source manifest. Current project configuration and separate direct service checks agree on the expected staging target, but Vercel hides deployed Firebase server values. This is a staging-write blocker and has no application failure classification.
- **P1-02:** Existing casebook still asks that `/offers` load. Existing approved retirement expects a 404, verified in this run under P1-07 and QA-001. The casebook remains unchanged.
- **P1-10:** Contact shows the published phone and email and asks visitors to confirm office hours. Its expected badge is documented for the Home hero. This also matches both prior staging runs. Contact badge placement is a casebook discrepancy.

## QA1204-003 — Decimal search-limit input is converted to a different whole number

- **Severity:** Medium. **Case:** P2-03. **Environment:** Vercel staging. **Role:** Super Administrator.
- **Reproduce:** In Settings → Public Verify, enter 1.5 as the search count, add a test reason, and click Save limit once.
- **Expected:** Reject the input with the range message for a whole number from 1 to 20.
- **Actual:** Input changed to 15, then confirmation offered 15 searches per 24 hours. Zero and 21 were correctly refused.
- **Evidence:** Chrome displayed “Each device will get 15 searches every 24 hours.” I canceled the dialog and reloaded. The active value remained 3 searches per 24 hours.
- **Cause:** The panel strips every non-digit before storing the value, then validates the changed number. Application source was not edited.

**Fix (2026-12-04):** `verify-limit-panel.tsx` no longer strips non-digits; the raw value reaches `verifyLimitProblem`, which rejects decimals with the existing range message. Added `verify-limit-panel.test.tsx`; it passes. Staging retest is pending deployment.

The deployment discrepancy above was later explained by upload timing. Vercel created the dirty CLI build before the hotel change was committed. Separate verification matched the live application's published records to the expected staging service exactly. See the latest checkpoint in [run-log.md](run-log.md).

## QA1204-004 — Turnstile container exposes an ARIA label without a role

- **Severity:** Low accessibility. **Case:** X-A11Y, both sign-in pages. **Actor:** Signed out. **Status:** Confirmed.
- **Reproduce:** Open `/login` or `/login/sales` after the page renders, then run an axe-core 4.12.1 audit.
- **Expected:** A labelled custom widget uses a permitted ARIA role, or omits the label.
- **Actual:** `aria-prohibited-attr` on `.turnstile-widget`: `aria-label` on a `div` with no valid role.
- **Cause:** `src/shared/components/turnstile-widget.tsx` line 84 renders `<div ... aria-label="Robot check" />`.
- **Evidence:** axe-core 4.12.1, one node on each sign-in page. No application change made.

## QA1204-005 — Primary gold button text is below WCAG AA contrast

- **Severity:** Low accessibility. **Case:** X-A11Y, both sign-in pages. **Actor:** Signed out. **Status:** Confirmed.
- **Reproduce:** Run an axe-core 4.12.1 audit on `/login` and `/login/sales` after the page renders.
- **Expected:** Normal 14 px text meets a 4.5:1 contrast ratio.
- **Actual:** White text on the gold button (`#b08328`) measures 3.42:1 on both pages.
- **Evidence:** axe-core 4.12.1, `.tw:group/button`. No application change made.

**Audit method note:** An axe run started before hydration produced false positives on `/help` (missing H1 and header contrast) while the page was still loading. Re-running after the H1 rendered returned zero violations. Future audits must wait for rendered content before recording findings.

## QA1204-006 — Clerk cannot enter a new seller

- **Severity:** MAJOR, permission too strict. **Cases:** P6-01 (failed), P6-03 (blocked). **Actor:** Clerk (`Clerk Qastaging`). **Status:** Confirmed.
- **Reproduce:** Sign in as the Clerk at `/login` (Staff portal). Open Sales Network. Only the Seller Applications tab appears; `/admin/sales-network/members`, `/registrations` and `/genealogy` all fall back to Seller Applications. Then POST a complete valid accredited-seller body to `/api/v1/members/accredited-seller`.
- **Expected:** Doc 03 section 9.1 and the permission matrix allow a Clerk to enter a new seller. The record is saved Pending and approved later by the Administrator or Super Administrator.
- **Actual:** No member-entry screen is reachable. The API returns 403 `forbidden` with "Sales Network changes are not allowed for this account." and correlation ID `46568faa-abf8-4e35-a001-a57524c37bde`. No record was created.
- **Cause:** `src/modules/identity/permissions.ts` gives the Clerk only the customers, sales, accreditation-registrations and stay-points modules and no Sales Network member-create operation. The interim-baseline comment covers customers, contracts and receipts, not sellers.
- **Impact:** The Clerk step of the two-step seller entry cannot be performed. An Administrator or Super Administrator must enter sellers directly, and the Clerk-versus-approver separation cannot be verified. Phase 6 seller fixtures are created through the Super Administrator instead, recorded as a workflow deviation.

**Authorization-order note:** `GET /api/v1/reports/collections` returns 422 for missing dates and 403 only with valid dates. A Clerk also receives 200 with an empty list from `GET /api/v1/departments`. Neither exposes data; recorded as an ordering inconsistency, not a defect.

## QA1204-007 — Administrator cannot complete an accredited seller entry

- **Severity:** MAJOR, permission too strict. **Case:** P6-01 related (Administrator entry); P6-02 stays blocked. **Actor:** Administrator (`Admin Qastaging`). **Status:** Confirmed.
- **Reproduce:** Sign in as the Administrator. Open Sales Network → Add IST. Complete Personal, Address, Assignment and Accreditation steps, then open Review.
- **Expected:** Doc 01 authority rule and doc 03 section 9.1 allow the Administrator to enter a new seller; approval is a separate step.
- **Actual:** Review shows "Super Administrator Completion Required — Preview only. Super Administrator required." and the Create Seller button is disabled. The form can be filled but not submitted.
- **Cause:** `src/panels/admin/pages/sales-network-accredited-seller-dialog.tsx` line 431 disables completion for every non-Super-Administrator actor.
- **Impact:** Seller entry is restricted to the Super Administrator, contrary to the approved two-step Clerk/Administrator path. The Administrator can still approve, but cannot enter. Combined with QA1204-006, both entry roles named in the rule are unavailable, so seller creation must be tested through the Super Administrator only.

## QA1204-008 — A suspended seller is still offered and accepted as a parent

- **Severity:** MAJOR, business-rule and hierarchy integrity. **Case:** P6-06 (failed). **Actor:** Super Administrator. **Status:** Confirmed.
- **Reproduce:** Suspend SVD2 (`2027e258fe9043529a28b7795a5d92f7`) through `POST /members/{id}/status` with `{"status":"suspended"}`. The member reads back as `suspended`. Then request `GET /members/eligible-parents?designation=SSM` and create an SSM with `parentId` set to SVD2.
- **Expected:** A suspended member is not offered as an eligible parent, and the API refuses the create (doc 02 and doc 03 parent eligibility).
- **Actual:** SVD2 remained in the eligible-parents list. The create returned 201 and issued AA number `AAI26120024` to the new SSM (`97fbad3e43834b6c8fd9553b350dc0a5`) under the suspended SVD2.
- **Cause:** The parent check tests the accreditation record, which stays active when the member is suspended, instead of the member's own status.
- **Containment:** SVD2 was reactivated and the probe SSM was suspended. The probe and its issued number remain for cleanup approval. No other record was changed.
- **Evidence:** Member read-back `status: suspended`; eligible-parents response still contained SVD2; create response 201 with the AA number and parent id. No correlation ID on a success.

**Fix (2026-12-04):** `isEligibleReceivingManager` now requires the member's own status to be active before the accreditation check. Added a regression test for an active accreditation on a suspended member; the genealogy suite passes 11/11. Staging retest is pending deployment.

## QA1204-009 — Team Tree shows no members to the Super Administrator

- **Severity:** MAJOR, visibility. **Case:** P6-12 (failed); P6-13 and P6-14 stay blocked. **Actor:** Super Administrator. **Status:** Confirmed.
- **Reproduce:** Sign in as Super Administrator. Open Sales Network → Team Tree. Wait for loading, then click Show Leaders.
- **Expected:** The tree shows SVD1 → SSM1 → SM1 → OST1 and OST2, plus SVD2 and its branch.
- **Actual:** Counts stay at 0 Directors, 0 Senior Managers, 0 Managers and 0 Sellers, with "No members to show." The Members tab on the same screen lists seven members at the same time.
- **Cause:** Not determined. The tree appears to read a different scope or endpoint than the member list.
- **Impact:** Genealogy visibility cannot be verified for the Super Administrator, and the seller-scope tree cases cannot start. No record changed.

## QA1204-010 — Seller sees Add IST and Add OST although creation is denied

- **Severity:** MINOR, UI permission presentation. **Case:** P23-06 (partial). **Actor:** SVD1. **Status:** Confirmed.
- **Reproduce:** Sign in as SVD1 at `/login/sales`. Open Sales Network → Members.
- **Expected:** A seller is view only (doc 01 section 3.7); no create action is offered.
- **Actual:** Add IST and Add OST buttons are visible. The create API returns 403 "Complete Now requires Super Administrator authorization." No record is created.
- **Impact:** A seller can open a create flow they cannot complete. The server control holds; the UI should hide or disable the action.

## QA1204-012 — Stay Points Welcome Gift does not initialize

- **Severity:** MAJOR, points engine blocked. **Cases:** P14-01 (failed); P14-04 and later points cases blocked. **Actor:** Administrator/Finance. **Status:** Confirmed.
- **Reproduce:** Activate C-B, record the card claim on 2026-12-04, enter a ₱1,200 direct-operations bill, and approve it. Open Stay Points → Annual Points for C-B.
- **Expected:** Bronze shows five yearly tranches of 10,000 points (7,000 weekday / 3,000 weekend), the points start date (PAD) is set, and the verified spend counts toward the Year-1 period.
- **Actual:** The Annual Points view shows CARD CLAIM DATE "—" and "Yearly gift dates appear once the points start date is set." The API ledger has `padDate: null`, `tranches: []` and `entries: []` even after the bill is verified, while the membership record does hold `cardClaimDate: 2026-12-04`.
- **Impact:** The Welcome Gift, tranche release, refund and waiver cases cannot run. The claim date is stored on the membership but not consumed by the points view or ledger.

## QA1204-011 — New sellers have no default commission rates

- **Severity:** MAJOR, blocks VIP Number issuance and deal finalization. **Case:** P5-02 (failed). **Actor:** Clerk viewing the submitted C-S contract. **Status:** Confirmed.
- **Reproduce:** Create the seller chain, submit the Silver contract, then open the contract detail.
- **Expected:** Each seller defaults to the position standard (DSC 5% / DRI 2%, doc 08).
- **Actual:** A warning reads "Approved Commission Rates Needed" and names "QAEE OST Olive needs an approved VIP closing seller rate" and "QAEE SSM Sara needs an approved VIP referrer rate." The Rates tab shows no approved seller rates.
- **Cause:** The seller creation service seeds no commission rates; the rate must be set separately.
- **Impact:** The contract cannot issue its VIP Number until both rates are approved. The planned workaround is to set the rates from Commissions → Rates with a reason and recheck the contract.

---

## Remediation and staging retest (2026-12-05)

**Final deployment:** `dpl_3VsRM9szmiVvRzuRoeUXpyMiZDDW`, Ready, created 2026-12-05T17:00:47Z, serving `afhomes-platform.vercel.app`. Earlier builds in this run: `dpl_GbmaCBQHmVL5v9DTnrCGAhUc5es9`, `dpl_GZ12ZRVK8EtVxUGumK8LTMunoCN5`, `dpl_29YDD1jR6pLXAMvqhVSUFGf7G1iY`, `dpl_Cc4pjwQL1zb3df6C78swckpudbMt`, `dpl_EiFxmfEQ7FNap5f1AzZUUqSDTYxy` and `dpl_9ZL5UhT7trgw3rkGW2cZTSecYUtS`.

| Defect | Fix | Staging retest |
|---|---|---|
| QA1204-003 | The verify-limit field no longer strips non-digits; the existing range check refuses a decimal. Test `verify-limit-panel.test.tsx` passes 1/1. | **Blocked.** The page and API are Super-Administrator-only and no Super Administrator credential was available. The Admin account is refused. |
| QA1204-004 | The Turnstile container now exposes `role="group"`; a regression test asserts the labelled group. | **Pass.** Deployed and retested on the final build; axe returns zero violations on both sign-in pages. |
| QA1204-005 | The sign-in button uses the deeper gold `--color-accent-strong` (#8a6420); the brand gold stays elsewhere. | **Pass.** Retested on the final build; white text measures 5.35:1. |
| QA1204-006 | Added `sales-network.create`; the Clerk receives the Sales Network modules and the operation; `createAccreditedSeller` no longer uses the manager-only guard. | **Pass.** Clerk opened Members, saw Add IST/OST, and created pending `AAO26120027`; Admin approved it. |
| QA1204-007 | The entry dialog checks `sales-network.create`; the Administrator is no longer blocked. The accreditation status service now also allows the Administrator, matching doc 03 section 9.1. | **Pass.** Admin completed the dialog review step without the preview-only note and approved the pending seller. |
| QA1204-008 | `isEligibleReceivingManager` requires the member's own active status before the accreditation check; regression test added. | **Pass.** Suspended SVD2 was absent from eligible SSM parents and was restored. |
| QA1204-009 | The Team Tree derives its authorized ids from the same record scope as the member list; the session snapshot's empty id list no longer filters everyone out. | **Pass.** Tree shows 2 Directors, 3 Senior Managers, 4 Managers and 3 Sellers with names. |
| QA1204-010 | The Add IST/Add OST actions now require `sales-network.create`, which sellers do not hold. | **Pass.** OST1 sees no Add actions; a valid create request returns 403. |
| QA1204-011 | New sellers receive VIP DSC/DRI rates from the approved position standards; a missing standard stays unset instead of inventing a figure. | **Pass.** `AAO26120026` received 500bp DSC and 200bp DRI with matching standards. |
| QA1204-012 | The ledger now projects the yearly gift schedule from the deemed PAD while keeping the PAD itself unset; the claim date is shown. | **Pass.** C-B shows the 2026-12-04 claim date and five tranches due 2028-12-04 to 2032-12-04, all unreleased. |

**Additional confirmed defect fixed:** the Administrator could enter a seller but could not approve the pending accreditation, because `updateAccreditationStatus` and `issuePendingAccreditation` were Super-Administrator-only. Both now accept the Administrator as doc 03 section 9.1 requires. The stale integration test that asserted the denial was updated.

**Residual issues found during retest:**
- A cancelled contract keeps its VIP Number string and the schema has no cancelled-number status; the issued number is never reused. P17-06 is recorded as partial.
- C-X cancellation recorded a forfeited snapshot of PHP 21,000, then Finance could still refund the PHP 11,000 installment. The reservation fee itself was correctly refused. This needs an owner decision on whether post-cancellation refunds are allowed.

---

## Cleanup inventory (dry run, 2026-12-05)

**Applied 2026-12-06.** The owner approved the full clean slate, including the audit purge and the owner-named rejected test customer. This inventory is retained as the approved pre-delete list; the applied result is at the end of this section. The following tagged records were the cleanup set. Items marked **preserve** were not renumbered.

**Sellers and accounts**
- QAEE SVD Victor `0251f622f5ae40d3b592961b5ffec2c3`; QAEE SVD Vilma `2027e258fe9043529a28b7795a5d92f7`; QAEE SSM Sara `6128f546787d435690e0f9da193721ee`; QAEE SM Miguel `01d3566243024aacbce4bb6fe8f061a0`; QAEE OST Olive `8d6e3a92ddc84c21b024be4d47316211`; QAEE OST Oscar `79bea206c7a44aa99c8c9fbc2d7877b1`.
- QAEE OST Applicant `ce4cb57454f641f38b0783dcece9b6d0` (`AAO26120025`); QAEE Default Rate Seller `0603641b31d04d2f99592549aab1e329` (`AAO26120026`, account `ed40032030a44ff28e75d0d5673f58bc`, accreditation `41b21b2795bb4c8ea93b386b374604aa`); QAEE Clerk Entered `c6e491ac7c1b4a2aabb902d57bce3665` (`AAO26120027`, account `726909b8d6f1427f84b9b1c346d42b4b`, accreditation `16fbf738a22349c9b1dcbbdba6b5fffb`).
- Suspended probe SSM `97fbad3e43834b6c8fd9553b350dc0a5` (`AAI26120024`). QAEE HR Made (deactivated), the QA department/role and the six QA staff accounts from the earlier approval list.

**Customers, contracts and sales**
- C-S: customer `5ddde285af95440a87684d71579cea53`, contract `5300da4193be40438d6ea57e152935cc`, sale `0de3abf8d8eb49f99347238a230b9143`.
- C-B: customer `6543b2229a944569976360b2a2e0d35c`, contract `bbdb024fb5a745e397f386564110ed33`, sale `ed4f98715b19422da2786b0c82a3557f`, membership `a88fc74859914a5ba29e9ed4c1afd28a`.
- C-G: customer `9e4f7608c1424627b63aa897227fbb6f`, contract `9a133fe05c2248d58ecbe4c2caab9c75`, sale `8af8af3c66c847ba9538903af30299ac`.
- C-N: customer `436ebf04da2e415593f780aa13aed91a`, contract `b43c07278b064fef9989fc277ace5374`, sale `673bc6d022cb4b58a822e6ffcc1e13fe`.
- C-R: customer `ef2079df00d941c18ebe80764497a0a8` (rejected).
- C-X: customer `ab9216d930cd4bba94e065d8f5b4322a` (`2026-9006`), contract `3fad8cb838ba447d8fab6be3e7a41ea4`, sale `17e3034fc4e94937bd1a2f151826cdeb` (cancelled).
- Imported drafts: `a7e8936e0b6f4f3586d62ddd40378366`, `28b69139dfe148fe81c0d2e95860e8b6`, `77d3e16f930e44bfa2163a138366edbf`; import jobs `c07046b36cc545a5963eb61e58ced518` and `1cdfee62ce7a4556979c2d0db6d5f701`.
- Blank seller draft `eea6dc5748064cd18b35cb3e3b6307e6` (owned by OST1); owner customer `ec8aed74f1534548abaee5869cbd71f5` was created by the Super Administrator during the QA run and **was deleted under the 2026-12-06 full-clean-slate approval**, together with its ID image.

**Payments and financial records**
- C-S: QA1204E2E-S-002 `abaeb8ace2c8491bba1ccb6c43b87603`, S-003 `8df9e72f0d8540d080e39ccd2ddd2cc8`, reservations `645be666ce1e44e6b87ef30a2a47a140` and `bcd5fd4a99394fc89df5011c6a9b84de`.
- C-B: B-001 `e9e19f7c97da4053bad2a789ec41a1d6`, B-002 `3726cb5739d8428bb95cf11ad416e543`, B-003 `f28c4854d90d440aa1b74b6c1884b724`.
- C-G: G-001/G-002 plus G-003 `e33122ed4216482ca94fb618c7305708` and G-004 `d7768f245d3d40d68ac0848c02be062c`.
- C-N: N-001 `764d456ffb584c5793ab12027349fe16`, N-002 `643e17cf45654fb39fa21f03819b43f2`.
- C-X: X-001 `4ab60ecd0d374ba3bc2d7d072304005b`, X-002 `e88e118db70b4761904fac7b9c1e513f`.
- Reconciliation entries for 2026-11 (5), the SM1 December allowance review, and the SVD1 addendum date 2026-12-05.

**IGP and imports**
- Project `6257e2ee78dd466c81dbd48bbdb4ddd6`; units `86419f46125b40e5836243a039706195` and `fbae3a3064f94b7fa0480c9032d56447`; sale `a4481e5f17a144cfbf118176f4700afb` (cancelled); history batch `bd967e80aeff46ddb246f523269bdffb`.
- Receipt history batches `5a52522f3d55405cb0712408e35e830b` (signed off) and `50136a9ff2974ae0a79e25dbf93ac2f8` (rejected).

**Catalog and content fixtures from the earlier approved list**
- Tier level `QA1204E2E Level`, payment plan `QA1204E2E Plan`, program category `QA1204E2E Category Edited`, mis-scoped plan `QA1204E2E Gold Price Test`, unpublished experience `573620583a5542c28f5a58ad10a44faf`, QA department/role/staff/accounts, and the tagged QA outlets/list values.

**Number handling after cleanup**
- The 48 `issued_number_reservation` rows keep every AA and VIP number reserved. Their source rows were removed.
- Customer numbers and IGP/JA&D numbers have no reservation table. Their source rows were deleted, so the staging allocators can issue those values again. If reuse must be impossible, a reservation or tombstone mechanism is a separate design change.
- The closed month `2026-11` and its lock were kept. The audit events were purged under the owner's 2026-12-06 approval.
- The owner account `orlandodelacruz.afhomes@gmail.com` and its Super Admin link were kept.

**Deletion status:** applied on 2026-12-06. See the result below.

### Applied cleanup (2026-12-06)

- Dry-run counts matched exactly: 22 accounts (21 QA), 8 staff (7 QA), 14 members, 11 customers, 7 contracts, 7 sales, 17 payments, 5 commissions, 11 rates, 14 accreditations and 14 numbers, 943 audit events and 48 reservations.
- The first apply transaction rolled back on post-count checks because 116 idempotency rows and the QA product were not reached by the planned cascades. Nothing was committed. A corrected pass deleted all 271 idempotency rows and the Q9 product explicitly and committed.
- Deleted: 943 audit events; 11 customers and their cascaded contracts, sales, payments, adjustments, membership and resort spends; 14 members and their cascaded commissions, rates, accreditations, numbers, allowance review and IGP accreditations; 21 QA accounts and 21 role assignments, 10 status events and 271 idempotency rows; 7 QA staff; the QA department and role; the QA tier and product; 3 QA payment plans; 1 QA category; 1 QA experience; the open December lock; 2 import jobs and 6 rows; 1 IGP project, 2 units, 2 sales, 2 accreditations and 1 history batch; 2 receipt batches; 2 unmatched receipts; 5 reconciliation entries; and 1 registration application.
- Firebase: 21 QA sign-ins deleted; the owner sign-in remains. Supabase: 3 receipt files and 1 customer ID image deleted; the owner avatar remains.
- Number reuse: the 48 AA/VIP reservations remain. Customer numbers `2026-9001` to `2026-9006` and IGP/JA&D numbers are not covered by a reservation table, so the staging allocators can reuse them. This is a staging-only consequence of the full clean slate.
- Final SQL counts: 1 account, 1 staff, 1 role assignment, 10 departments, 1 department role, 3 products, 3 tiers, 4 payment plans, 20 reference entries, 3 experiences, 2 outlets, 8 print templates, 8 position rates, 48 issued-number reservations, 1 closed month and 1 month lock. Customers, contracts, sales, payments, members, memberships, commissions, accreditations, imports, IGP records, idempotency rows and audit events are all 0.
- Settings remained at 3 public Verify searches per 24 hours and an IGP threshold of 10%. The November month stayed closed.
- Verified independently with SQL, Firebase Auth and Supabase storage, then in the owner's Chrome session: Customers 0, Sales ₱0.00 with 0 sales, Finance 0 receipts, Commissions 0, Membership 0, Stay Points 0, Sales Network has no members, Organization shows only Orlando, Audit Logs 0 and Reports ₱0.00.
- **Security finding:** staging `public.audit_event` had no append-only trigger at cleanup time (`pg_trigger` returned none). The owner-approved purge was therefore a direct delete. Applying `dataconnect/security/audit-append-only.sql` to staging remains a separate task.
- A local SQL and file backup is in the approved temp folder outside the repository. No Git staging, commit or push was performed.

---

## Remediation of the open findings (2026-12-06)

Fixed in the working tree. Nothing is deployed or committed, so every staging retest is pending deployment.

| Item | Fix | Status |
|---|---|---|
| QA1204-001 | `next.config.ts` now sends `X-Frame-Options: SAMEORIGIN` and `Content-Security-Policy: frame-ancestors 'self'` on every route. A full script and style policy is a later task, because it needs Turnstile, Firebase and Next inline-script testing. | Verified on staging: both headers present on the sampled sign-in pages. |
| QA1204-002 | The referral and OST-to-SM conversion tests in `sales-network.test.ts` pick an SM whose parent is active (`activeParentSm`). Test source only. | Fixed locally. Emulator rerun recorded in the run log. |
| QA1204-004 | `turnstile-widget.tsx` gives the labelled container `role="group"`. | Verified on staging: both sign-in pages render the group and axe returns zero violations. |
| QA1204-005 | The Sign In button uses the deeper gold `--color-accent-strong` (#8a6420, about 5.4:1 with white). The brand gold stays elsewhere. Owner choice, 2026-12-06. | Verified on staging: white text measures 5.35:1. |
| P17-06 refund | `adjustPayment` refuses a refund on a cancelled contract (409 `contract_cancelled`). A reversal for an entry error still works. Owner ruling 2026-12-06 in doc 07 item 5 and the decision register. | Verified on staging: the C-X refund attempt returned 409 `contract_cancelled`. |
| P17-06 VIP status | `vipNumberStatus` shows "Cancelled" beside the VIP Number of a cancelled contract (doc 06 section 7.1). Derived from the contract status, with no database change. | Verified on staging: C-X shows `26120500013B1T04S · Cancelled`. |

Still open and not in this change: the QA1204-003 staging retest (needs a Super Administrator credential), the IGP receipt verification and commission release features, and the owner-only items in the release-readiness file.
- Unmatched receipts: QA1202-U-001 `cea78b5403db46cebc91d6fabeab0d65` (matched to C-G, payment `b51e8bc388a149cc85c817bead718f1c`) and QA1202-U-002 `540ede6994364b7dac39c7e4fd076ff3` (rejected).

---

## Public-page accessibility recheck with axe 4.14.0 (2026-12-06)

The 2026-12-04 audit used axe 4.12.1. The repository now has axe 4.14.0, which adds the label-in-name rule. Re-running it on the six X-A11Y pages found one real issue and some false alarms.

### QA1206-001 — Visible link text is not part of the link's accessible name

- **Severity:** Low accessibility (WCAG 2.5.3 Label in Name). **Case:** X-A11Y. **Actor:** Signed out. **Status:** Fixed locally and deployed.
- **Reproduce:** Run axe 4.14.0 on `/`, `/help`, `/vip-privilege` and `/contact` after the page renders. Rule `label-content-name-mismatch`.
- **Actual:** The header brand link (all four pages) and the four Home feature-card links. The brand link's visible text was "AFHomes" and "Group of Companies" with no space between them, and the feature-card `aria-label` left out the visible description.
- **Fix:** A real space between the two brand name parts in `src/shared/components/site/site-header.tsx` (the column layout hides it). The feature card link in `src/shared/components/site/site-feature-card.tsx` takes its name from its visible text, with no `aria-label`. The test in `site-chrome.test.tsx` was updated.
- **Verified:** Zero violations on all six pages on staging build `dpl_8ZWcTWZoEmp2z5AXWnp7wKZJc3nY`, and on the four public pages locally.

### Not defects: colour-contrast flags during the reveal animation

axe also flagged `color-contrast` on Home feature cards and the VIP Privilege gold card, for example `#f0f1ed` text at 1.08:1. Those blocks fade in as they scroll into view, and axe measured them while still faded. With the gold card in view its heading is `rgb(14, 43, 32)` at opacity 1 and axe reports no contrast violation. Future audits must scroll each section into view, wait, then run axe, or exclude `color-contrast` on animated blocks and check it in view.
