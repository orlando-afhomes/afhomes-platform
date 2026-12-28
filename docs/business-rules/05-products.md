# AFHomes Platform — VIP Products and Contracts Business Rules

> Single source of truth for **VIP product management, payment schemes, contract classification, contract creation/approval, and contract lifecycle**.
> VIP Card Issuance: `docs/business-rules/06-issuance.md`.
> Customer Management: `docs/business-rules/04-customers.md`.
> Sales Network: `docs/business-rules/02-network.md`.
> Sales Performance: `docs/business-rules/13-performance.md`.

---

## 1. Purpose and Scope

This document defines the approved VIP Product and Contract business rules for AFHomes Platform.

It governs VIP tier management, product configurations, pricing and benefits, payment schemes, contract classification, customer VIP selection, contract creation and approval, contract lifecycle, product configuration versioning, and cross-module responsibilities.

It does not define Finance verification internals, Stay Points calculation, commission calculations, or refund/cancellation penalty rules. Those belong to their respective modules.

---

## 2. Module Boundaries

- **VIP Product Management** owns catalog offerings, pricing, benefits, payment scheme associations, availability, and configuration versions.
- **Customer Management** captures VIP Plan, Contract Classification, and Payment Scheme selections without inventing commercial rules.
- **Sales Network** preserves original salesperson, recommender, and team attribution.
- **Finance** owns payment verification, collections, balances, reversals.
- **VIP Membership** owns membership status, validity, and benefits evaluation.
- **Stay Points** owns entitlement evaluation, release and balance accounting; points use is defined by doc 10.

---

## 3. Approved VIP Product Management

VIP product configurations must be Admin-manageable. Authorized Admin personnel may create new VIP tiers, edit existing configurations, configure official tier codes, pricing, validity periods, benefits, available payment schemes, required payment amounts and terms, and control availability for new purchases.

All administrative modifications require audit history.

### 3.1 Historical Contract Protection

Administrative changes must not retroactively alter an existing finalized or signed contract. Every finalized contract must preserve its original agreed terms: VIP tier and product code, product configuration version, agreed purchase price, approved discount/promotion if applicable, payment scheme, payment schedule, contract classification, validity entitlement, contract-specific benefits, and applicable terms and conditions.

New pricing or benefits apply only to transactions eligible under the new configuration. Do not overwrite prior contract terms when Admin updates the current catalog.

### 3.2 Product Retirement

A tier may be made unavailable for future sales without deleting its historical identity. Existing contracts, memberships, card identifiers, and sales remain preserved.

> **Owner decision (2026-12-13): permanent delete of catalog records.** The row Delete button is permanent, with a preview, type-to-confirm, a reason and a delete note. It is available only while the Permanent Delete switch is on (owner decision, 2026-12-14; see rule 12). The rules are:
> - **Product:** a product that any contract or sale uses cannot be deleted (finalized records are protected). Retire it, or deactivate it, instead. An unused product can be deleted.
> - **Card level (tier):** deleting a card level also deletes every product under it. The delete is blocked if any of those products is used by a contract or sale. The card level then stays, and it should be retired instead.
> - Historical contracts keep their own copy of the product code, configuration version, price and terms, as §3.1 requires, so they are not changed by a catalog delete.

---

## 4. Official and Historical VIP Tier Catalog

Established AFHomes Platform VIP tiers:

| VIP Tier | Code |
|---|---|
| Bronze | B1 |
| Silver | S1 |
| Gold | G1 |

Historical ID Generator also references:

| Product | Code |
|---|---|
| Standard Bronze | B1 |
| Super Bronze | B2 |
| Standard Silver | S1 |
| Super Silver | S2 |
| Gold | G1 |
| Elite Prime | P1 |
| Elite Royale | R1 |

Reserved identifiers: G2, P2, R2.

A product code appearing in a historical workbook does not automatically mean the product is approved for sale. Distinguish active/approved products, configurable future products, historical products, reserved product codes, and products requiring additional commercial approval. Do not automatically activate B2, S2, P1, R1, G2, P2, or R2 merely because they appear in the historical reference.

### 4.1 Dynamic Tiers

AFHomes Platform explicitly allows Admin to create additional VIP tiers. Each new tier requires unique product identity, unique approved product code, defined price, defined validity entitlement, defined benefits, available payment schemes, appropriate configuration status, and audit history.

Validate compatibility with the existing VIP Number structure (doc 06), which contains a two-character product-code segment. Do not silently redesign or expand this code segment without approval. If future tier-code requirements exceed the existing format, document as a versioned numbering decision requiring explicit approval.

---

## 5. Standard VIP Product Reference

October 2026 standard-pricing contracts describe these baseline terms:

| Contract Term | Bronze | Silver | Gold |
|---|---:|---:|---:|
| Standard price (Section II / Annex A) | ₱72,000 | ₱240,000 | ₱390,000 |
| Total validity | 7 years | 12 years | 22 years |
| Base + extension | 5 + 2 years | 10 + 2 years | 20 + 2 years |
| VIP discount | 15% | 20% | 25% |
| Annual gift cycles | 5 | 10 | 20 |
| Potential lifetime Stay Points | 50,000 | 200,000 | 500,000 |
| Points per qualifying cycle | 10,000 | 20,000 | 25,000 |
| Weekday points per cycle | 7,000 | 14,000 | 17,500 |
| Weekend points per cycle | 3,000 | 6,000 | 7,500 |
| Qualifying spend per cycle | ₱1,000 | ₱2,000 | ₱3,000 |
| Primary cardholders | 1 | 1 | 1 |
| Supplementary cardholders | 0 | 0 | 1 |

Gold supplementary holder must be an eligible immediate-family member and shares the same membership benefits and points pool. Do not double the Gold Stay Points allocation.

These figures are values stated in referenced standard-pricing contract sections. They are not permission to silently correct contradictory contract text or overwrite historical transactions. Distinguish contract-stated values, current approved catalog values, promotional prices, historical purchase prices, and future Admin-edited configurations.

Stay Points and related benefits remain subject to approved conditions in governing contracts. Do not equate maximum potential points with immediately available, redeemable points. Do not invent a fixed points-to-peso conversion. Do not automatically treat a new VIP product as having the same benefits as Bronze, Silver, or Gold.

---

## 6. Contract Source Conflicts — Mandatory Review

The October 2026 contract reference identifies critical inconsistencies.

### 6.1 Gold Contract Price

**Superseded (owner ruling, 2026-11-12):** the inconsistency below is closed. Owner ruling item 11 (2026-11-10) finalized the Gold prices (Spot Cash ₱312,000, Move A ₱312,000, 4-Month Installment ₱390,000, Move B ₱390,000) and rejected the ₱780,000 figure; item 12 makes Move A and Move B standard approved schemes, so no Gold scheme is held at finalization. The text of this section and §6.1.1 is history only.

The Gold standard contract records ₱390,000 in Section II and Annex A, and ₱780,000 in Section IV. This was a contractual inconsistency.

### 6.1.1 Proposed correction (superseded by owner ruling item 11, 2026-11-10)

Retained as history only; no longer operative following owner ruling item 11 (2026-11-10), which finalized Gold pricing.

The proposed correction is to amend Section IV of the Gold standard contract from ₱780,000 to ₱390,000 so it matches Section II, Annex A, and the approved 4-Month Installment schedule basis. This proposal is not approved and changes no approved price.

**Superseded (owner ruling, 2026-11-12):** the hold on 4-Month Installment and Move B Gold in the paragraph below no longer applies (items 11 and 12). Historical text follows.

Pricing-basis distinction: Spot Cash and Move A Gold carry their own contract-stated package price of ₱312,000 under the Full Payment contracts, the OD-11 Spot Cash release, and the Move A approval, and are not affected by the installment-path conflict; 4-Month Installment and Move B Gold fall back to the catalog ₱390,000 and remain held at finalization until the correction is approved. A scheme may carry its own package price per tier and a contract snapshots that price (see Owner rulings amendment items 5–7).

Affected sources: Gold standard contract Sections II and IV and Annex A. Explicitly unaffected: Full Payment / Spot Cash Gold price ₱312,000, Move A Gold pricing ₱312,000, and the Move B schedule basis.

Approval requirement: a signed management/owner correction recording the contract revision and its effective date.

Revised contract master reference: TBD (record official revision/version + source document when the owner supplies it).

Effective date: TBD (prospective only; set on formal approval).

Effective-date rule: prospective only. Finalized or signed contracts keep their snapshots under §3.1. The original Section II/Annex A versus Section IV discrepancy is retained in the historical record. No backfill, no automatic change of priceStatus, and no automatic finalization of held contracts.

### 6.2 Silver Contract

Resolved by owner ruling 2026-11-12 (amendment item 13). An earlier Silver contract version had an unfinished amount placeholder in Section IV. The updated Silver standard-pricing contract (`AFhomes_Silver_VIP_Grant_Contract_Standard_Pricing_Updated`) states Php 240,000: a Php 10,000 non-refundable reservation fee (part of the price) plus 4 monthly installments of Php 57,500 at zero interest, per Annex A. The updated contract governs. Contracts signed on the earlier template keep their executed text.

Do not silently rewrite these provisions. Do not publish an inconsistent document as a finalized legal agreement. Document the exact discrepancy, source revision, affected tier, and required management-approved correction. Historical signed contracts must retain their actual executed terms.

### 6.3 Contract Versioning

Future approved contract masters must have contract type, revision/version, effective date, approved source document, applicable product configuration, and recorded approval authority. A change to an active contract master must not silently rewrite an existing executed agreement.

---

## 7. Customer Creation — VIP Information

Customer Management business rules must recognize three separate configurable selections:

1. VIP Plan (dropdown sourced from eligible Admin-configured VIP tiers)
2. Contract Classification (dropdown: Standard — S; Non-Standard — N)
3. Payment Scheme (dropdown sourced from official company payment scheme definitions and approved Admin configurations)

Do not replace these dropdowns with uncontrolled free-text entries.

All three selections may remain blank when saving a completely empty or partially completed Draft. Do not make them required for Save as Draft. Submission and contract-finalization validation are separate concerns.

---

## 8. Official Payment Scheme Source Values

The supplied membership workbook includes:

| Source Option | Payment Scheme |
|---|---|
| Spot cash | Spot Cash |
| Move a | Move A |
| Installment 4_month | 4-Month Installment |
| Move b1 40 12 / Move b2 25 12 | Move B (one scheme; see below) |

Owner ruling item 7 (2026-11-09) merged the historical workbook options Move B1 and Move B2 into one scheme, Move B. B1 and B2 are historical source labels only and are not selectable schemes. The approved register is Spot Cash, Move A, 4-Month Installment and Move B, plus Admin-configured schemes.

These values must not be omitted merely because a previous interface included only Spot Cash and Installment. Extract the complete list of approved company payment schemes from available business-rule documents. Do not assume the four values above are necessarily the only options across all source documents.

Produce a canonical option register containing: official display label, stable machine identifier, documented historical label, applicable VIP tier, payment category, required initial payment, down payment, installment duration, installment schedule, commercial status, relevant source document. Only populate commercial terms and applicability when supported by actual approved documents or configurations. The terms of Move A and Move B are defined only by owner ruling items 6 and 7 (2026-11-09); never infer a scheme's financial meaning from its label alone. Do not invent percentages, deposit requirements, or amortization formulas.

### 8.1 Admin-Configurable Payment Schemes

Authorized Admin may create payment schemes, manage availability, associate schemes with selected VIP tiers, configure required initial payment, down payment, installment terms, and applicable amounts or percentages according to company policy. Existing finalized contracts retain the agreed payment schedule. Do not retroactively replace historical contract schedules with newly configured values.

---

## 9. Payment Scheme vs Payment Type

These must be distinct fields.

**Payment Scheme** defines the customer's contractual payment arrangement (e.g., Spot Cash, Move A, 4-Month Installment, Move B).

**Payment Type / Method** represents how a payment is made. Historical membership workbook includes: Cash, Bank Transfer, GCash, Maya, Card, Cheque. Payment Type does not automatically define the customer's contractual installment schedule. Preserve the payment-type list from official company documentation. Finance remains responsible for verifying actual payment transactions. A selected payment method must never be treated as proof that a payment was received.

---

## 10. Standard and Non-Standard Contracts

AFHomes Platform Customer Creation must expose Standard — S and Non-Standard — N.

**Standard contract** uses an applicable company-approved contract offering and approved terms. An Admin-configured product or payment scheme does not become Non-Standard merely because it differs from an earlier product configuration.

**Non-Standard contract** represents a contract that requires individually applicable special or non-standard terms according to company policy. Do not invent approval thresholds, special discount limits, authorized exceptions, Non-Standard pricing formulas, Non-Standard commission formulas, or special Finance exemptions.

### 10.1 Historical Limitation

Older ID Generator rules reserve N but state that Non-Standard issuance was disabled pending a separately reviewed operational workflow. The business owner now requires Standard/Non-Standard to appear as selectable classifications. Reconcile: UI specification must include both; draft selection of either is allowed; classification must be recorded accurately; selecting Non-Standard does not automatically authorize contract finalization; Non-Standard issuance remains subject to approved commercial rules; if those rules have not been approved, document the finalization and issuance hold. Do not silently enable unsupported commercial exceptions.

The hold described above is replaced by the policy in §10.2 (owner ruling 2026-11-12).

### 10.2 Non-Standard Contract Policy (owner ruling 2026-11-12, amendment item 15)

Basis: NUM v6.2 ("Non-Standard (N) transactions require documented justification or approval") and the workbook practice that a deviation from the standard is a logged decision returned for re-approval (AUG R17).

1. **Scope.** A Non-Standard contract may differ from the Standard offering only in its package price (TCP) and its payment schedule (1 to 12 months; amended by the owner on 2026-11-24, the President does not allow 1 to 36 months for a card purchase). Tier benefits, membership validity and all signed contract clauses stay Standard.
2. **Justification.** The preparer records a written justification. The approval screen shows the difference from the tier's standard price and schedule.
3. **Approval, two steps, before finalization.**
   1. The Administrator or the Super Administrator approves the terms and records the justification and the signed-approval reference.
   2. Finance confirms the price and the schedule.
   Only the Super Administrator may do both steps alone; an Administrator approves the terms and Finance confirms (owner follow-up ruling 7, 2026-11-12). The Administrator or the Super Administrator may approve a contract they prepared; the audit history then shows that the same person prepared and approved it (owner authority rule, 2026-11-12, item 17). Only then may an authorized Admin finalize. Each step is audited separately. A rejection at either step returns the contract to Returned with a reason. Any later change to the price or schedule returns the contract to approval.
4. **No price floor.** Each case is judged by the approvers; the platform enforces no minimum price.
5. **Commission and sale measures** use the approved Non-Standard TCP and the actual verified collections, with the same rates, stages and measures as Standard sales.
6. **VIP Number.** The classification code is N; numbering otherwise follows the standard rules.
7. Finance verification of payments, membership activation and every other Standard control apply unchanged.

---

## 11. VIP Contract Creation and Approval

Approved workflow:

1. The office (Clerk or other authorized staff) prepares the VIP contract. Sellers do not prepare contracts (owner follow-up ruling 6, 2026-11-12).
2. Required customer and purchase information is completed.
3. Applicable product and payment terms are selected.
4. The contract is submitted for approval.
5. Authorized Admin reviews the contract.
6. Authorized Admin approves finalization or returns it for correction.
7. An approved contract becomes Finalized.

**Authority:** The Clerk (or other authorized office staff) prepares, submits, corrects and resubmits contracts. The Administrator (or the Super Administrator) approves finalization. Sellers (IST or OST) do not prepare contracts; Sales Network designation grants no contract preparation or approval authority (owner follow-up ruling 6, 2026-11-12).

**Required contract validations:** A contract cannot be finalized without valid customer reference, valid eligible VIP product, applicable product configuration, valid contract classification, approved payment scheme and terms, required contract information, appropriate customer acceptance, and authorized Admin approval. Do not invent additional signed-document requirements if the official contract workflow does not specify them.

**Immutable terms:** Once finalized, preserve the agreed contract snapshot. Subsequent changes to product pricing, benefits, payment schemes, or tier validity must not silently mutate finalized contract terms.

---

## 12. VIP Contract Lifecycle

Conceptual states:

- Draft
- Submitted
- Under Admin Review
- Returned for Correction
- Finalized
- Cancelled, where authorized

Draft contracts may be incomplete. Submitted contracts require appropriate information for Admin review. Returned contracts may be corrected and resubmitted. Finalized contracts preserve agreed commercial terms and approval history. Cancelled contracts retain historical references. Do not invent refund or cancellation penalty rules. Reconcile exact system enums with existing documentation before establishing implementation requirements.

---

## 13. Sales Confirmation vs Contract Finalization

A Finalized contract does not automatically mean a receipt was approved, the customer fully paid, VIP membership activated, or VIP benefits usable. VIP Number issuance is a separate step. After sale approval, verification of the full reservation fee issues the number; signing is recorded separately (doc 06).

A sale is Confirmed (Closed Deal) when approved receipts reach 25% of the contract price, once an Administrator has approved the sale record (doc 13 §4; workbook OPS §4.2, §4.3). Formal contract finalization is tracked separately and is not required for the count (owner follow-up ruling 3, 2026-11-12). Receipts are approved by Finance, an Administrator or the Super Administrator (doc 07).

Sales Network reporting measures the full confirmed contract value under its approved rules. Finance separately manages actual collections and outstanding balances. Do not collapse Confirmed Sales into Active VIP Membership.

---

## 14. Benefits and Membership Entitlements

Every VIP tier must have a defined benefits configuration. Existing Bronze, Silver, and Gold contracts provide reference values for discount percentage, priority reservation privileges, eligible venue scope, entrance privileges, cardholder limitations, supplementary holder eligibility, membership validity, annual Welcome Gift cycles, Stay Points allocation, and qualifying spend requirements.

Do not duplicate the full Stay Points calculation engine inside VIP Product Management. The VIP Product module owns contractual entitlement definitions and version snapshots. The Stay Points module owns actual entitlement evaluation, release and balance accounting; points use is defined by doc 10.

Restrictions: do not claim points are guaranteed immediately on activation, are automatically available in the full lifetime amount, can universally be converted into cash, can be redeemed at unauthorized third-party venues, or can bypass contractual qualifying-spend requirements. Preserve finalized contract benefit terms even when Admin edits a VIP tier.

---

## 15. Customer, VIP Number, Contract, Card Claim, and Membership Relationships

These are distinct business concepts:

- **Customer** — permanent customer identity.
- **VIP Number** — the single 17-character number of the Reservation Agreement, the Grant and the card, also printed on the numbered VPCAF; issued after sale approval and verification of the full reservation fee (doc 06, 2026-12-15 owner ruling). It replaces the former separate RA No. and Card ID.
- **VIP Product** — configurable catalog offering.
- **VIP Application / Purchase** — customer's intended or actual VIP transaction.
- **VIP Contract** — finalized legal and commercial terms.
- **Card Claim Date** — the date the card is claimed (or deemed claimed one year after full settlement); membership validity starts here (doc 06 §4.3).
- **VIP Membership** — membership status, validity, and benefits.
- **Finance Payments** — separately verified financial events.

Do not merge all of these into a single status or identifier. A customer may have multiple VIP-related transactions without requiring a new customer identity for each purchase. Preserve the proper VIP Number-to-purchase-to-contract-to-membership relationship.

---

## 16. Finance Integration

A Clerk enters receipts, and Finance, the Administrator or the Super Administrator approves them (doc 07 §5, owner ruling R6). Finance owns payment verification, installment collections, outstanding balances, full-payment confirmation, payment reversals, and financial reconciliation.

Membership activation must not rely only on user-submitted payment claims. Activation requires verified full settlement of the agreed contract price. The actual membership activation date must be recorded independently from the original payment claim or collection date.

Confirmed Sales may occur before membership activation per approved Sales Network rules. Do not redefine Confirmed Sales as Fully Paid VIP Membership. Do not invent refund percentages, cancellation penalties, or commission clawback rules.

---

## 17. Sales Network Integration

Approved AFHomes Sales Network: IST SVD → SSM → SM; OST members may report directly to SVD, SSM, or SM. A seller (IST or OST) may start a customer draft; the Clerk completes it and the Administrator approves it (doc 04 §5, owner ruling R5, 2026-11-12). Each sale records the closing seller and an optional referrer, either IST or OST, who may be a different person (doc 04 §7.8).

VIP Contract workflows must preserve original salesperson, actual recommender, original selling team, applicable genealogy attribution, and historical team relationship. Sales Network transfers must not retroactively reassign historical sales ownership. Commission calculation remains in its own business-rule document.

---

## 18. Admin Product Management Permissions

Product configuration management is restricted to authorized administrative personnel. The module must respect the approved Organization Management role system. Administrative privileges include permitted management of VIP tiers, tier availability, product prices, product benefits, payment schemes, and contract configuration templates. Administrative access must not be inferred merely from IST designation. Configuration management, contract preparation, contract approval, and membership activation must have clearly distinguished authorities.

Audit requirements: record authorized actor, time of change, previous value, new value, relevant configuration version, effective date where applicable, and reason or supporting approval where required. Historical finalized contract terms must remain traceable.

---

## 19. Reconciliation Report (Summary)

| Subject | Sources to reconcile | Approved AFHomes Platform decision / status |
|---|---|---|
| VIP products | Current approved tiers vs historical catalog | B1/S1/G1 active; B2/S2/P1/R1/G2/P2/R2 not auto-activated |
| Dynamic tiers | New business decision vs two-character tier codes | Admin can create tiers; validate compatibility with VT segment |
| Payment schemes | Official workbook options vs Admin-configurable offers | Spot Cash, Move A, 4-Month Installment, Move B (B1/B2 merged, item 7); plus Admin-configured schemes |
| Contract classification | S/N selection vs legacy Non-Standard restriction | Both selectable; Non-Standard finalization follows the §10.2 policy (2026-11-12) |
| Contract prices | Gold and Silver source inconsistencies | Gold resolved by owner ruling item 11 (2026-11-10); Silver resolved by item 13 (2026-11-12, updated contract, Php 240,000) |
| VIP number | NUM unified number vs separate RA No. and activation-based Card ID | One number under NUM v6.2. YYMMDD uses the Manila issue date under the 2026-11-23 owner ruling (doc 06). |
| VIP sequence | Monthly sequence vs RA-derived sequence | Monthly company-wide sequence, reset each month (NUM) |
| RA scope | RA uniqueness and possible collision scenarios | Superseded (R2, 2026-11-12): the RA carries the VIP Number from one company-wide allocator, so collisions are prevented, not flagged (doc 06) |
| Card issuance | Final activated ID vs earlier contract-stage issuance proposal | The VIP Number is issued once the signed agreement and qualifying payment requirements are met. Activation and card claim never create a number (doc 06). |
| VIP activation | Full Finance-verified payment prerequisite | Required |
| Validity start | Activation date vs signed Grant Card Claim Date | Card Claim Date, or first anniversary of full settlement if unclaimed (R2, 2026-11-12) |
| Customer form | VIP dropdowns and blank Draft behavior | Three dropdowns; blank Draft preserved |
| Sales recognition | Confirmed Sales vs Active VIP Membership | Remain separate |

---

## 20. Acceptance Criteria

Given / When / Then for core scenarios (key scenarios; the full list is in the project documentation). Key:

1. Admin creates a VIP tier.
2. Admin edits product pricing for future purchases; existing finalized contract price remains unchanged.
3. Admin updates benefit configurations; historical benefit terms preserved.
4. Admin manages payment schemes per VIP tier.
5. Customer selects VIP Plan, Standard/Non-Standard, and documented payment scheme.
6. Completely blank Customer Draft is saveable.
7. The Clerk (office) prepares the contract; the Administrator approves finalization; sellers cannot prepare contracts.
8. Unauthorized users cannot finalize contracts.
9. Returned contracts can be corrected and resubmitted.
10. Contract finalization preserves approved commercial terms.
11. The VIP Number is issued after sale approval when net verified collections cover the full reservation fee. Record the signed Reservation Agreement separately (doc 06).
12. Partial payment does not activate membership.
13. Full payment without Finance verification does not activate membership.
14. Finance-verified full settlement satisfies financial activation prerequisite.
15. The Manila VIP Number issue date is the date source for YYMMDD.
16. The monthly sequence restarts at 00001 each month.
17. No independently incremented VIP sequence is used.
18. The Reservation Agreement, Grant and card carry the same VIP Number.
19. The VIP Number remains exactly 17 characters and unique.
20. A cancelled or upgraded number is never issued again.
21. Spot Cash uses C01 where applicable; installment codes use actual approved term values.
22. The VIP Number remains associated with the correct customer, contract and membership.
23. Repeated Reservation Agreement recording, activation or card claim does not generate multiple VIP Numbers.
24. Previously issued historical IDs are never silently renumbered.
25. VIP Number issuance (dated by Reservation Agreement recording) does not retroactively rewrite legacy IDs.
26. Confirmed Sales and Active VIP Membership remain separate.
27. Gold supplementary holder uses shared membership pool.
28. Validity starts on the Membership Activation Date (owner decision, 2026-12-13; doc 06 §4.3).
29. Gold and Silver prices follow owner rulings items 11 and 13; contracts signed on earlier templates keep their executed text.
30. A Non-Standard contract cannot be finalized without both §10.2 approvals (the Administrator or the Super Administrator, then Finance; only the Super Administrator may do both).
31. A sale counts as Confirmed at 25% approved collection once the sale record is approved, without waiting for contract finalization.

---

## Completion Report

- **Files created/updated:** `docs/business-rules/05-products.md`
- **Approved rules covered:** VIP product management, payment schemes, contract classification, contract approval, VIP Number issuance (cross-ref, doc 06; the earlier RA-derived and activation-based Card ID numbering is superseded by R2), membership activation (cross-ref), VIP validity.
- **Official dropdown source mapping:** VIP tiers B1/S1/G1 (plus historical/reserved); payment schemes Spot Cash, Move A, 4-Month Installment, Move B (plus Admin-configurable); payment types Cash, Bank Transfer, GCash, Maya, Card, Cheque; contract classifications Standard (S), Non-Standard (N).
- **Outstanding approval dependencies:** tier-code format expansion if needed. Gold and Silver prices and the Non-Standard policy were resolved by owner rulings items 11, 13 and 15.
- **Validation:** All required sections included; no invented commercial terms; documentation only. No code, database, Git, or deployment changes.
## Owner rulings amendment (2026-11-09)

These rulings are authoritative and take precedence over earlier text in this document where they differ.

1. **Spot Cash** was held pending the owner decision (OD-11). Superseded by item 5 below, which releases it. Existing finalized Spot Cash contracts are untouched.
2. **Payment scheme register:** terms and tier applicability appear only where an approved document or Admin configuration supports them. The earlier hold on Move A, Move B1 and Move B2 is superseded by items 6 and 7 below.
3. **Supplementary holder** is allowed only when the selected product permits one (currently Gold).
4. **Internal customer identifier:** new customers receive a secure random, numeric-only, pattern-free internal id. **Superseded (owner ruling, 2026-11-12):** "The RA number rule is unchanged" no longer applies. There is no separate RA number; the Reservation Agreement carries the VIP Number (R2, doc 06). The internal id remains a technical identifier, and the Customer ID `YYYY-NNNN` (assigned when the application is submitted, doc 04 §7.7) identifies the person only.

5. **Spot Cash released (OD-11, 2026-11-09).** Spot Cash is available at the Full Payment contract prices: Bronze Php 54,000, Silver Php 192,000, Gold Php 312,000. It takes the Php 10,000 reservation fee (part of the price), with the balance due within 7 days of the reservation. A scheme may carry its own package price per tier; a contract snapshots that price. Gold Spot Cash is not held by the Gold installment price conflict.
6. **Move A approved (2026-11-09).** The Spot Cash package price is paid as the Php 10,000 reservation fee plus 4 equal monthly payments: Bronze Php 11,000 (slide 15 of the Group VIP IST Presentation, over slide 13), Silver Php 45,500, Gold Php 75,500.
7. **Move B approved (2026-11-09) as one scheme.** The installment package price is paid as a 40% down payment that includes the reservation fee, then equal monthly payments: Bronze 4 x Php 10,800, Silver 8 x Php 18,000, Gold 12 x Php 19,500. Move B1 and Move B2 are removed from the register because no official source supports that split. **Superseded (owner ruling, 2026-11-12):** the sentence "The Gold installment price conflict still holds Gold Move B at finalization" no longer applies (items 11 and 12). No source dates the down payment; it stays undated until staff enter a date.
8. **Special arrangement approval (superseded by item 12).** Each Move A or Move B contract needs written approval before finalization. Only a Super Administrator records it, with the reference of the signed approval, and a Super Administrator may approve a contract they prepared. The approval is audited and kept on the contract separately from the payment code.
9. **Due dates** derive from the reservation date: the reservation fee is due that day, monthly installment N is due N months later (clamped to the month end), and a Spot Cash balance is due 7 days later. Staff may override the dates while a contract is Draft or Returned.
10. **No interest** is ever charged; a scheme has no interest field. Scheme configuration changes are validated (exact positive centavo amounts that add up to the package price per tier), versioned with an effective date and audited, and need no second approver.
11. **Gold pricing finalized (2026-11-10).** Effective date 2026-11-10. Final Gold prices: Spot Cash ₱312,000 / Move A ₱312,000 / 4-Month Installment ₱390,000 / Move B ₱390,000. The ₱780,000 figure is rejected and is no longer active or unresolved. This ruling supersedes the pending-price-resolution requirement (the previous §6.1.1 proposal and any hold-pending-resolution language for Gold).
12. **Move A and Move B are standard approved schemes.** Effective date: 2026-11-09 (confirmed by the owner on 2026-11-12, amendment item 14). Move A and Move B are standard approved schemes — no per-selection Super Admin written approval is required; the normal Standard preparation/acceptance/review/finalization path is mandatory. Non-Standard exceptions keep their restrictions. Historical arrangement approvals and audits are preserved. Approved VIP Number payment-code mapping (T = installment category plus monthly count; no promotional names appear in IDs; the contract keeps the exact scheme, price, schedule, and version):

    | Scheme | Tier | VIP Number payment code |
    |---|---|---|
    | Spot Cash | B1, S1, G1 | C01 |
    | 4-Month Installment | B1, S1, G1 | T04 |
    | Move A | B1, S1, G1 | T04 |
    | Move B | B1 | T04 |
    | Move B | S1 | T08 |
    | Move B | G1 | T12 |

    Card issuance only on activation after finalization, full settlement, and Finance verification. (The VIP Number is issued earlier, when the full reservation fee is verified after sale approval: owner decision 2026-12-15, doc 06.) This item supersedes item 7 (Gold hold language for Move B) and item 8 (per-contract written approval); it preserves items 5, 6, 9, 10, 11.

## Owner rulings amendment (2026-11-12)

These rulings come from the 2026-11-12 decision round R1 and take precedence over earlier text in this document where they differ.

13. **Silver price finalized.** The updated Silver standard-pricing contract governs: Php 240,000 for 4-Month Installment (Php 10,000 reservation fee plus 4 x Php 57,500, zero interest). Spot Cash, Move A and Move B Silver keep items 5 to 7. The §6.2 placeholder note is history. Contracts signed on the earlier template keep their executed text.
14. **Move A and Move B effective date** is 2026-11-09, the approval date (item 12).
15. **Non-Standard policy approved.** See §10.2: only price and schedule may differ, the Administrator or the Super Administrator approves and then Finance confirms (only the Super Administrator may do both; see item 17), there is no price floor, and commission uses the actual TCP. This replaces the §10.1 finalization hold.
16. **Company source authority.** When a company workbook source conflicts with this platform document, the workbook (the live manual process) wins by default. Exceptions where the stricter rule wins: signed contracts, privacy, legal and Finance control rules. Dated owner rulings outrank both. The Ruling Addenda of 2026-08-20 (AUG) and 24 Sep Issue 3 (OCT) count as approved company practice. The IST Commission and Clawback Addendum stays a DRAFT and is not applied until signed. The current company set is listed in `MASTER_FILE_REGISTER-issue29-2026-11-07`.
## Owner rulings amendment (2026-11-12, rounds R4–R5 and authority rule)

This ruling takes precedence over earlier text in this document where it differs.

17. **Non-Standard approval authority.** In §10.2 step 3, the Administrator or the Super Administrator approves the terms, then Finance confirms the price and schedule. The Super Administrator may do both steps alone. Under the owner authority rule (doc 01 §3.7), the Administrator or the Super Administrator may approve a contract they prepared, and the audit history shows that the same person prepared and approved it. This amends the original ruling of item 15, under which only the Super Administrator approved; item 15 above already states the amended rule.

## Owner rulings amendment (2026-11-12, follow-ups)

These rulings take precedence over earlier text in this document where they differ. Item numbers here follow the master follow-up list in `docs/implementation/decision-register.md` where they correspond to it; the numbering of this document's own items is preserved because other documents cite it.

18. **Counting without finalization.** A sale counts at 25% once the Administrator has approved the sale record. Formal contract finalization is tracked separately and is not required for the count (workbook OPS §4.2; doc 13 §4). Section 13 no longer makes a finalized contract a precondition for Confirmed Sales.
19. **Contract preparation.** Sellers do not prepare contracts. The office (Clerk) prepares and the Administrator approves (sections 11 and 20). This replaces "Authorized Staff or IST prepares the VIP contract".
20. **Non-Standard approval (confirms §10.2).** The Administrator approves and Finance confirms. Only the Super Administrator may do both steps alone.

## Owner rulings amendment (2026-11-15, VIP tier levels and product details)

These rulings extend sections 3, 3.1, 3.2 and 4.1 and take precedence over earlier text in this document where they differ. They change how the catalog is managed, not any price, term or business rule. The numbering continues this document's own items.

21. **Tier levels are managed records.** A VIP tier level has a name, a colour, a display order and a status. The Administrator or the Super Administrator can add, rename, recolour, reorder and retire levels. A level is deleted permanently only when none of its products is used by a contract or sale; deleting it also deletes its products (§3.2, owner decision 2026-12-13). A level used by a finalized record is retired instead.
22. **Products reference a tier level.** Each VIP product points to one tier level. Retiring a level makes it unavailable for new products and new sales; existing products, contracts, memberships and VIP Numbers keep their original level.
23. **Optional image and description.** Each VIP product may have an optional image and an optional description. They are presentation only and carry no contractual terms.
24. **Product code rule.** A new product code is exactly one letter followed by one digit. It must be unique and may not be a reserved or historical code (§4: B2, S2, P1, R1, G2, P2, R2). The two-character product-code segment of the VIP Number (doc 06) is not changed.
25. **Finalized contracts are never rewritten.** Changing or retiring a level, or changing a product's image, description or code configuration, never alters a finalized or signed contract (§3.1). Every change keeps its audit history.

## Owner rulings amendment (2026-11-16, simpler customer-to-contract flow)

These rulings refine section 11 and items 9 and 12 and take precedence over earlier text in this document where they differ. They remove repeated steps; no price, term or approval is removed.

26. **Contract submitted with the customer.** Registering a customer with a contract submits the contract in the same action, and the submit event is recorded as before (§11 step 4). Staff do not reopen the contract to submit it. If that submit is refused, the contract stays a Draft and staff submit it from the contract page.
27. **Due dates follow the reservation date** (item 9). Unsigned terms can be corrected while Draft or Returned. Changes after approval use the amendment workflow in §13.
28. **Customer acceptance is captured once,** in the application Review step or in the Prepare contract dialog. The edit dialog asks for it only while it is still missing.
29. **Standard is the default.** New applications default to Standard (S). Non-Standard (N) remains selectable and is handled under §10.2.
30. **Approve deal (§11, §12).** The Administrator approves the customer and sale without recording a signature. Approve Deal is refused, with nothing changed, while a commission rate is missing or a cancellation is open. Record the signed Reservation Agreement only when it is actually on file. Finalize only after the signing and finalization checks pass. Keep each event separately audited. Receipt approval issues the VIP Number under doc 06; a held contract keeps its issued number.
31. **No separate review step.** The "Start review" step is removed. Submitted means waiting for the Administrator. The Under Review status stays readable for older records. Non-Standard (N) contracts stay held at finalization until both §10.2 approvals (Administrator, then Finance) are recorded, as built under item 32.

## Owner rulings amendment (2026-11-16, Non-Standard approval)

This ruling implements §10.2 and items 15, 17 and 20. Where a company workbook only marks a sale Standard or Non-Standard with a 1 to 36 month term, §10.2 governs (item 16).

32. **Non-Standard terms and approval, as built.**
    1. **Terms.** Staff who prepare an N contract enter the total price, the number of monthly payments (a whole number from 1 to 12, amended 2026-11-24) and a written reason. The screen shows the normal price and number of payments of the chosen card level and payment plan, and the contract keeps them as a snapshot. The price is a whole-centavo amount above the plan's reservation fee; there is no minimum price (§10.2 rule 4).
    2. **Schedule.** The plan's normal reservation fee comes first. The rest of the price is split into equal monthly payments, and the last payment takes the leftover centavos so the total is exact. Due dates follow the reservation date (item 9). The required initial payment is the reservation plus the first monthly payment, as for Standard schedules. A down payment, uneven payments or a cash-only Non-Standard deal are not provided.
    3. **Payment code.** The VIP Number payment code is `T` plus the months in two digits (`T01` to `T36`), and the classification code is N (§10.2 rule 6). Once the VIP Number is issued the number of months can no longer change, because an issued number is never renumbered (doc 06).
    4. **Step 1, Administrator.** For an N contract not yet approved, "Approve deal" (item 30) shows the normal and Non-Standard price and payments and the reason, and requires the signed-approval reference. It records step 1 (approver, time, reference, and whether the approver also prepared the contract) and then runs its usual steps; the contract stays held for Finance.
    5. **Step 2, Finance.** A user with Finance verification rights confirms the terms or sends the contract back with a reason. Whoever approved step 1 may confirm only as Super Administrator. Once Finance confirms, the hold lifts and the Administrator finalizes by running Approve deal again.
    6. **Send back.** A return at either step (Return for Correction by the Administrator, Send Back by Finance) clears both approvals. Staff may change the price, payments or reason only while the contract is Draft or Returned, and only while its sale is still pending; the change clears both approvals, updates the sale value used for commission (§10.2 rule 5) and is audited.
    7. **Audit.** Step 1, step 2 and a change of terms are recorded in the contract history and the audit log, with "same person prepared and approved" and "same person approved and confirmed" noted when they apply.

## 13. Amendments to signed or finalized terms

1. An authorized contract preparer may propose a change to total price or available payment plan at any contract status, including finalized and cancelled. A proposal records the reason and, when the Reservation Agreement is signed, the signed amendment reference. It does not change the current terms.
2. The Administrator approves the proposal and Finance confirms it. The Super Administrator may perform both steps. The same Administrator cannot approve and confirm. A new proposal replaces an older confirmed amendment only after it is separately approved.
3. Finance confirmation records the amended total, scheme, schedule and approval date. All receipts remain in the ledger and count toward the amended balance. Any excess is presented for Finance review through the existing refund process.
4. A confirmed sale receives a signed price difference adjustment in the first open reporting month. Closed months and prior sale events remain unchanged (doc 13 §6). Preserve previous terms, amended terms, reason, reference, approvers and dates.
5. Commission already paid is not silently rewritten. Flag the amendment for Finance review. Any payout correction follows existing commission and clawback rules.
6. For a cancelled contract, record the approved amendment in its history without changing cancellation status or creating a new payable balance.
7. Tier, benefits, validity, and signed legal clauses do not change through this workflow, except a **card level change before a VIP Number is issued** (owner decision 2026-12-08; doc 06 §9.3). The amendment then carries the new product code and, on confirmation, rebuilds the schedule, benefits, validity, product configuration version and payment code and updates the sale's product and value. A level change after a VIP Number exists is a replacement sale under doc 06 §9.3, not a terms amendment. Non-Standard prices and schedules continue to follow §10.2.

**Owner decision amendment (2026-12-09, card level change).** A Non-Standard contract may change card level only through special approval: the Super Administrator approves, then a different Finance user confirms. Only the Super Administrator may perform both steps. Record the approval and confirmation in the audit history. No change fee or waiting period applies, and there is no deadline for requesting a level change. If a replacement contract is required, its membership cannot start before the replacement is fully paid (doc 06 §9.3 and doc 09).

**Owner follow-up (2026-12-13).** Keep classification N and record the signed price, 1–12 monthly payments, and written reason. A Seller or Clerk with record access may request the change. The signed approval reference is separate from the signed amendment or replacement agreement reference. Return with a reason at either review step; a corrected request starts both steps again. See doc 06 §9.3 for the two paths.

**Owner amendment (2026-12-17, signed Reservation Agreement PDF).** Recording the signed Reservation Agreement requires its signed PDF: a non-empty PDF up to 10 MB, stored privately. Replacement needs a reason and keeps every earlier version in the contract history and audit log. Contract viewers may preview or download stored versions; uploading, attaching or replacing requires `contracts.approve`. Previously recorded contracts without a stored PDF keep their recorded date, show a "Signed PDF Missing" notice, and may be backfilled at any time. Print Agreement uses the latest stored signed PDF instead of asking for another upload. Full rules are in doc 06 §8.3.

## Owner decision amendment (2026-12-27, VIP cards, Stay Points and counters)

This amendment takes precedence over earlier text in this document where they differ. It is **approved but not yet built**: the application behaves as before until the matching phase of `docs/tasks/vip-plan.md` is built and released. It authorizes no code, migration or release.

1. **Card levels on sale.** Only Bronze (B1), Silver (S1) and Gold (G1) are sold. The company test package marks these as "Legacy" and Super Bronze (B2), Super Silver (S2), Elite Prime (P1) and Elite Royale (R1) as "Open". This changes only when the company confirms in writing and provides their signed Grants and prices. **Waiting for company document.**
2. **Grant versions.** The package cites Bronze v6.10, Silver v1.8 and Gold v1.8. The platform holds and prints Bronze v6.8, Silver v1.6 and Gold v1.6. No term changes until the newer Grants are received and reviewed. **Waiting for company document.**
3. **Extra card years.** The base and extension years of each Grant stay (7, 12 and 22). More years may be added only under a signed company notice, with the number of years typed in, under doc 06 (2026-12-27 amendment). Extra years create no extra Stay Points tranches.
