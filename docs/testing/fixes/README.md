# QA1202 major-fix plan

This plan covers the 11 major findings from the December 2, 2026 staging run. The [findings](../errors.md) record what QA observed, and the [test plan](../plan.md) and [run log](../run-log.md) record what was exercised. Implementation, database changes, and staging or production rollout each require the applicable project-owner approval.

## Phase order

| Phase | Plan | Findings |
| --- | --- | --- |
| 1 | [Retired public offers](01-retired-public-offers.md) | QA-001 |
| 2 | [Customer, payment plan, and commission validation](02-validation.md) | QA-008, QA-009, QA-012 |
| 3 | [Seller referrals and accreditation](03-seller-referrals-and-accreditation.md) | QA-003, QA-010, QA-011 |
| 4 | [Reference Lists and Experiences](04-reference-lists-and-experiences.md) | QA-006, QA-007 |
| 5 | [VIP Numbers and commission release](05-vip-issuance-and-commissions.md) | QA-013, QA-014 |
| 6 | [Regression checks and rollout](06-verification-and-rollout.md) | All 11 major findings |

Phase 1 and Phase 2 can proceed independently. Phase 3 groups seller creation and designation changes so the same seller lifecycle is tested end to end. Phase 5 uses the validated rate settings from Phase 2 and the approved-seller workflow checked in Phase 3. Phase 6 follows the fixes.

## Owner decisions

- **OST sponsorship.** Keep referral codes for eligible sellers. The office reviews every public OST application. Record this decision in the sales-network and accreditation rules during authorized implementation so the older referral-code exclusion is reconciled.
- **Commission rates.** Reject any single rate above 100%. Record this decision in the commission rules during authorized implementation. It establishes an individual ceiling. Combined-rate policy remains open.
- **VIP position rates.** Keep the existing rule that an authorized administrator confirms the seller's service terms before applying the approved position rate to that seller. An explicitly approved zero is valid.

The five minor findings, QA-002, QA-004, QA-005, QA-015, and QA-016, were added to this implementation run by the owner on 2026-12-02. QA-002 is handled with Phase 4, QA-004 and QA-005 with Phase 3, and QA-015 and QA-016 with Phase 5. Implementation evidence is in [implementation-log.md](implementation-log.md).

## Post-run fix

[Staging customer ID image storage](07-staging-customer-id-storage.md) covers the 2026-12-02 owner finding: the SQL Connect free-day quota and the missing staging storage bucket behind the customer ID image upload failure.
