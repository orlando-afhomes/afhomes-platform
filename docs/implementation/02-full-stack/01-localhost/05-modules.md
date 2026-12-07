# 05 · Approved Business Modules

[Localhost index](README.md) · Previous: [Frontend and storage](04-integration.md) · Next: [Local verification](06-verification.md)

## Start when

The pilot works locally. Use the [hosted pilot results](../02-staging/qa-records/errors.md) as historical evidence and verify any changed financial workflows using the [current release rehearsal](../02-staging/05-rehearsal.md). Obtain owner authorization for each module group.

## Implement in dependency order

For each group, make the schema and typed repository changes, implement the server rules and API, connect the existing screen, and finish its tests. Carry audit, privacy, retries, and record access through each group. Use the linked files for the feature acceptance details.

| Order | Group | Existing checklists |
| --- | --- | --- |
| 1 | Organization, staff, roles, public entry, and sign-in | FP1, FP2 |
| 2 | Sales network and accreditation | FP3 |
| 3 | Customer applications and record access | FP4 |
| 4 | VIP products, contracts, sales, and IGP | FP5, [IGP rules](../../../business-rules/14-igp.md) |
| 5 | Payments, adjustments, cancellations, and holds | FP6, FP7 |
| 6 | Commissions, allowances, and payouts | FP8 |
| 7 | Membership, cards, and Stay Points | FP9, FP10 |
| 8 | Reporting, audit review, reconciliation, and period close | FP11 |

Keep the authorized staff Redemption prototype available. Live Redemption, Services, and the Customer Portal have separate approval boundaries. An entry in a prototype checklist does not authorize live use.

## Verify

Record the tests and actual results per group. Verify the next group can rely on the prior group's approved records and contracts. For FP12–FP16 state and browser behavior, use the [feature index](../../README.md) and verification record.
