# Archived record — Prototype mock cleanup

## Goal

Make the prototype open on the same clean organization baseline, with no sample business records in its browser-scoped mock data.

## Historical branch and data boundary

- This record describes the retired prototype branch and its browser-scoped mock records. It is retained as historical evidence only.

## Seed changes

- Keep Orlando as the prototype's sole default mock account and staff profile, with its approved Super Admin sign-in behavior.
- Retain the ten approved departments, the protected Super Admin role, and required approved application configuration.
- Start customers, members, active accreditations, contracts, sales, receipts, adjustments, commissions, payout lists, memberships, points, month locks, closed months, IGP records, and other business-event lists empty. Use the prototype's own mock state and keep staging and localhost number reservations in their respective environments.
- Retain explicit fixture-building support for approved demos or tests, separate from the normal clean startup state.

## Acceptance

- Initial load and full refresh produce the clean baseline with empty sample business lists.
- Switching mock identities cannot reveal data from another identity.
- Customer, sales, finance, membership, commission, and reporting areas show their normal empty states without fake business totals.
- Explicit fixture mode still builds internally consistent data for tests that require it.
- Browser test suites pass in the owner-provided prototype checkout.
