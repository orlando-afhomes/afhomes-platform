# Phase 3 — Restore seller referrals and correct accreditation changes

**Findings** · QA-003, QA-010, QA-011

## Referral codes

New seller records are saved without a referral code, so the public OST application cannot verify an invited applicant's sponsor. The owner confirmed that eligible sellers should have codes and that office review still applies.

1. Issue one separate referral code for each eligible SVD, SSM, or SM when the seller first qualifies, including after an OST becomes eligible. Preserve existing codes. Use opaque codes and enforce uniqueness at the point of saving so parallel requests cannot issue the same code. If a database constraint is needed, inspect existing codes for duplicates before proposing the separately approved change.
2. Use the existing eligibility check for public lookup and check eligibility again when the office approves the application. Expose only the existing safe sponsor fields publicly and show each seller their own code through My Account. An application grants no seller account, accreditation number, or sign-in access.
3. Review existing eligible sellers with missing codes. Record any backfill proposal and seek separate approval before running it against shared records. Reconcile the older wording with the owner's decision in [sales network](../../business-rules/02-sales-network-and-genealogy.md) and [accreditation](../../business-rules/03-ist-ost-accreditation.md).

**Acceptance:** A newly eligible seller can sponsor an application. Wrong, ambiguous, or ineligible codes are rejected. Two concurrent code assignments cannot save a duplicate. The office can still approve, return, or reject an application and each decision is recorded.

## IST/OST conversion

The transfer path changes the seller's designation while leaving the old accreditation class and number in place. Later renewal then uses the old class.

1. On an Administrator or Super Administrator conversion, validate the new genealogy and any required downline moves. Save the seller designation, linked access role, accreditation class, current number, history, and audit together so they all succeed or all fail. Block the change if the current accreditation record is ambiguous.
2. Switch the AAI/AAO prefix and preserve the remaining characters when available. Restore a target identifier previously held by the same seller when the rules allow it. If another seller owns the proposed identifier, allocate the next number from the shared sequence for that month. Old identifiers remain reserved and traceable to their original seller.
3. Preserve the original accreditation date, current expiry, renewal schedule, and historical sales and commissions. Apply the same change path if the operation also qualifies the seller for a referral code.

**Acceptance:** Test conversion in both directions, an existing incompatible downline, a same-owner identifier restoration, and a collision with another seller. Verify that renewal uses the new prefix and that a failed or stale conversion leaves genealogy, access, accreditation, and audit consistent.

## Original accreditation date correction

The accreditation service exposes issuance and renewal, but has no correction action. Add a correction action on the seller detail screen and a corresponding server write. Require an Administrator or Super Administrator, a valid Manila business date, a correction reason, and a check against the original date the reviewer saw. Verify that the record is current and unambiguous. Record the previous and new dates, reason, actor, and time in history and audit.

- **Before a renewal.** Recalculate expiry. If the corrected month changes, update the current number's month using the shared sequence and collision rules. Retain the old identifier and update the seller and accreditation together.
- **After a renewal.** Correct only the original date and record the change in accreditation history and audit. Keep the current renewal number, effective date, and expiry. Determine renewal from renewal history because a conversion can also create number history.

**Acceptance:** Test same-month and different-month corrections, collision handling, conversion history with no renewal, and corrections after renewal. Verify that a missing reason, invalid date, stale form, or unauthorized request leaves the record unchanged.
