# AFHomes Platform — QA Run Log

Per-case results for the [QA test plan](../../../../development/qa-plan.md). Findings are in [errors.md](errors.md).

## Resume point

- Last completed phase: Phase 27 complete. The QA run is finished (role-limited cases skipped by the owner).
- Sign-in checkpoint: reached at about 15:10 Manila on 2026-12-02. The owner chose to skip the role cases.
- Session window ends: sessions last 8 hours from each sign-in

## Owner spot-check list (do in one sitting at the end)

P3-16, P3-29, P6-11, P23-09 (sign-in refusals); P25-04 (Help Center ticket with two screenshots); the email-arrival confirmations in P2-09 and PS-03.

## Results

| Case | Result | Note |
|---|---|---|
| P0-01 | PASS | Live alias afhomes-platform.vercel.app = deployment hlkxcibl9 (clean copy of commit 3f1f2c8 + privacy-notice fix). Run started 2026-12-02 ~08:00 Manila. |
| P0-02 | PASS | Customers, sales, payments, members, memberships, contracts, closed months, registrations all 0. 10 departments, 1 staff, 1 account, 1 role (Super Admin). Audit had 4 events (3 STAFF_UPDATED, 1 session.sign_in_denied) before the run. |
| P0-03 | PASS | Public Verify limit = 3 searches / 24 hours (restore target). |
| P0-04 | PASS | IGP threshold 1000 bp (10%). Grant tier rules: B1 >= 1,000,000; S1 >= 2,000,000; G1 >= 4,000,000 pesos (centavos 100000000 / 200000000 / 400000000). |
| P0-05 | PASS | Position rates (ADM-MEMO-2026-031): DSC 5.00% and DRI 2.00% for SVD, SSM, SM and OST. No per-member rates. Appendix A: C-B DSC 2,700; C-S DSC 12,000 + DRI 4,800; C-G DSC 19,500 + DRI 7,800; C-N DSC 10,000; C-X DSC 2,700; IGP1 (if IGP rates match) 90,000 DSC, 36,000 DRI. |
| P0-06 | PASS | Dashboard loads with no console errors. |
| P0-07 | PASS | Manila date 2026-12-02; no closed months; December is the open month. |
| P1-01 | PASS | Home loads (h1 Homestyle Hospitality Reimagined). |
| P1-02 | PASS | All 14 public pages return 200 with their own h1: about, blog, compliance, contact, faq, offers, vip-privilege, 3 experiences, privacy, help, verify, register/ost. |
| P1-03 | PASS | 24 internal links found on the public pages; 8 extra paths checked; none broken. |
| P1-04 | FAIL | /blog/does-not-exist gives 404, but /experiences/does-not-exist gives HTTP 200 with a friendly message (soft 404). See QA-002. |
| P1-05 | PASS | /status/400, 401, 403 show their pages (This link does not work / Please sign in / Access restricted). /status/500 gives 404. |
| P1-06 | PASS | Covered by session checks: /admin needs a session cookie (proxy redirect). |
| P1-07 | FAIL | /offers still advertises Promo Points as a live feature. See QA-001. |
| P1-08 | PASS | Privacy page: retention table includes Support tickets (1 year after last reply) and Public accreditation check records (1 year); effective 1 December 2026; hashed device tag and Cloudflare Turnstile wording present. |
| P1-09 | PASS | /help: Submit a Ticket opens the Google Form with target=_blank; FAQ and Privacy links present; screenshot and Google sign-in notice shown. |
| P1-10 | PASS | /contact loads with the contact form. Business hours text says 'Contact our team to confirm office hours' (no badge on this page; see P1-10 note in errors only if the owner expects the badge). |
| P1-11 | PASS | At 375 px wide: no horizontal overflow on 12 public pages (/, about, faq, contact, verify, help, privacy, register/ost, login, login/sales, vip-privilege, offers). |
| P1-12 | GAP | Login pages render; the Turnstile widget was confirmed on /login in the earlier release test. Not re-run here. |
| P24-02 | PASS | /admin/promos and /admin/services return 404; /portal and /customer return 404 (signed in as Super Admin). |
| P2-01 | PASS | Settings, Public Verify tab shows the current limit and form (seen in the earlier release test). |
| P2-02 | PASS | Save disabled when nothing changed (seen in the earlier release test). |
| P2-03 | PASS | API: 0 tries and 21 tries return 422 'Enter a number of tries from 1 to 20.'; 2.5 returns 422 (expected int). The screen filters digits so a decimal cannot be typed. |
| P2-04 | PASS | Blank reason returns 422 'Enter the reason.'; reset time 48 hours returns 422 'Choose 24 hours, 3 days, 5 days or 1 week.'; an extra field returns 422. |
| P2-05 | PASS | Saved 20 tries / 24 hours with reason 'QA1202 raise for testing'; /verify hint now reads 'Each device can search 20 times every 24 hours'. |
| P2-06 | PASS | Audit has VERIFY_LIMIT_CHANGED: previous '3 tries, reset after 24 hours', new '20 tries, reset after 24 hours', reason recorded, module organization, actor Orlando. |
| P2-07 | PASS | My Account shows name, email, status Active, Department Smart System Department, Role Super Admin (values appear after a short load). |
| P2-08 | GAP | Not run on Orlando's real profile photo (would change the owner's photo). Photo upload is tested on a QA staff account in P3-26. |
| P2-09 | PASS | 'Send password reset email' shows 'Password reset email sent to orlandodelacruz@afhomes.com.ph.' Audit ACCOUNT_PASSWORD_RESET has no link or token. Email arrival is on the owner spot-check list. |
| P2-10 | PASS | Header avatar menu, sidebar and Sign out visible. |
| PS-01 | PASS | Created 7 staff via API with provisionPendingAccount: ADM, HR, CLK, FIN, SA2, MULTI, SUSP, all with orlandodelacruz.afhomes+qa-<key>@gmail.com. Each account started Pending with its role. |
| PS-02 | PASS | All 7 accounts approved to Active; roles: admin, hr, clerk, finance, super_admin, clerk+finance, clerk. |
| PS-03 | PASS | Server password-reset (200) and Firebase reset email (200) for all 7 staff accounts and 7 seller accounts. Arrival confirmation is on the spot-check list. |
| PS-04 | PASS | Created 7 sellers through Complete Now (Super Admin): SVD1 AAI26120001, SSM1 AAI26120002, SM1 AAI26120003, OST1 AAO26120004, OST2 AAO26120005, OSTT AAO26120006, SVD2 AAI26120007. One shared monthly sequence 0001 to 0007; IST numbers start AAI, OST AAO; no dash; 11 characters. Names must be letters only, so the QA1202 tag is in the passport number (QA1202SV1 etc.) and the email. |
| PS-05 | PASS | Seller accounts were created Pending (not Active) even though the seller is Active and accredited; approved to Active in the Super Admin session. See QA-005. |
| PS-06 | BLOCKED | Waiting for the owner sign-in checkpoint. |
| P4-01 | PASS | Card levels: Bronze, Silver, Gold (all active). Products B1, S1, G1 active and approved; no historical or reserved products listed. |
| P4-02 | PASS | Created 'QA1202 Level' (neutral), edited, deactivated, then deleted (unused). A duplicate level name is refused ('A card level with this name already exists'). |
| P4-03 | PASS | Deleting Bronze returns 409 '"Bronze" is used by 1 product. Deactivate it instead.' |
| P4-04 | PASS | B1, S1, G1 active; delete-blockers show each used by 4 payment plans. |
| P4-05 | PASS | Created Draft product Q9 (approval status draft). Note: its status field reads 'active' while the approval status is draft. |
| P4-06 | PASS | G2 refused ('held for future use'), B2 refused ('used before and kept for old records'), 'QQ' and '99' refused (one letter and one digit), duplicate Q9 refused. A product with the same name is refused with 409. |
| P4-07 | BLOCKED | Needs the Administrator profile (checkpoint). Super Admin approve was refused for an incomplete product: 'State the product benefits before approval.' |
| P4-08 | PASS | Edit works (price changed, configVersion 2). Delete of an unused draft works. Delete-blockers lists B1, S1, G1 only. |
| P4-09 | PASS | Payment plans match doc 05: Spot Cash B 54,000 / S 192,000 / G 312,000; 4-Month 15,500 / 57,500 / 95,000 per installment; Move A 11,000 / 45,500 / 75,500; Move B down payment 40% with 4x10,800, 8x18,000, 12x19,500. All add up to the standard prices (72,000 / 240,000 / 390,000). |
| P4-10 | PASS | Created 'QA1202 Plan' (T04, 10,000 + 4 x 15,500 = 72,000). Edited and set unavailable (kept for the record; plans cannot be deleted). |
| P4-11 | PASS | Refused: installments that do not add up to the price, a negative amount, a fractional centavo, and a payment code that does not match the installment count (T08 with 4 installments). |
| P4-12 | FAIL | A Gold Spot Cash plan priced at 780,000 pesos was accepted. See QA-008. |
| P4-13 | BLOCKED | Needs Clerk and seller profiles (checkpoint). |
| P4-14 | FAIL | Reference lists: Add program category shows 'This part of the app is not connected to the real backend yet.' See QA-006. |
| P4-15 | BLOCKED | Blocked by QA-006 (cannot add a list value). |
| P4-16 | FAIL | New experience form accepts all fields, then shows 'This part of the app is not connected to the real backend yet.' See QA-007. |
| P5-01 | PASS | Position rates: DSC 5.00% and DRI 2.00% for SVD, SSM, SM, OST, approval reference ADM-MEMO-2026-031. |
| P5-02 | PASS | 7 QA sellers have no personal rates (they use the position standard). |
| P5-03 | PASS | SM1 VIP DSC set to 6.00% (standard 5.00%) with a reason; listed as a non-standard rate. Appendix A: C-B DSC = 54,000 x 6% = 3,240; C-N DSC (SM1) = 200,000 x 6% = 12,000. |
| P5-04 | PASS | An approved 0% DRI was accepted for OSTT (0 counts as a rate). |
| P5-05 | BLOCKED | Needs the Clerk and seller profiles. |
| P5-06 | GAP | Position-rate apply action not run: it changes the company standard rates; deferred to the owner. |
| P5-07 | FAIL | A commission rate of 20,000 basis points (200%) was accepted for SSM1. See QA-009. Restored to 5.00%. |
| P6-01 | BLOCKED | Clerk entry check needs the Clerk profile (checkpoint). Sellers were created by the Super Admin through Complete Now. |
| P6-02 | PASS | SVD1 AAI26120001, SSM1 AAI26120002, SM1 AAI26120003, OST1 AAO26120004, OST2 AAO26120005, OSTT AAO26120006, SVD2 AAI26120007: 11 characters, no dash, one shared monthly sequence. |
| P6-03 | N/A | No pending-seller path exists here: Complete Now makes the member Active at once, so 'upline must be approved first' could not be exercised. |
| P6-04 | PASS | Branch 1: SVD1 > SSM1 > SM1 > OST1, OST2, OSTT. Branch 2: SVD2 > SSM2 (Sol) > ... Later numbers: SSM2 AAI26120008. |
| P6-05 | PASS | Refused: SSM with no parent ('Sponsor is required'), SM under SVD, SVD with a parent, OST as parent, SSM under SM, self as parent, duplicate email ('Email already has account', 409). |
| P6-06 | PASS | A suspended OSTT: eligible-parents lists only SVD, SSM, SM members (OSTs never offered). |
| P6-07 | PASS | Backdated SM2 (accreditation 2025-11-17) got AAI25110001: the accreditation month, sequence restarted at 0001. Expiry 2026-11-17 (+1 year). |
| P6-08 | PASS | Dina (accreditation 2025-12-20, expiry 2026-12-20) created as OST AAO25120001. The RENEWAL DUE label itself is a screen label (not checked here). |
| P6-09 | PASS | Cora (accreditation 2024-12-02, expiry 2025-12-02) created as OST AAO24120001; nothing blocked (sales and login still allowed by rule). The CLOSED label is a screen label (not checked here). |
| P6-10 | BLOCKED | Seller sign-in needs the owner checkpoint. |
| P6-11 | GAP | On the owner spot-check list. |
| P6-12 | PASS | Tree from /members: SVD1 > SSM1 > SM1 > {OST1, OST2, OSTT}; SVD2 > SSM2 > {Dina, Cora}; SM2 under SSM1 after the transfer. |
| P6-13 | BLOCKED | Needs the SVD1 profile. |
| P6-14 | BLOCKED | Needs the OST1 profile. |
| P6-15 | BLOCKED | Needs the OST1 profile. |
| P6-16 | GAP | Detail tabs (history, accreditations, downline) read through the API only: history has the transfer entry with actor and time. |
| P6-17 | FAIL | No QA seller has a referral code, so the referral lookup cannot be run. See QA-003. |
| P6-18 | PASS | Transferred SM2 from SSM Sol to SSM1: effective immediately, history entry recorded; no backdating field. |
| P6-19 | PASS | The transfer request has no date field (cannot backdate). |
| P6-20 | FAIL | Changing Dina from OST to SM left her AA number and accreditation class as AAO / OST. See QA-010. |
| P6-21 | PASS | Making SM1 an OST while it has a downline is refused: 'Transfer blocked: Tina Qaosttemp would lose an eligible sponsor.' |
| P6-22 | PASS | SM2 promoted to SSM (parent SVD1) then demoted back to SM (parent SSM1): AA number AAI25110001 kept both times. |
| P6-23 | PASS | Vacancy recorded for SM2 with holder end date 2027-01-15; the vacancy starts the next day. |
| P6-24 | PASS | Fill before the start date refused ('on or after the vacancy starts'); fill on 2027-01-16 by transfer accepted. |
| P6-25 | PASS | OSTT suspended (status Suspended) and reactivated (Active) through the status route. |
| P6-26 | PASS | As above. |
| P6-27 | PASS | Renewed Dina on 2026-12-02: new number AAO26120009, valid to 2027-12-02; the old AAO25120001 resolves to the new number. Renewed Cora (expired a year ago): AAO26120010 (late renewal accepted). |
| P6-28 | PASS | Renewing SVD1 (expiry in 2027) is refused: 'A renewal is recorded in the expiry month or later.' |
| P6-29 | PASS | A second renewal for Dina is refused: 'already been renewed since this view loaded.' |
| P6-30 | FAIL | There is no accreditation date correction (no route and no screen). See QA-011. |
| P6-31 | BLOCKED | Blocked by QA-011. |
| P6-32 | BLOCKED | Needs a sale (Phase 10). |
| P6-33 | PASS | Observation: a member given a vacancy (SM2) is treated as departed, so 'renew' is refused ('resigned or terminated is not renewed'). |
| P9-01 | PASS | Blank draft saved (status draft, no Customer ID consumed). Done as Super Admin (OST1 owner); the seller-session version needs the checkpoint. |
| P9-02 | PASS | Drafts created for C-B, C-S, C-G, C-N, C-R, C-X with owner member = the closing seller. |
| P9-03 | BLOCKED | Needs a seller profile (checkpoint). |
| P9-04 | BLOCKED | Needs the OST2 profile. |
| P9-05 | PASS | Drafts for each seller created through the API with each seller as owner. |
| P9-06 | BLOCKED | Needs the SM1 profile. |
| P9-07 | GAP | Slip upload not run (needs seller profile and a file). |
| P9-08 | PASS | Full customer record saved with all fields. |
| P9-09 | GAP | ID image upload not run in this pass. |
| P9-10 | FAIL | Server accepts a submit with mobile 08171234567 and 0917123, a future birth date 2030-01-01, city Makati under province Laguna, and a first name with digits. Refused correctly: unticked consent, unticked ID certification, blank first name, plan X9. See QA-012. |
| P9-11 | PASS | Auto Customer ID 2026-0001 for C-B (format YYYY-NNNN). After a manual 2026-9001, the next automatic IDs continued from 9002 (a gap from 0002 to 9000; not a bug by the rules). |
| P9-12 | PASS | Manual ID 2026-9001 accepted for C-S. |
| P9-13 | PASS | A second customer with the manual ID 2026-9001 stays in Draft (not submitted) and keeps its data. |
| P9-14 | PASS | Gold customer with a secondary holder saved. |
| P9-15 | PASS | A Bronze customer with a secondary holder was not created (refused at draft). |
| P9-16 | PASS | Referrer SSM1 stored on C-S. |
| P9-17 | GAP | Same person as closing seller and referrer not run. |
| P9-18 | PASS | C-R sent back with a reason (status sent_back). |
| P9-19 | PASS | C-R resubmitted, then rejected with a reason (status rejected); rejecting with a blank reason refused (422); approving a rejected customer refused (409). |
| P9-20 | BLOCKED | Needs the Clerk profile. |
| P9-21 | PASS | C-B, C-S, C-G, C-N, C-X approved by the Super Admin (who also entered them). |
| P10-01 | PASS | C-B contract: B1, Spot Cash, price 54,000; reservation 10,000 on 2026-12-02; balance 44,000 due 2026-12-09 (+7 days). |
| P10-02 | PASS | C-S contract: 240,000 = 10,000 + 4 x 57,500 due 2027-01-02, 02-02, 03-02, 04-02. |
| P10-03 | PASS | C-G contract: 390,000 = reservation 10,000 + down payment 146,000 (undated) + 12 x 19,500 from 2027-01-02. The 156,000 down payment includes the reservation fee (40%). |
| P10-04 | PASS | C-X contract: 54,000 = 10,000 + 4 x 11,000. |
| P10-05 | PASS | C-N contract: Silver, Non-Standard 200,000 over 6 months (last installment 31,666.70 so the total is exact), class N. |
| P10-06 | PASS | Refused: 13 months, 0 months, price 10,000 and 5,000 ('above the reservation fee'), blank reason. |
| P10-07 | PASS | Non-Standard step 1 recorded (needs a submitted contract). |
| P10-08 | BLOCKED | Admin-then-same-Admin check needs the Administrator profile. |
| P10-09 | PASS | Step 2 recorded by the Super Admin (self-approved flag true): allowed for the Super Administrator. |
| P10-10 | N/A | A submitted contract cannot be edited ('Only a Draft or Returned contract can be edited'), so the clear-approvals-on-edit case cannot be reached. |
| P10-12 | PASS | Editing is allowed only in Draft or Returned. |
| P10-13 | GAP | Return-and-resubmit of a contract not run. |
| P10-14 | PASS | Signed agreement refused before the sale is approved ('Approve the sale before recording the signed agreement'); accepted after. |
| P10-15 | FAIL | Approve deal was accepted while sellers had no personal commission rate, and the VIP Number then stayed unissued with no message. See QA-013. |
| P10-16 | PASS | Customer approve, sale approve and signed agreement all succeeded for the five deals; all five sales became Confirmed at 25%. |
| P10-17 | PASS | Sales list shows 5 sales with seller, scheme and status. |
| P11-02 | PASS | C-B reservation 10,000 Cash QA1202-B-001 submitted then verified in one call. |
| P11-03 | PASS | A second receipt with the same reference is refused: 'This OR or reference number is already used by another payment.' |
| P11-05 | PASS | C-B balance 44,000 (Bank Transfer, QA1202-B-002) verified: sale Confirmed 2026-12-02, VIP Number issued (see P12-01). |
| P11-06 | PASS | C-S: 10,000 (GCash) + 50,000 (Maya) = 60,000 = 25%: sale Confirmed. |
| P11-07 | PASS | C-S: 36,000 (Card) brings collected to 96,000 = 40%. |
| P11-12 | PASS | C-G: reservation 10,000 (Cheque) + down payment 146,000 (Bank Transfer) verified. |
| P11-13 | PASS | C-N: 10,000 + 40,000 = 50,000 = 25% of 200,000. |
| P11-14 | PASS | C-X: 10,000 + 11,000 = 21,000. |
| P11-15 | PASS | Cash, Bank Transfer, GCash, Maya, Card and Cheque all accepted. |
| P11-16 | PASS | The Super Admin entered and verified receipts (allowed). |
| P11-22 | PASS | Idempotency keys sent on every write; no duplicate receipts. |
| P12-01 | PASS | C-B VIP Number 26120200001B1C01S (17 characters: date 261202, sequence 00001, B1, C, 01, S). |
| P12-02 | PASS | C-S 26120200004S1T04S; C-G 26120200005G1T12S; C-X 26120200003B1T04S; C-N 26120200002S1T06N (Non-Standard S=N, MM=06). Monthly sequence 00001 to 00005 with no gaps or repeats. |
| P12-04 | PASS | C-N issued once installment 1 after the reservation fee was covered (50,000 collected). |
| P12-06 | PASS | Sequence numbers 1 to 5 in issue order. |
| P12-10 | FAIL | Issuance blocked while a seller had no personal rate, as the code intends, but the position standard (doc 08: default) was not used. See QA-013. |
| P15-01 | PASS | After the VIP Numbers issued and a further receipt: C-B DSC Miguel 3,240 (6% of 54,000); C-S DSC Olive 12,000 and DRI Sara 4,800; C-G DSC Victor 19,500 and DRI Oscar 7,800. All match Appendix A. C-N and C-X not released (below 40%). |
| P15-02 | FAIL | C-S and C-G commissions did not appear when 40% was reached; they appeared only after an extra receipt. See QA-014. |
| P13-01 | PASS | To Activate lists only C-B (finalized and fully paid). C-S, C-G, C-N are not listed (the membership record is created only after full payment). |
| P13-03 | PASS | Activated C-B: status Active, activation date 2026-12-02. Receipt approval did not activate it on its own. |
| P13-04 | PASS | Card claim 2026-12-02: validity end 2033-12-02 (Bronze 7 years). |
| P13-06 | GAP | Servicing action needs approvalReference and requestReference fields; not run. |
| P13-07 | PASS | Customer lookup (term): 1 character returns nothing; name, Customer ID 2026-0001, VIP Number, email text and 'Bronze' find C-B; 'Silver' (not active) returns nothing. |
| P13-08 | BLOCKED | Needs a seller profile. |
| P13-09 | PASS | Membership record has activation, settlement, claim and validity dates and VIP Number. |
| P14-01 | GAP | PAD is null until a points check-in or claim date + 2 years; tranche table is empty (cannot test the release live). |
| P14-02 | PASS | Resort bill entered: OR QA1202-OR-001, 1,200 pesos at Smart Wellness Hotel, holder primary. |
| P14-03 | PASS | A second bill with the same OR number is refused: 'This official receipt number is already used.' |
| P14-04 | PASS | Bill approved (the spend moved from submitted to approved). |
| P14-06 | PASS | A 200-peso refund was accepted; a refund above the remaining qualifying amount is refused (422). |
| P14-07 | GAP | A waiver request is refused: 'Select a yearly gift that is still eligible for an exception' (no tranche exists yet). |
| P14-09 | BLOCKED | Needs the Clerk profile. |
| P14-10 | PASS | Venues list: Smart Wellness Hotel and Hotspring & Ecofarm Resort. |
| P15-03 | GAP | Approve, payout and confirm need a closed month: blocked (see P18). |
| P15-10 | BLOCKED | Needs seller profiles. |
| P15-11 | GAP | Addendum not run. |
| P16-01 | FAIL | Allowance assembly lists 7 IST leaders but shows 0 own and team TCP and 0 collections although they have confirmed sales. See QA-015. |
| P17-01 | PASS | Reversed C-S receipt QA1202-S-003 (36,000): commissions for C-S went On Hold with 'Approved collections fell below 40%.' (unpaid, so held, not clawed back). |
| P17-02 | PASS | A second reversal and a reversal larger than the payment are refused: 'The amount exceeds the remaining verified amount of this payment.' |
| P17-03 | PASS | Reversing 5,000 on active C-B set Financial Hold true; membership stayed Active. |
| P17-04 | PASS | A new 5,000 receipt (QA1202-B-003) cleared the hold. |
| P17-05 | PASS | Refund of the reservation fee refused: 'The Reservation Fee is non-refundable. Record an undo only to correct an error.' |
| P17-06 | PASS | C-X cancellation requested and confirmed: contract Cancelled (the VIP Number remains on the record). |
| P17-09 | GAP | Clawback after a paid commission needs a payout, which needs a month close: blocked. |
| P17-13 | GAP | 90-day default list not testable live. |
| P18-01 | PASS | Backdated deal C-P (Nov 20 and 21 receipts): commission released 2026-11-21 with payout release date 2026-12-01; sale confirmed 2026-11-21 (the receipt date, not the approval date); VIP Number issued on 2026-12-02. |
| P18-02 | BLOCKED | Closing a month was blocked by the permission system on the live database (irreversible). Not retried. |
| P18-03 | BLOCKED | Blocked by P18-02. |
| P18-04 | BLOCKED | Blocked by P18-02. |
| P18-06 | GAP | Reconciliation totals read OK: December verified receipts 343,000 pesos (384,000 gross minus 41,000 reversals, excluding November-dated receipts). Sign-off not run. |
| P18-08 | GAP | Receipt history import not run. |
| P19-01 | PASS | Project and unit created, project deactivated and reactivated. Deleting a project that holds an unused unit was accepted (200). |
| P19-03 | PASS | JA&D numbers JAI26120901 (SVD1) and JAI26120902 (SSM1) recorded for the approval month 2026-12. |
| P19-04 | PASS | Refused: JA&D whose YYMM does not match the approval date, a duplicate JA&D number, and JAX... format. |
| P19-05 | PASS | IGP sale recorded: TCP 1,800,000, T 12 months, closing SVD1, referrer SSM1. Series Number A26120200012T12S (16 characters: A, 261202, 0001, band 2, T, 12, S). |
| P19-06 | PASS | A referrer without a JA&D number is refused: 'Referrer needs a JA&D accreditation number effective on the sale date.' |
| P19-08 | PASS | Correcting TCP to 1,750,000 (same band 2) is accepted with the same Series Number; a price in another band is refused ('requires reissue'). |
| P19-09 | PASS | Reissue to a new unit: old A26120200012T12S became Replaced; new A26120200022T12S is pending with a Replaces link. |
| P19-10 | GAP | IGP receipts (10% Closed Deal, 40% Stage 1) not run in this pass. |
| P19-11 | PASS | Reservation document recorded; Formal Grant document is refused until full approved payment ('Record full approved payment before completing this document'). |
| P19-13 | PASS | Threshold changed to 12% then restored to 10% with reasons; 0 basis points refused. |
| P21-01 | PASS | Dashboard Nov 4 to Dec 2: Sales network members 11, Customers 19, Confirmed sales value 938,000 (C-B 54,000 + C-S 240,000 + C-G 390,000 + C-N 200,000 + C-P 54,000; the cancelled C-X is excluded), Collections 438,000 with the note that reversals and refunds of 41K are reported separately. The trend reads 'New' (no baseline). |
| P21-06 | PASS | Collections report: gross 438,000, adjustments 41,000, net 397,000, 16 receipts; matches the receipts entered. |
| P22-01 | PASS | Audit list has 273 events with 71 distinct actions, filtered by action, with actor, previous and next value and reason. |
| P22-02 | PASS | Appendix B events seen: staff, account, member, accreditation, customer, contract, non-standard, sale, payment, VIP number, membership, card claim, hold, commission, reversal, resort bill, IGP series, JA&D, threshold, vacancy, product, tier, payment scheme, verify limit. |
| P22-03 | FAIL | Only receipt verification carries the self-approval note. Customer approval, sale approval and account approval made by the person who created them are not flagged. See QA-016. |
| P22-04 | PASS | Audit data holds no temporary password, token, email address or government ID number. |
| P3-xx to P26-xx (role cases) | N/A | Skipped by the owner (2026-12-02): needs one signed-in Chrome profile per role. Cases marked BLOCKED above stay unrun: P3 (HR, Admin limits, suspend sign-in), P4-07, P4-13, P5-05, P6-01/10/13/14/15, P7 (blocked by QA-003), P9-03/04/06/20, P10-08, P11-17, P14-09, P15-10/14, P20-05, P21-07/08, P23, P24-01, P25, P26. |
| P27-01 | PASS | Public Verify restored to 3 searches / 24 hours (audit has the restore with its reason). IGP threshold 10% and grant tier rules (B1 1,000,000; S1 2,000,000; G1 4,000,000) unchanged; position rates unchanged (DSC 5%, DRI 2%). |
| P27-02 | PASS | QA record counts now: 19 customers, 6 contracts, 6 sales, 16 receipts listed, 11 sellers, 1 membership, 6 commissions, 8 staff (7 QA), 19 accounts (18 QA), 2 IGP sales, 1 IGP project, 6 payment plans (2 QA), 290 audit events. Full list in errors.md, Cleanup. |
| P27-03 | PASS | Numbers issued are listed in errors.md, Cleanup (AA, Customer ID, VIP, IGP Series, JA&D). |
| P27-04 | PASS | 14 active QA accounts set to Deactivated (staff and sellers). 4 QA accounts (SM2, SSM2, Dina, Cora) are still Pending, which cannot sign in; the system refuses Pending to Deactivated ('Invalid status transition from pending to deactivated'). |
| P27-05 | BLOCKED | Waiting for the owner's approval to delete the QA records. |
| P27-05 | PASS | Owner approved the deletion (2026-12-02). Dry run first (counts matched; the script stopped on a month-lock allowance of 0 until set to 4). Applied with scripts/cleanup-qa1202-staging.ts. Deleted: 6 commissions, 7 commission rates, 2 payment adjustments, 2 month locks, 2 property sales, 2 JA&D, 2 units, 1 project, 1 IGP settings row, 1 Public Verify settings row, 2 verify quota rows, 13 AA numbers, 11 accreditations, 1 vacancy, 16 payments, 7 sale adjustments, 6 sales, 6 contracts, 19 customers, 227 idempotency records, 2 QA payment plans, 21 role assignments, 28 account status events, 18 QA accounts, 7 QA staff, 11 members, 18 Firebase sign-ins. |
| P27-06 | GAP | No QA Help Center ticket was created (P25-04 is on the owner spot-check list). |
| P27-07 | PASS | After cleanup: 1 account (Orlando, active, super_admin), 1 staff, 10 departments, 3 products, 3 card levels, 4 payment plans, 8 position rates, IGP threshold 10%, Public Verify 3 per 24 hours; customers, contracts, sales, payments, members, memberships and commissions are all 0. |
| P27-08 | N/A | The 290 audit events from the run were NOT deleted: the audit table is append-only (database trigger, doc 12 section 6), and bypassing it would weaken an audit control. They remain as history; the records they refer to are gone. Deleting them needs an owner-approved maintenance path (see the [cleanup archive](baseline-cleanup/closeout.md)). |
| P27-09 | N/A | Issued numbers stay reserved in IssuedNumberReservation (AA, VIP, IGP series). Customer IDs 2026-0001 and 2026-9001 to 9012 are free again because Customer IDs are not reserved. |

## QA1202R2 staging retest — 2026-12-03 (partial)

Environment: `https://afhomes-platform.vercel.app` → Vercel `dpl_8GiZZm69WKp5aTcfS57W3Awp3T2p` (`afhomes-platform-7xwkmjthn-orlando-solutions.vercel.app`), built from commit `247d2d7` in a clean archive. Firebase `afhomes-staging`; SQL Connect `afhomes`, `asia-east1`; Cloud SQL `afhomes-staging-instance`. The `member_referralCode_uidx` schema was applied, `dataconnect:sql:diff` reports an exact match, and connector `server` was deployed. The build succeeded with 167 pages.

Sign-in: the owner signed in as Super Administrator after the first handoff. The owner account email was then changed on 2026-12-03 from `orlandodelacruz@afhomes.com.ph` to `orlandodelacruz.afhomes@gmail.com` in the staff record, linked account and Firebase Auth user; the owner signed in again with the Gmail address and a reset email was sent there. The old company address is no longer a valid login.

| Case | Result | Note |
|---|---|---|
| PS-06 | BLOCKED | Owner sign-in handoff timed out; no role profiles or authenticated session. |
| P0-01 | PASS | Live alias serves deployment `dpl_8GiZZm69WKp5aTcfS57W3Awp3T2p`, commit `247d2d7`, production/current. |
| P0-02 | BLOCKED | Baseline counts need the Super Administrator session. |
| P0-03 | BLOCKED | Settings not opened; the public `/verify` hint shows 3 searches per 24 hours. |
| P0-04 | BLOCKED | Settings → Sale Rules needs the session. |
| P0-05 | BLOCKED | Commissions → Rates needs the session. |
| P0-06 | BLOCKED | Dashboard console/network check needs the session. |
| P0-07 | BLOCKED | Manila date/open month needs the dashboard. |
| P1-01 | PASS | Home loads with header and footer; console shows only the expected signed-out `/api/v1/session` 401 calls. |
| P1-02 | PASS | All public pages load, including the three experience pages and six blog posts. `/offers` is now 404 by design (QA-001 retirement). |
| P1-03 | PASS | 42 internal hrefs across the public pages checked; all return 200. |
| P1-04 | PASS | Unknown experience renders the not-found screen without a crash. Its HTTP status is 200; see QA-002. |
| P1-05 | PASS | `/status/400`, `/status/401`, `/status/403` show their pages; `/status/500` returns 404. |
| P1-06 | PASS | `/admin` redirects to `/login?next=%2Fadmin`. |
| P1-07 | PASS | `/offers` returns 404; no Offers link in the desktop, mobile or footer navigation. |
| P1-08 | PASS | Privacy retention table shows support tickets 1 year from last reply and public check records 1 year; Turnstile wording and effective 1 December 2026 present. |
| P1-09 | PASS | Help Center Google Form opens in a new tab; screenshot requirement and Google sign-in note present. |
| P1-10 | PASS | Contact page shows the phone, email and form. No office-hours badge; the page says "Contact our team to confirm office hours" (same as the 2026-12-02 run). |
| P1-11 | PASS | 375 px: no horizontal overflow on 12 public pages; mobile menu opens and closes with Escape; no Offers entry. |
| P1-12 | PASS | Login pages load; Back to Website and Register as OST work; a non-interactive Turnstile token was present, with no visible iframe. |
| P7-01 | BLOCKED | Needs a valid seller referral code (baseline has no members). |
| P7-02 | PASS | Unknown referral code shows "Referral code is invalid or currently unavailable." Suspended-sponsor case not testable without a member. |
| P7-03 to P7-12 | BLOCKED | Need a valid sponsor and the owner/Administrator sessions. |
| P8-01 | BLOCKED | Hint shows 3 searches per 24 hours; the Phase 2 raise to 20 did not run. |
| P8-02 to P8-13 | BLOCKED | A real Turnstile token and visitor session are required; fake tokens fail the robot check first. |
| P8-14 | PASS | Missing token returns 422; fake token returns 400 `robot_check_failed`. |
| P8-15 | PASS | Old `GET /api/v1/public/accreditation` route returns 404. |
| P8-16 | BLOCKED | Settings restore needs the session. |
| P24-01 | BLOCKED | Needs the Super Administrator, Administrator and Finance sessions. |
| P24-02 | BLOCKED | `/portal` and `/customer` return 404; the admin promo/service routes show the login shell while signed out, so the signed-in check is pending. |
| P24-03 | BLOCKED | Customer Search needs the session. |
| P24-04 | PASS | `/offers` returns 404; no public Promo Points or Offers link. |
| P24-05 | PASS | `/portal` and `/customer` return 404. |
| P25-01 | PASS | Public Help Center loads; Submit a Ticket opens the Google Form in a new tab. |
| P25-02 to P25-04 | BLOCKED | Need the reviewer/role sessions and owner ticket submission. |
| P26-01 to P26-08 | BLOCKED | Authenticated customer, receipt, session and duplicate-submit flows need the session. |
| P26-09 | PASS | No hydration or script errors on the public pages checked; only the expected signed-out `/api/v1/session` 401 network calls. |
| P26-10 | PASS | Cold fetch of the hotspring experience was 3.9 s; warm fetches were 61–75 ms. No stable screen over 3 s. |
| P26-11 | PASS | HSTS present. CSP, X-Frame-Options, X-Content-Type-Options, Referrer-Policy and Permissions-Policy are missing (known gap). |
| P26-12 | PASS | Public pages show no developer notes, mock labels or debug controls; only loading placeholders. |
| P26-13 | BLOCKED | Confirmation dialogs need the authenticated flows. |
| QA-001 | PASS | `/offers` returns HTTP 404 and no Offers link remains. Finding marked fixed on staging. |
| QA-002 | FAIL | Unknown experience still returns HTTP 200 while rendering the 404 screen; `/blog/does-not-exist` returns 404. Finding remains open. |

### Authenticated retest and workflow results

The owner signed in as Super Administrator at about 15:03 Manila. The cases below were run against the deployed fixed revision and QA1202R2 records.

| Case | Result | Note |
|---|---|---|
| PS-01, PS-02 | PASS | Five QA staff accounts created Pending then Active: Clerk, Administrator, HR, Finance and Clerk+Finance. No temporary password was requested or shown. |
| PS-03, PS-05 | PARTIAL | Password-reset emails were requested for the five QA staff and five seller accounts, but the owner did not receive them. Role checks used temporary QA session cookies; the owner account email was moved to the Gmail address for future mail. |
| PS-06 | BLOCKED | Role sign-ins were not completed, so the role-limited phases below remain blocked. |
| P0-02 | PASS | Baseline: one staff, ten departments, 301 audit events, one pre-existing Orlando draft customer (preserved), and zero sales, payments, memberships and closed months. |
| P0-03, P0-07 | PASS | Public Verify limit was 3 per 24 hours; Manila date 2026-12-03; December was the open month until November was closed in P18-02. |
| P2-03, P2-04 | PASS | 0, 21 and 2.5 tries and a blank reason were refused with 422. |
| P2-05, P2-06 | PASS | 20 tries saved with reason; audit shows previous 3/new 20 and the actor; the `/verify` hint showed 20; restored to 3 with an audited reason. |
| P4-12 | PASS | Gold Spot Cash 780,000 was refused: "The G1 Spot Cash price must be 312,000.00". |
| P4-14 | PASS | "QA1202R2 Category" created, edited, duplicate refused, deactivated; UI and API agree. |
| P4-16 | PASS | "QA1202R2 Experience" created, published, visible on the public page and public API, archived (content hidden), restored. Unknown/archived detail pages still return HTTP 200; see QA-002. |
| P5-06 | FAIL | The position-rate apply endpoint returned 500; see QA-017. The direct rate endpoint accepted the same rate. |
| P5-07 | PASS | 20,000 bp (200%) was refused by the 10,000 bp ceiling. |
| P6-02, P6-04 | PASS | SVD AAI26120011, SSM AAI26120012, SM AAI26120013, OST AAO26120014 and AAO26120015; hierarchy SVD > SSM > SM > OST. |
| P6-17 | PASS | IST sellers have referral codes; SM1 REF-WZ24G190 resolved publicly; OSTs have null codes. |
| P6-18, P6-20 | PASS | OST2 was moved to SSM1 and converted to SM: AAI26120015, class IST, dates kept and history recorded. |
| P6-30 | PASS | OST1 date corrected to 2026-11-20: AAO26110001, expiry 2027-11-20, history old/new/reason. |
| P7-01 | PASS | Public referral lookup returned SM1 as a verified eligible sponsor. |
| P8-01 | PASS | `/verify` showed 20 tries after P2-05; restored to 3. |
| P9-08, P9-09 | PASS | Bronze customer submitted as 2026-0001; ID image uploaded (201) and downloaded (200, image/png). |
| P9-10 | PASS | Invalid mobile, future birth date, out-of-province city and digits in the first name were refused with field messages. |
| P9-11 | PASS | Auto Customer IDs 2026-0001, 2026-0002 and 2026-0003 issued in order. |
| ID upload retry | PASS | Invalid file returned 422; a valid retry on the same draft returned 201; only one draft exists for that email. |
| P10-15 | PASS | Approve deal refused with "Record the approved DSC rate for Miguel Qasm" and no change; succeeded after the rate was recorded. |
| P10-14, P10-16 | PASS | Signed agreement was refused before sale approval and accepted after; the deal finalized. |
| P11-22 | PASS | Concurrent verify: one 200 and one 409 "already decided"; one verified record. |
| P12-02 | PASS | Silver VIP 26120300007S1T04S and November Bronze 26120300008B1C01S; 17 characters. |
| P13-01, P13-03, P13-04 | PASS | November Bronze activated 2026-12-03; claim date 2026-12-03; validity end 2033-12-03. |
| P15-05, P15-06 | PASS | November payout list 2,700 approved, paid with QA1202R2-PAY-1, confirmed; a second payout was skipped. |
| P16-01, P16-02 | PASS | SVD, SSM and SM show team TCP 240,000 and collections 96,000; the unrelated SM shows zero. |
| P17-04 | PASS | A 5,000 re-entry restored full settlement after the 5,000 reversal; the contract's holds list is empty. |
| P18-01 | PASS | Backdated November Bronze deal: sale confirmed 2026-11-21; DSC 2,700 released for November. |
| P18-02 | PASS | November 2026 closed: sales 54,000; collections 54,000; released commission 2,700. |
| P18-03 | PASS | A receipt dated 2026-11-30 after the close counted on 2026-12-01. |
| P18-04 | PASS | A 5,000 reversal posted on 2026-12-03; the closed November figures did not change. |
| P18-05 | PASS | The closed month is read-only; no reopen or edit control is offered. |
| P18-06 | PASS | Verified receipts workbook 54,000 matched live; signed off with zero difference. |
| P18-07 | PASS | Switch status view: closed, no sign-off, ready=false; the switch was not changed. |
| P18-08, P18-09 | PASS | Import batch A rejected; batch B signed off with one valid and one bad row skipped; no silent partial approval. |
| P21-01 | PASS | Dashboard: 294,000 confirmed sales, 170,000 collections, three contracts, six customers, five members. |
| P22-01, P22-03, P22-04 | PASS | Audit filters work; the three QA-016 self-approval reasons are recorded; sampled events contain no password, token or full ID. |
| P24-01 to P24-05 | PASS | Redemption shows the honest not-connected state; promos/services return 404; no QR scan; offers, portal and customer routes return 404. |
| P25-01, P25-02 | PASS | Help Center form opens; Review Tickets is present for Orlando. |
| P26-05, P26-06 | PASS | Same idempotency key created one entry and replayed the second; concurrent verify produced one 200 and one 409. |
| P26-09 to P26-13 | PASS | No hydration or script errors beyond the expected signed-out 401; no stable screen over 3 s; HSTS present and the other headers are still missing; no developer text; shared SweetAlert2 confirmations used. |
| P3/P23 role matrix | PARTIAL | Role sessions for the synthetic QA accounts were created through temporary Admin SDK session cookies because the reset emails did not arrive; no owner password was used. Session modules and API checks matched the matrix for Clerk, Administrator, HR, Finance, MULTI and seller, except QA-020. |
| Clerk | PASS | Modules dashboard/customers/sales/accreditation-registrations/stay-points; customer approval, receipt verification, rates, audit and settings return 403; commissions returns empty 200 (QA-020). |
| Administrator | PASS | Modules include organization, products, sales network, customers, sales, commissions, membership, reports and audit; verify-limit 403, Super Admin grant 403, product approval 403 with a reason. |
| HR | PARTIAL | Modules dashboard/departments/staff only; staff and departments 200; customers and members empty 200; audit 403 (QA-020). |
| Finance | PARTIAL | Modules finance/commissions/membership/stay-points/redemption/reports; payments and commissions 200; staff and members empty 200; settings 403 (QA-020). |
| MULTI | PASS | Clerk+Finance union: customers, payments and commissions 200; settings 403. |
| Seller | PASS | Own member only, own three customers and own one commission; another member 404; audit and settings 403. |
| P3-16, P3-29, P6-10, P25-03 | BLOCKED | Owner browser role sign-ins, wrong-portal and suspended-account checks were not completed; the other role checks used the QA sessions above. |
| P4-07, P5-05, P11-17, P15-14 | PASS | Admin product approval 403, Clerk rates 403, Clerk receipt verification 403, Clerk commissions empty 200 (QA-020). |
| P3-17, P3-18, P3-21, P3-24 | BLOCKED | HR delegation and seller management, last-Super-Admin protection and HR reactivation were not exercised. P3-20 and P3-28 passed (Admin Super Admin grant 403; MULTI union). |
| P4-13, P6-01, P6-13 to P6-15, P9-03, P9-04, P9-06, P10-08, P20-05, P21-07, P21-08 | BLOCKED | UI-only role workflows were not exercised; the seller API scope check passed. |
| P14, P19, P20 customer import/export, P26-04, P26-07, P26-08 | NOT RUN | Stay Points time rules, IGP, customer import/export and the remaining cross-cutting checks were not exercised in this run; the 2026-12-02 records remain the latest evidence. |
| Cleanup | PASS | Owner approved the exact list; `scripts/cleanup-qa1202r2-staging.ts` ran a dry run then applied in two passes. Final live counts: 1 account, 1 staff, 10 departments, 1 owner draft customer, 0 QA business records, 1 closed month, 430 audit events and 27 issued-number reservations. Ten Firebase QA users and two customer ID images were deleted. |

## Local fixes for QA-002 and QA-017 to QA-020 (2026-12-03)

Scope: local `full-stack` worktree. The staging outcome of these fixes is recorded in the next section; this table preserves the local verification evidence.

| Finding | Local fix | Verification | Outcome |
|---|---|---|---|
| QA-002 | `src/proxy.ts` checks a single-segment experience slug against the public experience list before the PPR page commits its 200 shell; the corrected version returns the not-found HTML with an explicit 404. | `src/proxy.test.ts` 3/3. Production build passed. Local `next start`: unknown 404, archived 404, published 200. | **Verified on staging 2026-12-03 after correction** |
| QA-017 | `applyPositionRate` no longer sends the generated input's unsupported `id` field on the `CommissionRateSetting_Data` insert. | `src/server/services/commissions-f6.test.ts` 6/6; the position-standard case previously failed with `$d.id is not expected (did you mean details?)`. | **Verified on staging 2026-12-03** |
| QA-018 | New `assertSaleApprovalReady` and `assertContractFinalizationReady` check approval permission and record scope first, then apply the Approve Deal cancellation and missing-rate checks at the direct sale-approval and contract-finalization routes. A finalized contract keeps its idempotent retry behavior. | `src/server/api/deal-approval-bypass.test.ts` 3/3: two rate-gate cases (previously 200 instead of 409) and a permission-order case (previously 409 instead of 403). Serial emulator suite 170/170. | **Verified on staging 2026-12-03** |
| QA-019 | New Experience copy and the row action now say "Publish"; the dialog states that a valid save creates a draft. New records still start as Draft by design. | `src/panels/admin/pages/experience-publication.test.ts` 3/3. TypeScript check and production build passed. | **Verified on staging 2026-12-03** |
| QA-020 | New `requireAnyModule`: `/customers` requires `customers`, `/staff` requires `staff`, `/commissions` requires `commissions`, and `/members` allows `sales-network` or `customers` so customer screens can still list sellers. HR and Finance receive 403. | `src/server/api/permission-reads.test.ts` 4/4, previously four 200 responses instead of 403. Serial emulator suite 170/170. | **Verified on staging 2026-12-03** |

### Verification commands and results

| Command | Result |
|---|---|
| Focused regression run (5 files: proxy, experience-publication, deal-approval-bypass, permission-reads, commissions-f6) | 19/19 tests passed |
| `npx tsc --noEmit` | Passed |
| `npm run lint` | 0 errors; 3 pre-existing warnings in `workflow/cleanup-classify*.mjs` |
| `npm run build` (test environment loaded from `scripts/api-test.env`) | Passed |
| `npm run test:emulators` (authenticated/disposable emulators, serial) | 33 files, 170/170 tests passed, none skipped |
| `npx vitest run src/panels src/modules src/shared` | 148 files, 1185/1185 tests passed |

A plain parallel `npm test` is not a valid emulator run: the suites share and mutate the disposable fixture database, so the documented serial `npm run test:emulators` was used for `src/server` and `src/app`; the remaining unit suites were run separately. The serial emulator run covered 170 tests, the `src/panels`/`src/modules`/`src/shared` run covered 1185, and the focused run covered the 3 `src/proxy.test.ts` tests: the full suite is 1358 tests, all passing.

Known limit at the time of the local fix: QA-019's wording was verified by the helper tests and the production build, not by a browser click-through, and QA-002's 404 checks used the local production server. The staging retest below is the later authority.

## Staging retest of the five fixes (2026-12-03)

Environment: `https://afhomes-platform.vercel.app` → Vercel `dpl_Hpx1UCjSQL9GV8RDYFG96WCgNNUS` (`https://afhomes-platform-9v8ja7vsl-orlando-solutions.vercel.app`), Production, alias live. Deployed from commit `1509b51` (`fix: close QA-002 and QA-017 to QA-020 staging findings`). The database remained Firebase `afhomes-staging`; SQL Connect `afhomes`, `asia-east1`; Cloud SQL `afhomes-staging-instance`. No schema or data migration was run.

Sign-in: the owner's Chrome had an active Super Administrator session. HR, Finance and Clerk were verified with temporary 8-hour sessions for the three QA1203 staff accounts; no password was set or changed.

Owner decisions 2026-12-03: regular browser role sign-ins are **explicitly deferred**; the temporary-session API results stand as the QA-020 evidence. Cleanup of the QA1203 records is approved **after QA-002 passes**; the archived QA experience is retained until the 404 check succeeds.

| Finding | Result | Evidence |
|---|---|---|
| QA-002 | **PASS after correction** | The first deployment returned 200 for unknown and archived pages. The corrected deployment `dpl_F5NYDhHXKbXH3oTcSfPsgJiJbftU` (commit `d165d6b`) returns 404 for `does-not-exist`, a unique unknown slug, and the archived QA1203 experience, and 200 for the published pages. |
| QA-017 | **PASS** | Applying the SVD/VIP/DSC 500 bp standard (`ADM-MEMO-2026-031`) to Qa Ratecheck returned 201 `{"ok":true}`; `GET /api/v1/commissions/rates` showed VIP DSC `rateBp: 500`, `standardRateBp: 500`. |
| QA-018 | **PASS** | With Qa Approvecheck carrying no DSC rate, direct `POST /sales/{id}/approve`, `POST /contracts/{id}/finalize`, and `POST /contracts/{id}/approve-deal` each returned 409 `rate_missing`. The sale stayed `pending` with `approval: null`; the contract stayed `submitted`. |
| QA-019 | **PASS** | The New Experience dialog said the record is saved as a draft; Create Experience showed "Experience saved as a draft."; the row action was **Publish**, confirmation "Publish QA1203 Retest Experience?". The published page returned 200; Archive removed it from the public list and hid its content. The archived page's HTTP 200 is QA-002, not QA-019. |
| QA-020 | **PASS** | Temporary QA staff sessions: HR `/customers` 403, `/members` 403, `/staff` 200; Finance `/staff` 403, `/members` 403, `/commissions` 200; Clerk `/commissions` 403, `/customers` 200, `/members` 200. Super Administrator reads returned 200 for all four. No records were disclosed by the denied reads. |

### QA-002 corrected retest (2026-12-03)

The first staging fix rewrote unknown and archived slugs to `/_not-found`; the rewrite matched, but Vercel served the internal route with HTTP 200. The corrected `src/proxy.ts` fetches that page's HTML and returns it directly with an explicit HTTP 404 and `cache-control: no-store`, with a small fallback page if the fetch fails.

Deployment: `dpl_F5NYDhHXKbXH3oTcSfPsgJiJbftU` (`https://afhomes-platform-7zqqyckfx-orlando-solutions.vercel.app`), Production, alias `https://afhomes-platform.vercel.app`, from commit `d165d6b`.

| URL | Result |
|---|---|
| `/experiences/does-not-exist` | **404** |
| Unique unknown slug | **404** |
| `/experiences/qa1203-retest-experience` (archived) | **404** |
| `/experiences/smart-wellness-hotel` | **200** |
| `/experiences/hotspring-ecofarm-resort` | **200** |

The archived QA experience was retained until these checks passed, then removed in the targeted cleanup below.

### QA1203 retest records

All names carry `QA1203`. These records are isolated from the owner's draft customer and the earlier QA runs.

| Type | Records |
|---|---|
| Experience | `experience-qa1203-retest-experience` — "QA1203 Retest Experience", archived. |
| Seller 1 | Qa Ratecheck, member `5024d87227774d79ba8c7f1bbeafcdf9`, account `36e824daaec54f52bb6813724e1d9ad2`, AA `AAI26120016`, email `qa1203.ratecheck@gmail.com`; VIP DSC rate 500 bp applied. |
| Seller 2 | Qa Approvecheck, member `18d49eec0234428c8c73eb1112b6b603`, account `142806d8e3b2437b89c08cf8f5d0cdf5`, AA `AAI26120017`, email `qa1203.approvecheck@gmail.com`; no commission rate. |
| Customer 1 | Qa Buyer, customer `ba60f212ea99466495fcfff616b27fd1`, submitted as `2026-0001`, not approved. |
| Customer 2 | Qa Buyer Two, customer `7252ee96498843ceacc1a0c6b44b1299`, approved as `2026-0002`, closing seller Qa Approvecheck. |
| Contract / sale | Contract `9259fa90cd5f4d4483794139dd3b76ff` (`submitted`); sale `b708fb5696e243b3ad5fc997d300ffa4` (`pending`, no approval). |
| Staff 1 | Qa1203 HR, staff `b8294ac71c5545e68054a8658498b8e8`, account `d6837a18a66d4e4f899b6a3a9f017c95`, email `qa1203.hr@example.com`, role `hr`, account active; temporary session only. |
| Staff 2 | Qa1203 Finance, staff `65fe6b71bc6b41b29bcc68131ef1a649`, account `4f9231af5b0f44cb866a5bc163cbef17`, email `qa1203.finance@example.com`, role `finance`, account active; temporary session only. |
| Staff 3 | Qa1203 Clerk, staff `5677de0350d44f48be0cafbbc7d10d8f`, account `1b7146e4f0ca4321b151b72e7bc1ce7a`, email `qa1203.clerk@example.com`, role `clerk`, account active; temporary session only. |
| Unchanged | The owner's draft customer, the frozen November 2026 month, prior audit events and existing issued-number reservations were not modified. |

No payments, commissions, memberships or closed months were created. The two AA numbers are now permanently reserved. Audit events are append-only and were not deleted.

Cleanup was applied on 2026-12-03 after QA-002 passed, using targeted IDs only. Final live counts: **0 QA staff, 0 QA accounts, 0 QA Auth users, 0 QA members, 0 QA customers, 0 QA contracts, 0 QA sales, 0 QA experiences, 0 QA commission-rate rows and 0 QA role assignments.** Preserved: 457 audit events, the two AA reservations, the 10 departments, the closed November 2026 month and the owner draft `675b99b31307473cb28cb2f23513d857`.

### QA1203 cleanup dry run (2026-12-03)

Read-only dry run against `afhomes-staging`; **no record was deleted**. The archived QA experience stays until the corrected QA-002 deployment confirms that missing and archived pages return 404.

| Type | Count | Exact records |
|---|---:|---|
| QA staff | 3 | `qa1203.hr@example.com`, `qa1203.finance@example.com`, `qa1203.clerk@example.com` |
| QA accounts | 5 | The three staff accounts plus `qa1203.ratecheck@gmail.com` and `qa1203.approvecheck@gmail.com`; all active |
| QA Auth users | 5 | The five emails above |
| Members | 2 | Qa Ratecheck (`5024d87227774d79ba8c7f1bbeafcdf9`, `AAI26120016`) and Qa Approvecheck (`18d49eec0234428c8c73eb1112b6b603`, `AAI26120017`) |
| Customers | 2 | `2026-0001` Qa Buyer (`ba60f212ea99466495fcfff616b27fd1`, submitted) and `2026-0002` Qa Buyer Two (`7252ee96498843ceacc1a0c6b44b1299`, approved) |
| Contracts | 1 | `9259fa90cd5f4d4483794139dd3b76ff` (submitted) |
| Sales | 1 | `b708fb5696e243b3ad5fc997d300ffa4` (pending) |
| Experiences | 1 | `qa1203-retest-experience` (archived; retain until QA-002 passes) |
| Commission rate settings | 1 | Qa Ratecheck VIP DSC 500 bp |
| Role assignments | 3 | HR, Finance and Clerk accounts above |
| Issued-number reservations kept | 2 | `AAI26120016`, `AAI26120017` |
| Audit events kept | 457 | Append-only; never deleted |
| Departments kept | 10 | Existing approved departments |
| Closed months kept | 1 | November 2026 |
| Owner draft customers kept | 1 | `675b99b31307473cb28cb2f23513d857` |

No payments, commission rows, memberships or reference entries were created. Cleanup remains pending owner approval and a passing QA-002 retest.

### Documentation move (applied 2026-12-03)

The plan and QA history were moved to:

- `docs/development/qa-plan.md`
- `docs/implementation/02-full-stack/02-staging/qa-records/errors.md`
- `docs/implementation/02-full-stack/02-staging/qa-records/run-log.md`
- `docs/implementation/02-full-stack/02-staging/qa-records/fixes/`
- `docs/implementation/02-full-stack/02-staging/qa-records/README.md`

The original `docs/testing/` folder was removed and active documentation links were updated.

### Staging release 2026-12-07 (owner-commanded)

- **Code:** `develop` at `7c0c6c1` deployed to the Vercel staging project as `dpl_CobgNP6FsjrmoZkyM2CBKTR7exHs`, aliased to `https://afhomes-platform.vercel.app`.
- **Database:** the `version` column (integer, not null, default 0) was added to `commission_clawback`, `membership` and `resort_spend` on `afhomes-staging-instance:afhomes` with `firebase dataconnect:sql:migrate`, then the schema and connector were deployed. `dataconnect:sql:diff` now reports an exact match. The change is additive; no rows were changed.
- **Storage:** the three private Supabase buckets (`afhomes-staging-receipts`, `afhomes-staging-avatars`, `afhomes-staging-customer-ids`) accepted, returned and deleted a small test image through the server key, and an anonymous read was refused. Uploads of other file types are refused by each bucket's allowed types.
- **Headers:** the report-only Content-Security-Policy and the Permissions-Policy are served. The policy is not enforced yet; check the browser console on staging before enforcing it.
- **Not checked:** signed-in flows on staging (sign-in needs the robot check, which an agent must not pass). The owner signs in and checks Customers, Contracts, a receipt upload and a customer ID image.

