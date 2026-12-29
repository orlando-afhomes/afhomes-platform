# Placeholder issues found on 2026-12-28

A placeholder is the gray text inside an empty box. It should tell the person what to type in that box.

**Status 2026-12-28: groups A to G are fixed in the code, not committed.** The list below describes the problems as they were before the fix, with the suggested wording; the final wording in the code may differ slightly. A check (`src/shared/forms/placeholder-guard.test.ts`) now fails when a Reason or Note box has no text of its own.

Checked on screen: member sign-in and activation pages, and a sample of admin pages (search boxes, Add Staff, Cancel Contract reason). Other admin pages and dialogs were not opened. The owner chose to close without checking the rest (member receipt and bill forms, other admin dialogs) and to keep the Filipino wording.

## Main cause

A box without its own placeholder gets one automatically from `shared/forms/example-text.ts`, which looks only at the label. It cannot tell a refund reason from a cancellation reason, so every "Reason" box shows the same line. Some labels also match the wrong rule.

The shared reason window (`shared/components/modern/form-dialog.tsx`, `ReasonDialog`) has no way to set a placeholder at all.

## A. Wrong example (fix first)

The example does not belong to the box.

| # | Box | Shows now | Better text | File |
|---|---|---|---|---|
| A1 | Searches allowed per device (AA verification settings) | Juan Dela Cruz | 5 (a number inside the allowed range) | `admin/pages/verify-panel.tsx:60` |
| A2 | Unit or lot (IGP projects) | OR-2026-001234 | Block 3 Lot 12 | `admin/pages/igp-projects.tsx:227` |
| A3 | Note If Tickets Or Money Differ (Entrance, close the day) | OR-2026-001234 | Two tickets short, counted twice with the guard | `server/services/vip-work/entrance.ts:46` |
| A4 | Name (program category, government ID, bank and outlet lists) | Juan Dela Cruz | One per list, for example BDO Unibank for banks | `admin/pages/lists-page.tsx:307` |
| A5 | Name (card level) | Juan Dela Cruz | Platinum | `admin/pages/tier-codes.tsx:258` |
| A6 | Name (holiday) | Juan Dela Cruz | Independence Day | `admin/components/redemption-dialogs.tsx:83` |
| A7 | Earning cycles (VIP product) | 500 | 20 (real products use 5, 10 and 20) | `admin/components/vip-dialogs.tsx:162` |
| A8 | Title and Highlight title (experiences) | Weekend Spa Special (both) | Title: Hotspring Resort. Highlight keeps its example. | `admin/pages/experiences-page.tsx:218` |
| A9 | Category (experiences) | Dining, but the help text lists Resort, Restaurant, Community | Resort | `admin/pages/experiences-page.tsx:228` |

## B. Every "Reason" box shows the same line

60 boxes show "Customer asked for a correction", whatever the action is.

### B1. Reason windows (29)

| Window | Better text | File |
|---|---|---|
| Request Fix (contract) | What must the preparer correct? | `admin/components/contract-dialogs.tsx:209` |
| Send Back Non-Standard Terms | Which price, payment or reason must be fixed? | `admin/components/contract-dialogs.tsx:215` |
| Cancel Contract | Why is this contract being cancelled? | `admin/components/contract-dialogs.tsx:244` |
| Approve Special Arrangement | Asks for a reference, but the label says "Reason". Change the label to "Signed approval reference". | `admin/components/contract-dialogs.tsx:249` |
| Set Code | Asks for a reference, but the label says "Reason". Change the label to "Approval reference". | `admin/components/contract-dialogs.tsx:254` |
| Confirm Cancellation, Payments Kept | Why is this cancellation confirmed? | `admin/components/contract-dialogs.tsx:259` |
| Decline Cancellation | Why should the contract continue? | `admin/components/contract-dialogs.tsx:264` |
| Mark Sale as Stopped Paying (3 places) | Last payment date and what the customer said | `admin/components/contracts-table.tsx:134`, `admin/pages/contract-detail.tsx:120`, `admin/pages/sales-page.tsx:160` |
| Return Level Change | What must be corrected in this level change? | `admin/pages/contract-detail.tsx:215` |
| Verify Possible Matching Receipt | Why is this a separate payment? | `admin/components/payment-actions.tsx:472` |
| Reject Payment | Why is this payment not valid? | `admin/components/payment-actions.tsx:472` |
| Return Payment for Correction | What must the submitter correct? | `admin/components/payment-actions.tsx:472` |
| Reject Unmatched Receipt | Why can this receipt not be used? | `admin/components/payment-actions.tsx:581` |
| Send Back to the Clerk (2 places) | What must the Clerk fix? | `admin/pages/customer-detail.tsx:353`, `admin/pages/customers-page.tsx:202` |
| Reject This Registration (2 places) | Why is this registration rejected? | `admin/pages/customer-detail.tsx:362`, `admin/pages/customers-page.tsx:211` |
| Save Data Correction | What changed, and why? | `admin/pages/customer-wizard.tsx:949` |
| Cancel This Reservation? | Why is this reservation cancelled? | `admin/components/restaurant-table.tsx:46` |
| Cancel Commission | Why should this commission not be paid? | `admin/pages/commissions-page.tsx:169` |
| Void Initiated Payout | Why is this payout voided? | `admin/pages/commissions-page.tsx:173` |
| Mark Balance as Not Collected | Why can this balance not be collected? | `admin/pages/commissions-page.tsx:288` |
| Withhold BA | Why is the basic allowance withheld? | `admin/pages/leader-payroll.tsx:425` |
| Reject IGP receipt | Why is this receipt not valid? | `admin/pages/igp-page.tsx:263` |
| Void This Points Use? | Why are these points returned? | `admin/pages/promo-points.tsx:116` |
| Remove Holiday | Why is this date no longer a holiday? | `admin/pages/redemption-table.tsx:137` |
| Reject This Application? | Why is this application rejected? | `admin/pages/registration-applications.tsx:287` |
| Decline This Bill? | What is wrong with this bill? | `admin/pages/stay-points.tsx:365` |
| Make product available or unavailable | Why is sale of this product stopped? / Why can it be sold again? | `admin/pages/vip-products.tsx:237` |

The payment window (`payment-actions.tsx:472`) is one box used for three actions. The table lists each action, but it counts once in the 29.

### B2. Reason boxes inside forms (27)

| Form | Better text | File |
|---|---|---|
| Correct Accreditation Date | Why is the original date wrong? | `admin/components/accreditation-date.tsx:65` |
| Resolve Hold (commission) | Depends on the decision: keep on hold, restore or cancel | `admin/components/commission-shared.tsx:376` |
| Change Contract Terms | Why are the price or payments changing? | `admin/components/contract-dialogs.tsx:72` |
| Change card level | Why is the customer changing card level? | `admin/components/contract-dialogs.tsx:153` |
| Request Cancellation | What did the customer say or do? | `admin/components/contract-dialogs.tsx:202` |
| IGP sale: edit or reissue | What is being corrected, and why? | `admin/components/igp-dialogs.tsx:128` |
| IGP sale: cancel or stopped paying | Depends on the action | `admin/components/igp-dialogs.tsx:263` |
| IGP Grant bands | Why are the price levels changing? | `admin/components/igp-dialogs.tsx:186` |
| IGP collection percent | Why is this percent changing? | `admin/components/igp-dialogs.tsx:232` |
| Request a date fix | How do you know the date is wrong? | `admin/components/late-panel.tsx:157` |
| Confirm Loss Of Gifts | Why does the member lose the gift? | `admin/components/late-panel.tsx:168` |
| Refund Payment | Depends on the type: undo an entry error, or refund | `admin/components/payment-actions.tsx:386` |
| Payroll settings | Which date or suspension changed, and why? | `admin/components/payroll-settings.tsx:89` |
| Stay Points: refund, grant or refuse | Depends on the action | `admin/components/points-dialog.tsx:127` |
| Room points table | Why are the points per night changing? | `admin/components/redemption-dialogs.tsx:60` |
| Non-Standard terms | Why does this customer need special terms? | `admin/components/terms-fields.tsx:56` |
| Add Extra Card Years | Why are extra years given? | `admin/components/vip-changes.tsx:77` |
| Change Contact | Why is the contact changing? | `admin/components/vip-changes.tsx:119` |
| Correct Points | Why are points added or taken away? | `admin/components/vip-changes.tsx:153` |
| Upgrade Points | Which upgrade are these points for? | `admin/components/vip-changes.tsx:181` |
| Basic allowance withholding | Why is it withheld this month? | `admin/pages/allowance-review.tsx:211` |
| Seller rate override | Who approved this rate, and why? | `admin/pages/commission-assignment.tsx:206` |
| Payroll correction | What was wrong in the payroll? | `admin/pages/leader-payroll.tsx:186` |
| Company spreadsheet difference | Why do the two totals differ? | `admin/pages/reconciliation-page.tsx:306` |
| Cancel Booking or Record No-Show | Depends on the action | `admin/pages/redemption-page.tsx:244` |
| Change referrer or rates | Why is the referrer or rate changing? | `admin/pages/sales-page.tsx:66` |
| AA verification settings | Why is the search limit changing? | `admin/pages/verify-panel.tsx:77` |

### B3. VIP work screens (4)

| Form | Better text | File |
|---|---|---|
| Card misuse decision | What proof supports this decision? | `server/services/vip-work/cases.ts:58` |
| Void Slip | Why is this slip voided? | `server/services/vip-work/counter.ts:59` |
| Refused Entry | Why was entry refused? | `server/services/vip-work/entrance.ts:45` |
| Void Visit | Why is this visit voided? | `server/services/vip-work/entrance.ts:55` |

### B4. Other reason boxes

| Form | Problem | Better text | File |
|---|---|---|---|
| Accreditation status change | Same line for cancel, revert and update | Depends on the action | `admin/components/status-action.tsx:138` |
| Suspend, lift or end accreditation | Blank | Depends on the action | `admin/components/accreditation-lifecycle.tsx:166` |
| What the Applicant Should Fix | Blank | Example: upload a clearer ID photo | `admin/pages/registration-applications.tsx:277` |

## C. Every note box shows the same line

7 boxes show "Customer asked for a receipt copy".

| Box | Better text | File |
|---|---|---|
| Note (replacement card: approve or reject) | Why is this approved or rejected? | `admin/components/card-qr.tsx:110` |
| Note (date fix: approve or reject) | Why is this approved or rejected? | `admin/components/late-panel.tsx:167` |
| Note (VIP requests: approve or reject) | Why is this approved or rejected? | `admin/components/vip-changes.tsx:262` |
| Note (promo points) | What were the points used for? | `admin/pages/promo-points.tsx:214` |
| Matching note | How do you know this receipt is for this contract? | `admin/components/payment-actions.tsx:264` |
| Notes (resort bill) | Lunch for four at the restaurant | `admin/components/points-dialog.tsx:124` |
| Notes (restaurant reservation) | High chair needed, one guest has a seafood allergy | `admin/components/restaurant-dialog.tsx:52` |

## D. Receipt number shown where another reference is needed

These show "OR-2026-001234", which looks like an official receipt.

| Box | Should guide to | File |
|---|---|---|
| Written request reference | The member's request letter | `admin/components/card-dialog.tsx:43` |
| Management approval reference | The signed approval | `admin/components/card-dialog.tsx:44` |
| Inheritance document reference | The inheritance document | `admin/components/card-dialog.tsx:48` |
| Signed successor acknowledgement reference | The signed acknowledgement | `admin/components/card-dialog.tsx:49` |
| Signed approval reference (2 places) | The signed approval | `admin/components/contract-dialogs.tsx:175`, `:237` |
| Supporting document reference | The document for the exception | `admin/components/points-dialog.tsx:131` |
| Reason or approval reference (product, payment plan) | A reason or an approval | `admin/components/vip-dialogs.tsx:176`, `:293` |
| Approval reference (approve product) | The signed approval | `admin/pages/vip-products.tsx:248` |
| Payback reference | How the seller paid it back | `admin/pages/commissions-page.tsx:286` |
| Payment proof reference | The uploaded proof | `admin/pages/leader-payroll.tsx:141` |
| Correction reference | The correction paper | `admin/pages/leader-payroll.tsx:185` |
| Payment reference (3 payout forms) | Should follow the payment method, as the receipt number box already does | `admin/components/commission-shared.tsx:268`, `:346`, `admin/pages/leader-payroll.tsx:135` |
| OR / bank reference number | Should follow the payment method | `admin/components/payment-actions.tsx:208` |

## E. Blank boxes with no guide

### Admin screens

| Box | File |
|---|---|
| Find the new holder by name | `admin/components/card-dialog.tsx:45` |
| What Happened | `admin/components/card-qr.tsx:105` |
| ID Checked (2 places) | `admin/components/card-qr.tsx:106`, `admin/components/vip-changes.tsx:117` |
| Terms of Use version accepted | `admin/components/claim-dialog.tsx:27` |
| Where the signature is kept | `admin/components/claim-dialog.tsx:28` |
| IGP Grant "from" price for each level | `admin/components/igp-dialogs.tsx:183` |
| Where The Proof Is Kept | `admin/components/late-panel.tsx:158` |
| Find a contract by customer name | `admin/components/payment-actions.tsx:261` |
| Signed Notice | `admin/components/vip-changes.tsx:76` |
| Points | `admin/components/vip-changes.tsx:152` |
| Supporting Document | `admin/components/vip-changes.tsx:154` |
| Upgrade Agreement | `admin/components/vip-changes.tsx:180` |
| BA, PA and PB adjustment | `admin/pages/leader-payroll.tsx:182` to `:184` |
| Commission percent for each type | `admin/pages/rate-schedule.tsx:515` |
| Position (staff) | `admin/pages/staff-dialogs.tsx:631` |

### VIP work screens

The screen turns off placeholders for all one-line boxes (`admin/components/vip-work.tsx:143`), and the server form has no field for one.

| Box | File in `server/services/vip-work/` |
|---|---|
| Evidence And Where It Is Kept, Member's Answer | `cases.ts:38`, `:55` |
| Pad Number, Given To, Time, Explanation If It Does Not Balance | `counter.ts:43`, `:44`, `:48` |
| Card QR Code, Who Was Refused | `entrance.ts:40`, `:45` |
| Month, From, Complaint, What Was Done | `reports.ts:114`, `:116`, `:120` |
| Room, Counter, Name | `settings.ts:23`, `:27`, `:28` |
| Guest Name | `stays.ts:47` |

### Member app

These have help text for some boxes but no placeholder: VIP Number, one-time code, PIN, receipt number and peso amounts (`panels/customer/activate-form.tsx`, `sign-in.tsx`, `receipt-form.tsx`, `money-field.tsx`, `pin-field.tsx`). New text here is needed in English and Filipino.

## F. Placeholder only repeats the label

The same boxes show real examples on the Seller form, so these also look inconsistent.

| Boxes | File |
|---|---|
| First Name, Last Name, Middle Name, Mobile Number, Email, Telephone, TIN, Job Position | `admin/pages/member-dialogs.tsx:372` to `:432` |
| First Name, Middle Name, Last Name, Email | `admin/pages/my-account.tsx:420` to `:484` |
| First Name, Middle Name, Last Name, TIN | `admin/pages/staff-dialogs.tsx:519` to `:608` |
| Department Name shows "Name" | `admin/pages/department-dialogs.tsx:161` |
| Team Name shows "Enter Team Name" (2 places) | `admin/pages/member-dialogs.tsx:631`, `admin/pages/seller-dialog.tsx:764` |

## G. Too general (lower priority)

| Issue | Where |
|---|---|
| Search boxes show only "Search customers", "Search receipts" and so on. They do not say what can be typed, such as a name or a number. | `shared/components/modern/filter-bar.tsx` and each page's `searchLabel` |
| 74 drop-down lists have no placeholder of their own and show "Type to search". Boxes with a preselected value never show it. | `shared/components/modern/search-select.tsx:57` |
| Mobile number examples use four styles: "0917 123 4567", "09xx xxx xxxx", "09XXXXXXXXX" and "Mobile Number". | `example-text.ts`, `panels/public/components/ost-fields.tsx:39`, `panels/public/site/contact-form.tsx:36`, `admin/pages/member-dialogs.tsx:386` |
| Point examples show 500, but real products give 10,000 to 25,000 points per cycle and 50,000 to 500,000 lifetime points. | `admin/components/vip-dialogs.tsx:164` to `:167` |
| Every peso box shows 25,000.00, including a Reservation fee and a full contract price. It guides the format, not the size. | `example-text.ts` |

## Not a problem

- Boxes that ask the person to type a name or DELETE to confirm a permanent delete.
- Receipt number boxes that already follow the payment method.
- Delete, rate schedule, signed PDF and early payout reason boxes, which already have their own question.
- Boxes that are locked and filled in by the system.
- Date boxes, which show the browser's own date format.

## Suggested order

1. Let the reason window and VIP work forms accept their own placeholder, and stop the shared rule from giving one fixed line to Reason and Note boxes.
2. Fix A (wrong examples).
3. Fill in B, C and D.
4. Fill in E and F.
5. Decide on G.

Add a check that fails when a Reason or Note box has no text of its own, so this does not come back.
