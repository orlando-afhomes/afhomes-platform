# QA1202 major-fix plan

This plan covers the 11 major findings from the December 2, 2026 staging run. The [findings](../errors.md) record what QA observed, and the [test plan](../../../../../development/qa-plan.md) and [run log](../run-log.md) record what was exercised. Implementation, database changes, and staging or production rollout each require the applicable project-owner approval.

## Implementation and remaining checks

Phases 1–5 are implemented locally. See the [implementation log](implementation-log.md) for the findings covered and the local verification results. Use the [staging retest checklist](06-rollout.md) to verify the fixes on the approved staging release.

## Owner decisions

- **OST sponsorship.** Keep referral codes for eligible sellers. The office reviews every public OST application. Record this decision in the sales-network and accreditation rules during authorized implementation so the older referral-code exclusion is reconciled.
- **Commission rates.** Reject any single rate above 100%. Record this decision in the commission rules during authorized implementation. It establishes an individual ceiling. Combined-rate policy remains open.
- **VIP position rates.** Keep the existing rule that an authorized administrator confirms the seller's service terms before applying the approved position rate to that seller. An explicitly approved zero is valid.

The five minor findings, QA-002, QA-004, QA-005, QA-015, and QA-016, were added to this implementation run by the owner on 2026-12-02. QA-002 is handled with Phase 4, QA-004 and QA-005 with Phase 3, and QA-015 and QA-016 with Phase 5. Implementation evidence is in [implementation-log.md](implementation-log.md).

## Post-run fix

[Staging customer ID image storage](07-storage.md) covers the 2026-12-02 owner finding: the SQL Connect free-day quota and the missing staging storage bucket behind the customer ID image upload failure.
