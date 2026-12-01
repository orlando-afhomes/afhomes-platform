# Phase 5 — Prototype mock cleanup

## Goal

Make the prototype open on the same clean organization baseline, with no sample business records in its browser-scoped mock data.

## Branch and data boundary

- The prototype branch is frozen under project instructions. Perform this phase only in an owner-provided editable checkout or worktree for `prototype`. The project owner performs branch selection and all Git operations.
- The prototype's business records exist in browser-scoped in-memory mock data. Do not add localStorage, IndexedDB, server-side shared state, or a persistent mock database to implement cleanup.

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
