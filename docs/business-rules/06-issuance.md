# AFHomes Platform — VIP Card Issuance Business Rules

> Single source of truth for **the unified VIP Number (one number for the Reservation Agreement, the Grant and the Card), issuance, card lifecycle, membership activation and validity, upgrades, historical identifier preservation, and audit requirements**.
>
> **Owner ruling R2 (2026-11-12):** this document follows the company numbering guideline `AFhomes_VIP_numbering_guidelines-v6.2` (NUM, effective 4 October 2026) and the signed VIP Grant validity clause. Sections 1 to 9 and 16 to 20 were rewritten on 2026-11-12. The earlier rule (a separate RA No. plus an activation-dated Card ID) is withdrawn; see amendment items 4 to 8.
> VIP Products and Contracts: `docs/business-rules/05-products.md`.
> Customer Management: `docs/business-rules/04-customers.md`.
> Sales Network: `docs/business-rules/02-network.md`.
> Sales Performance: `docs/business-rules/13-performance.md`.
> IGP Sales: `docs/business-rules/14-igp.md`.

---

## 1. Purpose and Scope

This document defines the approved VIP Card Issuance and Membership Activation business rules for AFHomes Platform.

It governs the VIP Number, its issuance and statuses, card claim and lifecycle, membership activation, membership validity, membership expiration, upgrades, historical identifier preservation, and the related audit requirements.

It does not define Finance verification internals, Stay Points calculation, commission calculations, or refund/cancellation penalty rules.

---

## 2. Module Boundaries

- **VIP Numbering** owns the single monthly VIP Number allocator, number statuses (ACTIVE, UPGRADED, CANCELLED), the "Replaces" chain, and issuance audit.
- **VIP Membership** owns activation, the Card Claim Date, validity and benefits evaluation.
- **Finance** owns the full-settlement verification prerequisite.
- **Customer** owns the customer record and its internal customer id (doc 05 item 4). The VIP Number identifies the transaction, not the person.
- **VIP Products/Contracts** owns finalized contract terms and product configuration.

---

## 3. One Number, Three Documents (NUM §§1, 2, 6)

A single 17-character **VIP Number** is the document control number of the VIP Reservation Agreement, the number of the VIP Grant, and the number printed on the physical VIP Card. There is no separate RA No. and no separately generated Card ID.

- **Issuance trigger (owner decision, 2026-12-15).** After the Administrator approves the sale, issue the VIP Number as soon as approved collections, net of reversals and refunds, cover the full reservation fee on the contract schedule. Do not wait for the signed Reservation Agreement or the next payment. Before issuance, the tier, payment scheme (for P and MM), classification (S/N), closing salesperson and applicable commission rates must be recorded.
- **Missing-rate pause (owner follow-up, 2026-11-12).** Issuance pauses while an applicable approved commission rate is missing: the closing seller's DSC rate, or a recorded referrer's DRI rate (doc 08 §9.1). The application is kept. Issuance resumes once an Administrator or the Super Administrator records the approved rate. An explicitly approved zero is a rate and does not pause issuance. Where one person is both closing seller and referrer, a dated referral reference verified at customer approval is required before DRI attaches.
- **Issuance is a separate event from activation.** A VIP Number may be issued before the purchase is fully paid. Membership activation (section 4) does not create or change the number.
- **One transaction, one number.** Each VIP transaction gets exactly one number. An upgrade is a new transaction with a new number (section 9.3).
- **IGP is separate.** IGP sales never use the VIP Number. They use a separate 16-character IGP Series Number with its own monthly sequence, and carry the seller's JA&D accreditation number (doc 14; owner ruling R13, 2026-11-12). VIP sales use only the AFhomes AA number (section 7).

Separate concepts: (1) customer record, (2) VIP Number and its status, (3) VIP contract, (4) membership activation, (5) Card Claim Date and the physical card.

---

## 4. VIP Membership Activation and Validity

### 4.1 Approved Activation Conditions

Membership activation requires:

1. Finalized contract approved by authorized Admin.
2. Full payment of the entire agreed VIP contract price.
3. Approval of the settling receipts by Finance, an Administrator or the Super Administrator (doc 07 §5.2).
4. Successful official membership activation.

Partial payments and installments do not activate VIP membership.

The system creates the Pending Activation Membership record only once the contract is finalized and the whole purchase price is covered by approved payments. A reversal before activation that reopens the balance returns the purchase to Finance and hides it from Membership until it is fully paid again. Preserve the original record and its history. Activated memberships remain visible and follow the Financial Hold rules.

### 4.2 Actual Activation Date

Use the actual official Membership Activation Date, recorded in Philippine local time (Asia/Manila). Do not assume the activation date is always identical to the original payment date. Do not automatically backdate the official activation date to the date of the final installment if verification or actual activation occurred later.

### 4.3 Membership Validity (owner decision, 2026-12-13, amending owner ruling R2)

> **Amended 2026-12-27:** validity starts on the Card Claim Date, not the activation date. See the 2026-12-27 amendment at the end.

> **Owner decision (2026-12-13):** the Validity Period starts on the **Membership Activation Date**, so every activated membership shows a Valid Until date. This replaces the earlier rule that validity starts on the Card Claim Date. It differs from the signed Grant §I-B(a), which still says the Validity Period commences on the Card Claim Date. The owner chose this deliberately. Legal should confirm it, and the signed Grant template wording is not changed by this document.

The Validity Period starts on the **Membership Activation Date** (section 4.2).

- Valid Until is the activation date plus the contract's validity years, set in the same step as activation.
- The **Card Claim Date** is still recorded: the day the cardholder actually claims the card, or the first anniversary of full settlement if it is not claimed within one year (the deemed date). It no longer starts or changes validity. It still anchors the Points Activation Date and the Stay Points schedule (doc 09).
- Full settlement means the date of the payment that completes the total price, once it has been approved (doc 07 §5.2).
- Validity does not start at reservation, number issuance, contract finalization, an installment or unverified full payment.

Validity length follows the signed contract (Bronze 7, Silver 12, Gold 22 years).

Example: Gold, full settlement verified for a payment dated 2027-03-20, activated 2027-03-25, card claimed 2027-05-02. Validity runs from 2027-03-25 for 22 years. The Card Claim Date of 2027-05-02 anchors the points schedule only. If the card is never claimed, the deemed Card Claim Date is 2028-03-20, and Valid Until is unchanged.

### 4.4 Contract Version

Each contract keeps the validity clause of the template it was signed on. The current signed Grant templates start validity on the Card Claim Date; the platform applies the owner decision of 2026-12-13 (validity from activation) instead, and the owner should have the Grant template reviewed. A future template with a different rule applies only to contracts signed on it.

---

## 5. VIP Membership Status

Customer identity and VIP membership status are separate. Document the distinction between No membership yet, Pending / Not Activated, Active (activated, card not yet claimed or claimed), Expired, Upgraded, and Cancelled.

Number status (NUM §6) is kept beside the number, never inside it: ACTIVE, UPGRADED or CANCELLED.

A customer whose membership expires remains a customer. Preserve the customer record, the VIP Number and its status, the contract, membership history, Finance history, historical benefits, and audit trail. Do not automatically delete or replace expired membership records. Do not invent automatic membership renewal or extension rules.

---

## 6. VIP Number Format (NUM §3)

**YYMMDD NNNNN VT P MM S**, 17 characters, no dash. Example: `26020300001B1C01S`.

| Segment | Length | Source |
|---|---:|---|
| YYMMDD | 6 | Date the VIP Number is issued (Asia/Manila) |
| NNNNN | 5 | Monthly running sequence, 00001 to 99999, resets on the 1st of each month |
| VT | 2 | Tier code (B1, S1, G1 active; B2, S2, P1, R1 are historical products and G2, P2, R2 are reserved, per doc 05 §4) |
| P | 1 | C = Cash, T = Terms/Installment (snapshot at issuance) |
| MM | 2 | Months, 01 to 12 (amended by the owner 2026-11-24; earlier issued numbers are never renumbered); Cash uses 01 (snapshot at issuance) |
| S | 1 | S = Standard, N = Non-Standard |

### 6.1 Monthly Sequence

- One company-wide allocator issues NNNNN in order of issuance within the month. Numbers are never composed by hand.
- Because the date prefix and the monthly sequence are allocated together, a full VIP Number is unique.
- Confidentiality: the reset each month means a number never reveals more than one month's volume (NUM §6).

### 6.2 Snapshot Rule

The tier, payment and classification segments are a snapshot at issuance and are never edited during the number's life. Later schedule changes are reconciled by Finance; they do not reissue the number (NUM §2). Any change to an issued number requires management approval, recorded by the Super Administrator with a reason, and is audited.

### 6.3 Payment Codes (P + MM)

Spot Cash: C01 (C = Cash; 01 = fixed cash duration code; the 01 is not a one-month installment obligation).

Installments: T + two-digit installment duration (e.g., T04 four-month, T12 twelve-month).

Move A, Move B (B1 and B2 merged by doc 05 item 7), and other company payment offers may have distinct names and terms. The approved Move mappings are in amendment item 3 below. Validate how each approved payment scheme maps to the official card identifier's payment category and term segments. Do not guess the duration from a marketing label. Do not assign arbitrary installment codes. The finalized contract must preserve the selected verified payment terms used for official issuance.

### 6.4 Contract Classification (S/N)

S = Standard, N = Non-Standard. See `05-products.md`.

---

## 7. Salesperson Link (NUM §9)

Only the closing salesperson's AFhomes accreditation number is linked to a VIP Number, written as `VIPNUMBER - AANUMBER` (for example `26020100045S1T12N - AAI26020001`). This applies to IST and OST alike. A referrer is recorded separately on the sale and is not part of this link (doc 04; round R5). A JA&D accreditation number is never linked to a VIP Number.

### 7.1 Cancelled Transactions

A cancelled transaction keeps its number with status CANCELLED. The number is never deleted and never issued again.

---

## 8. Process

1. A seller starts the customer draft, the Clerk completes it, and the Administrator approves it (doc 04 §5); the approved customer is then selected.
2. The tier, classification, payment scheme and closing salesperson are recorded. The applicable approved commission rates (DSC for the closing seller, DRI for a recorded referrer) must exist; if one is missing, issuance pauses until an Administrator or the Super Administrator records it (section 3; an approved zero is a rate).
3. The Administrator approves the sale without attesting that the agreement has been signed.
4. A Clerk enters receipts. Finance, the Administrator or the Super Administrator verifies them after sale approval (doc 07 §5.2). Once net verified collections cover the full scheduled reservation fee, issue the VIP Number once with status ACTIVE, using the Manila issue date and monthly sequence. The number does not activate membership.
5. Record the signed Reservation Agreement separately once it is actually signed. Finalize the contract when its finalization checks pass (doc 05). Active Super Administrators and any active role holding the saved `vip-documents.print` permission can prepare or retrieve print-ready documents (doc 01): clearly marked, unnumbered Agreement and VPCAF drafts are allowed; numbered copies use the issued VIP Number. This permission is an editable role setting, not an IMS/SMD-only restriction. **Owner decision, 2026-12-16:** Once the sale is approved and net verified collections cover the full scheduled reservation fee, the issued VIP Number makes both the numbered Reservation Agreement and the VIP Grant ready to print. Do not wait for signing, finalization, or the first installment, including for Spot Cash plans with a reservation fee. For an approved plan without a reservation fee, the Grant uses the saved initial-payment threshold used to issue its VIP Number. If a reversal or refund drops collections below the applicable threshold, pause new Grant prints and reprints without changing the VIP Number. Each new copy uses the latest saved customer details and the approved terms recorded on that contract, not current catalog settings, and keeps the same VIP Number. Printing does not replace a signed copy, record a signature, acknowledge unpaid amounts, or activate membership. Grant printing is available for every approved, configured payment plan through the dynamic contract-driven Grant template; the existing standard four-month Bronze, Silver and Gold plans remain supported, and plans pending approval are not printable. No backfill is planned for test records.
6. Once the contract is finalized and fully paid with approved money, create the Pending Activation membership. Authorized staff then activate it separately (section 4.1).
7. The card bearing the same number is claimed. The Card Claim Date is recorded; validity already started at activation (section 4.3). If the card is not claimed within one year, the deemed Card Claim Date applies.

### 8.1 Integrity Requirement

Issuance must not run twice for the same transaction. A repeated request returns the existing number. Activation and card claim never create another number.

Owner decision amendment (2026-12-09, permanent delete): a deleted VIP Number stays used forever and is never reissued. `IssuedNumberReservation` rows are never deleted and survive the deletion of the contract. This applies even when the Super Administrator permanently deletes the customer or sale (doc 12 amendment, 2026-12-09; the Testing-mode gate was removed 2026-12-13).

### 8.2 Important Distinction

A number may exist without a finalized contract, without full payment, and without activation. A Confirmed Sale may exist without an Active Membership.

### 8.3 Signed Reservation Agreement PDF (owner decision, 2026-12-17)

Recording the signed Reservation Agreement requires uploading the signed PDF; the recording cannot be completed without it. Only a non-empty PDF up to 10 MB is accepted. The file is stored privately in Firebase Storage and its metadata on the contract; storage paths never leave the API.

Replacing the signed PDF requires a reason. Every earlier version stays available in the contract's version history and the audit log; the latest version is the current signed PDF. Anyone who can view the contract may preview or download every stored version, while uploading, attaching or replacing requires `contracts.approve`.

Contracts recorded before this rule remain valid without a stored PDF and show a "Signed PDF Missing" notice. Authorized users may attach the missing signed PDF at any time without changing the recorded signed agreement date. Printing the Agreement reuses the latest stored signed PDF; the temporary merge copy is only a fallback for legacy contracts with no stored PDF.

---

## 9. Issued Number Preservation, Upgrades and Legacy Data

Once issued, a number is never regenerated, never reused (also after cancellation or upgrade), and its segments are never changed without the management approval in section 6.2.

### 9.1 Historical Records

Numbers already issued by the company workbook under NUM keep their exact value and status. Any later in-app staff history entry must keep them unchanged; spreadsheet upload is not a history-entry method. Numbers issued under older rules keep their original form and provenance; they are never reformatted.

### 9.2 Legacy Reconciliation

Old and new numbers coexist without renumbering. Each record keeps the rule it was issued under.

### 9.3 Upgrades and downgrades (NUM §2, §5, §6; OCT R32, R33 and R38; flow built 2026-12-09)

> **Amended 2026-12-27:** unused points are held, not carried over. See the 2026-12-27 amendment at the end.

A card level change follows one of two paths. For a change to a different level, a higher package price is an upgrade, a lower price is a downgrade, and a change at the same package price is refused. A same-level price reduction is not a card level change; it follows the contract price amendment and commission clawback rules in docs 05, 08 and 13.

**Before a VIP Number is issued (Terms Amendment).** The level changes on the same contract and the same sale. The Terms Amendment carries the new product code, plan, price and signed reference. Finance confirmation rebuilds the payment schedule and re-snapshots the benefits, validity, product configuration version and payment code, and updates the sale's product and value (doc 05 §13 item 7). Payments stay on the contract. Any verified money above the new price is presented for Finance refund review through the existing refund process. No new sale, number or commission event is created.

**After a VIP Number exists (replacement sale).** The change is a new transaction and a new sale:

- The replacement contract is finalized with `Replaces: old contract` in its history; the old contract keeps `Replaced by: new contract`.
- The new number uses the next monthly sequence, the new tier code and the change's own payment snapshot. The old number becomes `UPGRADED` or `DOWNGRADED`; it is never reused or renumbered.
- The old card is recalled and voided, and a new card with the new number is issued when ready.
- All verified money on the old level, the ₱10,000 reservation fee included, is credited to the new sale up to the new price (owner decision 2026-12-08). A `credit_transfer` payment is recorded on the new contract and a `transfer_out` adjustment on the old receipts. On a downgrade, the amount above the new price stays on the old contract as a Finance refund item.
- The old sale closes as `Upgraded` or `Downgraded`; a confirmed old sale gets a dated reversal. DSC and DRI follow OCT R32: released unpaid commission is held and paid commission is clawed back. The new sale earns at its own level from zero and releases its own DSC and DRI at its own 40% mark.
- The new card's validity starts on its own activation date.
- Unused Stay Points carry over to the new card through a carry-in ledger entry; the new level's Annual Welcome Gift starts fresh (doc 09 §18).

Standard approvals: a seller or Clerk requests the change, the Administrator approves it, and a different Finance user confirms it. Only the Super Administrator may perform both approval and confirmation. The old customer and seller attribution stay available for audit; the replacement sale records its own seller and referrer (defaulting to the old sale's).

**Owner decision amendment (2026-12-09, card level change follow-ups).**

- A Non-Standard level change requires special approval: the Super Administrator approves, then a different Finance user confirms. Only the Super Administrator may perform both steps. Record both steps in the audit history (doc 05 §13).
- **Non-Standard follow-up (owner, 2026-12-13).** A Seller or Clerk with access to the record may request a level change both before and after VIP Number issuance. Keep the N classification and record the newly agreed price, 1–12 monthly payments, and written justification under doc 05 §10.2. The Super Administrator records a signed approval reference separate from the signed agreement or amendment reference. Audit approval and confirmation separately, and note when the same Super Administrator performs both. Either approver may return the request with a reason at their step; keep the history and require fresh approval and confirmation on resubmission.
- **Direction and excess for Non-Standard changes (owner, 2026-12-13).** Card level, not price, determines the direction (Bronze → Silver → Gold is upwards); equal or opposite-moving prices do not block a change. Apply the signed price to calculations. On either path, any verified payment above the signed price goes to Finance refund review, not an automatic refund. Standard direction rules above are unchanged.
- No change fee, waiting period or request deadline applies.
- The verified credit from the old level satisfies the replacement's initial payment. Finance confirmation issues the new VIP Number when the rates and payment code are ready (doc 07). The new membership cannot start before the replacement is fully paid and the normal activation steps are complete (doc 09).
- For already-paid allowances and Personal Bonus on a removed Closed Deal, and commission clawback on a same-level price reduction, see docs 08 and 13.

---

## 10. Benefits and Membership Entitlements

See `05-products.md` Section 14. VIP Product module owns contractual entitlement definitions and version snapshots; Stay Points module owns actual entitlement evaluation, release and balance accounting; points use is defined by doc 10.

---

## 11. Customer, VIP Number, Contract, Card Claim, and Membership Relationships

See `05-products.md` Section 15.

---

## 12. Finance Integration

See `05-products.md` Section 16.

---

## 13. Sales Network Integration

See `05-products.md` Section 17.

---

## 14. Admin Product Management Permissions

See `05-products.md` Section 18.

---

## 15. Customer Creation Form Reconciliation

See `05-products.md` Section 7 and `04-customers.md`. Customer Creation includes VIP Plan, Contract Classification, and Payment Scheme dropdowns. Blank Draft behavior preserved.

---

## 16. Audit Requirements

Record for card issuance and activation: authorized actor, time of change, previous value, new value, relevant configuration version, effective date where applicable, reason or supporting approval where required. Historical finalized contract terms remain traceable. The audit must capture number issuance (date, sequence, segments), every status change (ACTIVE, UPGRADED, DOWNGRADED, CANCELLED), any approved number correction, activation, and the Card Claim Date (actual or deemed).

---

## 17. Examples

### Example VIP Number

Reservation Agreement signed and recorded on 2027-03-20, the first VIP transaction of March 2027, Gold, Spot Cash, Standard: **27032000001G1C01S** (17 characters).

Breakdown: YYMMDD 270320; NNNNN 00001; VT G1; P+MM C01; S.

The next transaction in March 2027 gets 00002. The first transaction in April 2027 starts again at 00001.

### Validity Example

Gold, 22 years. Full settlement verified (final payment dated 2027-06-10), activated 2027-06-15, card claimed 2027-07-01: validity runs from 2027-06-15. If the card is never claimed: deemed Card Claim Date 2028-06-10, validity unchanged.

---

## 18. Acceptance Criteria

Given / When / Then for core scenarios. Key:

1. Admin creates a VIP tier.
2. Admin edits product pricing for future purchases; existing finalized contract price remains unchanged.
3. Admin updates benefit configurations; historical benefit terms preserved.
4. Admin manages payment schemes per VIP tier.
5. Customer selects VIP Plan.
6. Customer selects Standard classification.
7. Customer selects Non-Standard classification.
8. Customer selects a documented payment scheme.
9. Completely blank Customer Draft is saveable.
10. Authorized Staff prepares a contract.
11. The Clerk prepares a contract (sellers do not prepare contracts; doc 01 §3.7, doc 05 §11).
12. Authorized Admin approves contract finalization.
13. Unauthorized users cannot finalize contracts.
14. Returned contracts can be corrected and resubmitted.
15. Contract finalization preserves approved commercial terms.
16. A draft has no VIP Number. After sale approval, verifying the full scheduled reservation fee issues exactly one number, even before signing. Unverified receipts do not count.
17. Partial payment does not activate membership.
18. Full payment without approval of the settling receipts (by Finance, an Administrator or the Super Administrator) does not activate membership.
19. Finance-verified full settlement satisfies the financial activation prerequisite.
20. The date segment is the VIP Number issuance date (Asia/Manila).
21. The monthly sequence restarts at 00001 on the 1st of each month and never repeats within a month.
22. The Reservation Agreement, the Grant and the card show the same number.
23. Activation and card claim never create or change a number.
24. The number is exactly 17 characters and unique.
25. A cancelled number keeps status CANCELLED and is never issued again.
26. Changing an issued number's segments requires recorded management approval.
27. Spot Cash uses C01; installment codes use the actual approved months.
28. Payment schedule changes after issuance do not change the number.
29. Validity starts on the Membership Activation Date (owner decision, 2026-12-13). The Card Claim Date, or the first anniversary of full settlement if the card is not claimed within a year, anchors the Stay Points schedule only.
30. Numbers already issued by the workbook are entered unchanged through the approved in-app staff history workflow; spreadsheet upload is retired (owner, 2026-12-13).
31. An upgrade issues a new number, marks the old one UPGRADED and links them with "Replaces" (when the upgrade flow is built).
32. Only the closing salesperson's accreditation number is linked to the VIP Number.
33. Repeated issuance requests do not create a second number.
34. Previously issued historical numbers are never renumbered.
35. Each contract keeps the validity clause of the template it was signed on.
36. Confirmed Sales and Active VIP Membership remain separate.
37. Gold supplementary holder uses the shared membership pool.
38. The deemed Card Claim Date is computed from the full-settlement date, not from activation.
39. Gold and Silver prices follow doc 05 items 11 and 13; contracts signed on earlier templates keep their executed text.
40. A Non-Standard contract cannot be finalized without both doc 05 §10.2 approvals (the Administrator or the Super Administrator approves, then Finance confirms; only the Super Administrator may do both).
41. When an applicable approved DSC or DRI rate is missing, VIP Number issuance pauses, the application is kept, and issuance resumes once an Administrator or the Super Administrator records the rate; an explicitly approved zero does not pause issuance.

---

## 19. Reconciliation Report (Summary)

See `05-products.md` Section 19. Card-specific conflicts resolved by owner ruling R2 (2026-11-12): the platform follows NUM v6.2 (one number for the RA, Grant and Card, issued when the signed Reservation Agreement is recorded, monthly sequence) and the signed Grant validity clause (Card Claim Date). The earlier activation-date Card ID and the separate RA No. are withdrawn.

---

## 20. Outstanding Approval Dependencies

- Gold/Silver contract price corrections: resolved (doc 05 items 11 and 13).
- Non-Standard commercial rules: resolved (doc 05 §10.2, item 15).
- Complete payment scheme canonical register from approved docs.
- Tier-code format expansion if needed.
- RA numbering scope uniqueness: resolved (one company-wide monthly allocator, section 6.1).
- Legacy ID reconciliation: resolved (section 9.1, workbook numbers entered unchanged).
- Upgrade flow: rule adopted (section 9.3); building it is a later feature card.
- Missing-rate pause: decided (section 3; doc 08 §9.1); nothing open.

---

## Completion Report

- **Files created/updated:** `docs/business-rules/06-issuance.md`
- **Superseded (owner ruling, 2026-11-12):** the original report listed "Card ID generation, RA No. relationship, activation-date-based numbering". These are withdrawn by R2 (amendment items 4 to 8).
- **Approved rules covered:** VIP Number issuance (unified, at Reservation Agreement recording, with the missing-rate pause), issuance eligibility, card lifecycle, membership activation and validity, historical identifier preservation, audit requirements.
- **VIP Number (2026-11-12; reconciled with NUM v6.2 on 2026-11-26):** YYMMDD = transaction date, the Manila date the number is generated (NUM v6.2 §3.1); NNNNN = monthly sequence; VT = tier; P+MM = payment snapshot; S/N = classification. Example: first transaction of March 2027, recorded 2027-03-20, G1, Spot Cash, Standard → **27032000001G1C01S**.
- **Outstanding approval dependencies:** Listed above.
- **Validation:** All required sections included; no invented rules; documentation only. No code, database, Git, or deployment changes.


## Owner rulings amendment (2026-11-09)

These rulings are authoritative and take precedence over earlier text in this document where they differ. Item numbers here (1 to 9) follow this document's own sequence; the master follow-up list in `docs/implementation/decision-register.md` is numbered separately. Wording such as "Card ID" in items 1 to 3 is historical: the term now means the VIP Number.

1. **Move A and Move B payment codes are unresolved (superseded by item 3).** Their commercial terms are approved (doc 05 amendment), but no Card ID payment-code mapping is authorized for them. C01 applies only to Spot Cash and TXX only to installments, where XX is the actual approved number of months; neither is assigned automatically to a Move arrangement. Move contracts may be prepared, approved, finalized and paid, but membership activation and Card ID issuance stay blocked for them until the owner authorizes the mapping. Existing finalized contracts and issued Card IDs are unchanged. Move B1 and Move B2 are removed (see doc 05 amendment).
2. ~~**Card ID date.** The Card ID uses the official Membership Activation Date, as stated in section 6; the transaction date is not used.~~ Superseded by item 4 below (owner ruling R2): one VIP Number is issued when the signed Reservation Agreement is recorded.
3. **Move A / Move B Card ID payment-code mapping approved.** Effective date: 2026-11-09 (confirmed by the owner on 2026-11-12, doc 05 item 14). Approved mapping (companion to doc 05 amendment item 12; T = installment category plus monthly count; no promotional names appear in IDs):

    | Scheme | Tier | Card ID payment code (P + MM) |
    |---|---|---|
    | Spot Cash | B1, S1, G1 | C01 |
    | 4-Month Installment | B1, S1, G1 | T04 |
    | Move A | B1, S1, G1 | T04 |
    | Move B | B1 | T04 |
    | Move B | S1 | T08 |
    | Move B | G1 | T12 |

    T-category semantics: C01 applies only to Spot Cash; TXX applies to installment-category schemes, where XX is the actual approved number of monthly payments for that scheme and tier. Standard Move contracts proceed to activation once all prerequisites are met (finalized contract, full settlement, approval of the settling receipts by Finance, an Administrator or the Super Administrator, successful activation). **Superseded in part (owner ruling R2, 2026-11-12):** issuance does not wait for activation; the VIP Number is issued when the signed Reservation Agreement is recorded (item 5). Finalized contracts keep their snapshot protection — this mapping does not rewrite finalized terms or previously issued IDs. The unresolved-code block in item 1 now applies only to schemes without an approved mapping. Existing IDs are unchanged. This item supersedes item 1's block for Move A and Move B; item 1 is retained as history.
## Owner rulings amendment (2026-11-12, round R2)

These rulings take precedence over earlier text in this document where they differ.

4. **Unified VIP Number adopted.** The platform follows NUM v6.2: one 17-character number for the Reservation Agreement, the Grant and the Card. The separate RA No. (`YYYY-NNNN`) and the activation-dated Card ID are withdrawn. This does not affect the Customer ID, which keeps the shape `YYYY-NNNN`, is assigned when the customer application is submitted, and identifies the person only (owner ruling A2, 2026-11-12; doc 04 §7.7); the Customer ID is never the VIP Number. The date segment is the transaction date — the Manila date the number is generated (NUM v6.2 §3.1) — and the sequence is monthly. The payment-code mapping in item 3 still applies to the P and MM segments.
5. **Issuance trigger.** ~~The number is issued when the signed Reservation Agreement is recorded (NUM §6).~~ **Superseded 2026-12-15:** the platform issues it after sale approval when the full reservation fee is verified (§3, §8). NUM §2 ("first valid payment") supports this reading; NUM §6 still says signing or Grant execution and needs company alignment.
6. **Validity start.** Amended 2026-12-13: validity starts on the Membership Activation Date, not the Card Claim Date of the signed Grant §I-B(a). The Card Claim Date (actual, or deemed at the first anniversary of full settlement) is still recorded and anchors the Stay Points schedule. Activation still requires full settlement verified by Finance.
7. **Upgrades.** The NUM §5 upgrade rule is adopted (new number, old number UPGRADED, "Replaces" link, old card voided). Building the flow is a later feature card.
8. **Numbers are never reused.** A CANCELLED or UPGRADED number is kept and never issued again.
9. **Missing-rate pause (follow-up, 2026-11-12).** Issuance pauses while the closing seller's approved DSC rate or a recorded referrer's approved DRI rate is missing; an explicitly approved zero is a rate (section 3; doc 08 §9.1).

## Owner rulings amendment (2026-11-16, Approve deal)

This ruling refines section 8 and takes precedence over earlier text in this document where it differs.

10. **Issued inside Approve deal.** The Administrator's "Approve deal" action confirms that the signed Reservation Agreement is on file and issues the VIP Number after the sale approval and before finalization. Steps 1 to 4 of section 8 may be recorded by this one action; each is still audited on its own. Issuance stays once only and permanent, and still pauses while a commission rate is missing (item 9).

## Owner clarification — 2026-11-22: conflicting configuration

For newly saved or updated payment-scheme configuration, a single scheme payment code and a per-tier payment code must not conflict. Matching codes or one configured source are allowed, subject to the existing approved mappings and validation. Reject conflicting configuration rather than choosing one source automatically. This decision does not rewrite existing finalized contract snapshots or issued VIP Numbers.

## Owner ruling — 2026-11-23: first payment and Membership entry

This ruling supersedes the signing-only trigger and date in the November 12 and November 16 amendments. Previously issued numbers keep their original value and date.

1. **Superseded for VIP Number issuance on 2026-12-15 (see §3 and §8).** The former trigger required the signed Reservation Agreement and net approved coverage of the reservation plus first scheduled payment. The 2026-12-16 decision in §8 also replaces this threshold for Grant printing. The company numbering guide NUM v6.2 §2 says first valid payment or formal Grant execution, but §6 says only upon Reservation Agreement signing or Grant execution; the latter conflicts with the new platform trigger. Document Control should align the company text; this task does not change the company source file.
2. Use the Asia/Manila issue date and that month's sequence. Signing, receipt approval, issuance and finalization are separately recorded. Existing issuance checks still apply, including approved commission rates and a valid payment code. A later reversal never renumbers the purchase.
3. Create a Membership record as Pending Activation only after contract finalization and verified full payment. A balance reopened before activation sends the purchase back to Finance and hides it from the Membership list until verified full payment is restored. The existing record and history are retained. An active membership follows Financial Hold.

## Owner decision amendment (2026-12-27, member portal stage 1)

Status: **built locally; not released.** The collaborator reported the owner's approval on 2026-12-27; the project owner confirms it through the Pull Request. This amendment takes precedence over earlier text in this document only where they differ. Design: `docs/implementation/member-portal/README.md`.

1. **When a code may be given.** The membership is active, the VIP Number is issued, the Card Claim Date is recorded (actual or deemed), the card is before its validity end date, it is not on Financial Hold and it was not replaced.
2. **One new code at a time.** It is valid for 72 hours and works once. A new code cancels the earlier code and PIN and ends every open session.
3. **Card changes.** A replacement card, a transfer or an inheritance ends the member's access; the holder needs a new code. After a card level change the old VIP Number no longer opens the app, and the new card needs its own activation, claim and code.

## Owner decision amendment (2026-12-27, VIP cards, Stay Points and counters)

This amendment takes precedence over earlier text in this document where they differ. It is **approved but not yet built**: the application behaves as before until the matching phase of `docs/tasks/vip-plan.md` is built and released. It authorizes no code, migration or release.

This reverses the 2026-12-13 validity decision in section 4.3 and follows the signed Grant.

1. **Validity start.** The Validity Period starts on the Card Claim Date. If the card is not claimed within one year of full settlement, it starts automatically on the first anniversary of full settlement; no staff action is needed. Before claim, the card shows that validity starts when the card is claimed.
2. **Last valid day.** The card is valid through the day before the anniversary that ends its years. The card can be used on that last day.
3. **Existing records.** All current records are sample data (owner, 2026-12-27), so no date correction of real cards is needed. No card may be shortened by any later correction of real records.
4. **Claim record.** Record the Terms of Use version the member accepted and where the signature is kept. Optional until Terms of Use v4 is received. **Waiting for company document.**
5. **Lost, stolen or damaged card.** Stop the card at once. After an identity check and approval, issue a replacement with the same VIP Number and membership and a new issue number. The old card and its QR stop working. A fee receipt is optional. The replacement fee amount is **waiting for company document**.
6. **Card QR.** The QR holds a random code with no name or personal detail. A Gold supplementary holder has a separate code.
7. **Extra card years.** Enter the number of years and the signed notice, preview the old and new end dates, then approve (doc 01, 2026-12-27 amendment). One notice applies once per card. Several card levels may be processed in one previewed batch; upgraded, cancelled and terminated cards are skipped. No card gets extra years without the signed notice. **Waiting for company document.**
8. **Card level change and points (amends section 9.3).** Unused points of the old card no longer move to the new card. They are held: not usable, not moved and not expiring, even if the old card's validity ends. The final points are only those written in the approved Upgrade Agreement (Annex A), credited once, with approval. **Waiting for company document.**
9. **Companion status.** Each card records companion privileges as active, suspended until a date, or withdrawn.
10. **Number format.** The platform keeps numbering guide v6.2. The package's v5.0 citation and 13-character test numbers are not used.
