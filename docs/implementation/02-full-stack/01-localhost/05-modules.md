# 05 · Approved Business Modules

[Localhost index](README.md) · Previous: [Frontend and storage](04-integration.md) · Next: [Local verification](06-verification.md)

## Start when

The pilot works locally. Verify the [hosted pilot results](../02-staging/03-backend.md) before expanding financial workflows. Obtain owner authorization for each module group.

## Implement in dependency order

For each group, make the schema and typed repository changes, implement the server rules and API, connect the existing screen, and finish its tests. Carry audit, privacy, retries, and record access through each group. Use the linked files for the feature acceptance details.

| Order | Group | Existing checklists |
| --- | --- | --- |
| 1 | Organization, staff, roles, public entry, and sign-in | [FP1](../../01-prototype/features/01-organization.md), [FP2](../../01-prototype/features/02-signin.md) |
| 2 | Sales network and accreditation | [FP3](../../01-prototype/features/03-network.md) |
| 3 | Customer applications and record access | [FP4](../../01-prototype/features/04-applications.md) |
| 4 | VIP products, contracts, sales, and IGP | [FP5](../../01-prototype/features/05-contracts.md), [IGP rules](../../../business-rules/14-igp.md) |
| 5 | Payments, adjustments, cancellations, and holds | [FP6](../../01-prototype/features/06-payments.md), [FP7](../../01-prototype/features/07-adjustments.md) |
| 6 | Commissions, allowances, and payouts | [FP8](../../01-prototype/features/08-commissions.md) |
| 7 | Membership, cards, and Stay Points | [FP9](../../01-prototype/features/09-membership.md), [FP10](../../01-prototype/features/10-services.md) |
| 8 | Reporting, audit review, reconciliation, and period close | [FP11](../../01-prototype/features/11-reporting.md) |

Keep the authorized staff Redemption prototype available. Live Redemption, Services, and the Customer Portal have separate approval boundaries. An entry in a prototype checklist does not authorize live use.

## Verify

Record the tests and actual results per group. Verify the next group can rely on the prior group's approved records and contracts. For FP12–FP16 state and browser behavior, use the [feature index](../../README.md) and [verification record](../../01-prototype/ui-states/16-verification.md).
