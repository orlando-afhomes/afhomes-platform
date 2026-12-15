# VIP Numbering Guide Update — Document Control Draft

**Status: Draft for Document Control review. Not approved and not in effect. The official AFhomes VIP Numbering Guidelines v6.2 and all company source files are untouched.**

Prepared: 2026-12-15
Target document: `AFhomes_VIP_numbering_guidelines-v6.2-10042026.docx` (v6.2, effective 4 October 2026)
Platform reference: `docs/business-rules/06-issuance.md` §3, §8 steps 4–5, and the owner decision of 2026-12-15

## Purpose and scope

This draft proposes one numbering-trigger rule for Document Control: issue the single VIP Number after the sale is approved and verified collections cover the full reservation fee on the contract schedule. Recording the signed Reservation Agreement is a separate event and is not a condition for issuing the number.

The draft does not address Grant validity wording or any other open Grant wording issue.

## Proposed changes to NUM v6.2

### 1. Section 2 — Scope and Core Logic

**Current text:**

> This policy applies to all VIP transactions. The number is generated upon receipt of the first valid payment or formal grant execution.

**Proposed replacement:**

> This policy applies to all VIP transactions. One VIP Number is generated after the sale is approved and AFhomes verifies collections, net of reversals and refunds, that cover the full reservation fee on the contract's payment schedule. The number is issued once and does not wait for the signed Reservation Agreement, contract finalization, or full payment. The signing of the Reservation Agreement is recorded separately.

### 2. Section 6 — Administrative Rules

**Current text:**

> The number is issued only upon signing of Reservation Agreement or Grant execution.

**Proposed replacement:**

> The number is issued only after the sale is approved and verified collections, net of reversals and refunds, cover the full reservation fee on the contract schedule. Unverified receipts do not count. Signing of the Reservation Agreement is recorded separately and is not a condition for issuance. The number is issued once; a later reversal or refund does not renumber the purchase.

### 3. Section 3.1 — Date segment clarification

This aligns the date segment with the platform rule that the date is the Manila issue date. Document Control may accept this together with the trigger change or defer it separately.

**Current text:**

> Transaction date, 2-digit year. e.g. 260203 = 03 Feb 2026

**Proposed replacement:**

> VIP Number issue date (Asia/Manila), 2-digit year. e.g. 260203 = 03 Feb 2026 issued in Manila.

## What remains unchanged

- One 17-character VIP Number (`YYMMDDNNNNNVTPMMS`) for the Reservation Agreement, Grant, and VIP Card.
- Monthly sequence reset to `00001` on the first of each month; one company-wide allocator; no manual composition.
- Payment-type and months segments remain a snapshot at issuance and are not edited when payments change.
- Upgrade rules: a new number, old number marked `UPGRADED`, `Replaces` link, old card recalled and voided; numbers are never reused.
- Statuses remain outside the number: `ACTIVE`, `UPGRADED`, or `CANCELLED`.
- Non-Standard transactions still require documented justification or approval; changes to an issued number still require management approval.
- Salesperson linkage remains only the closing salesperson's AFhomes accreditation number.
- Previously issued numbers and historical records keep their original values and dates.

## Why this change is needed

NUM v6.2 currently has two different trigger statements. Section 2 says the number is generated on the first valid payment or formal grant execution; Section 6 says only upon signing the Reservation Agreement or Grant execution. The approved platform rule in `docs/business-rules/06-issuance.md` §3 and §8 now issues the number after sale approval and verification of the full scheduled reservation fee, and records signing separately.

## Separate events after approval

The guide should keep these events distinct:

1. Sale approved.
2. Receipts verified; collections net of reversals and refunds cover the full reservation fee on the contract schedule.
3. VIP Number issued once using the Asia/Manila issue date and monthly sequence.
4. Signed Reservation Agreement recorded separately when actually signed.
5. Contract finalized when finalization checks pass.
6. Full payment verified and membership activated when activation requirements are met.

Issuing the number does not activate membership. Any later reversal or refund does not renumber the purchase and is handled under the payment and correction rules.

## Document Control next step

Review the three proposed text replacements above. When approved, publish them in the next revision of the official guidelines, record the new revision and effective date, and leave the official current file untouched until that approval is recorded.
