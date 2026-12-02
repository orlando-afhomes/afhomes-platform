# Phase 2 — Validate customer details, Gold pricing, and commission rates

**Findings** · QA-008, QA-009, QA-012

## Customer submission

- **Cause.** The shared submission check requires some values but leaves several checks to field feedback in the customer form. The server therefore accepts invalid values when a draft is submitted directly.
- **Change.** Reuse the existing person-name, Philippine mobile, and birth-date validators in the shared submission rule. Use the existing Philippine location data and its normalization to check that the selected city or municipality belongs to the selected province. Use Manila dates. Return errors through the form's existing field-error handling. Apply the shared rule to the existing submission and correction flows. Drafts may remain incomplete.
- **Checks.** Cover mobile numbers with the wrong prefix or length, future birth dates, digits in names, and a city in the wrong province. Include valid names with accents or punctuation and a valid city/province pair. Verify that each rejected submission leaves the customer as a draft without an issued customer number. Confirm a valid submission and partial draft both work.

## Gold Spot Cash

- **Cause.** Payment plan writes validate basic amounts and schedules, but skip checking a Gold Spot Cash amount against its approved price. The payment code sent in QA was `C01`.
- **Change.** Apply the [approved Gold pricing decision](../../business-rules/05-vip-products-and-contracts.md#owner-rulings-amendment-2026-11-09) in the shared create and update checks. A plan offering Gold (`G1`) under `C01` must resolve to ₱312,000 using the plan's effective tier code and price. Represent the amount as 31,200,000 centavos. Keep the approved Move A, 4-Month Installment, and Move B prices. Preserve price snapshots on existing contracts.
- **Checks.** Create and update a Gold `C01` plan with ₱780,000 and confirm both are rejected before saving. Verify a ₱312,000 plan saves, including when the code comes from a tier-specific mapping. Check the other approved Gold pricing paths and an existing signed contract.

## Commission rates

- **Cause.** Personal and position-rate writes accept any non-negative whole number of basis points. They lack the ceiling used in sale-rate corrections.
- **Change.** Use one 0–10,000 basis-point check in the form, request validation, and service paths for personal rates, position rates, and applying a saved position rate. One hundred basis points equals 1%. Confirm the same check covers any supplied standard-rate value. Keep the existing approval and audit steps. When authorized, record the owner's per-rate decision in [commission management](../../business-rules/08-commission-management.md). Existing frozen or paid rates retain their recorded values.
- **Checks.** Verify 0 and 10,000 pass and negative, fractional, 10,001, and 20,000 fail. A saved position rate above the ceiling cannot be applied to a seller. Verify a rejected write creates neither a rate record nor a success audit entry.
