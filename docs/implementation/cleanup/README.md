# AFHomes sample data cleanup

This plan prepares a clean AFHomes starting state for staging, the regular localhost emulator, and the prototype. It defines the retained account and organization baseline, how sample records are identified, how cleanup is reviewed, and how each environment is verified.

Orlando Dela Cruz (`orlandodelacruz@afhomes.com.ph`) is the sole genuine account and staff record in the covered data. All other staff, logins, customers, members, and accreditations are test data. All customer, finance, membership, and sales records in scope are also test data, including contracts, payments, and related files. The app's sales, collections, and membership totals come from these samples. The goal is an empty active workspace with zero totals so Orlando can start manual testing. Reserve previously issued AA and VIP numbers to prevent reuse.

## Phases

1. [Inventory and approval](01-inventory-and-approval.md) — identify sample records, dependencies, and recovery requirements before any deletion.
2. [Clean baseline](02-clean-baseline.md) — define the one retained Super Admin, departments, roles, and configuration.
3. [Localhost cleanup](03-localhost-cleanup.md) — rehearse a targeted cleanup on disposable emulators, then clean the regular local emulator.
4. [Staging cleanup](04-staging-cleanup.md) — apply the reviewed cleanup to `afhomes-staging` and its private test files.
5. [Prototype cleanup](05-prototype-cleanup.md) — update the browser mock seed on an owner-provided editable prototype checkout.

## Completion record

Staging cleanup was applied and checked on 2026-12-02. The owner expanded the approved scope to include the remaining staging audit events and prior sample AA/VIP allocations. [Staging execution record](04c-staging-cleanup-result.md)

For each phase, record the environment, source revision, counts before and after, validation results, skipped records, and recovery reference. Do not mark a phase complete while its acceptance checks remain unverified.

The original Phase 1 inventory and counts are historical. The owner later confirmed that the separately created people are also samples. Use the revised scope in [Phase 1](01-inventory-and-approval.md) to refresh the inventory before execution. [Original report](01a-phase-1-report.md) · [original record IDs](01b-phase-1-records-staging.csv)

Revised inventory: [report](01a-phase-1-report-revised.md) · [record IDs](01b-phase-1-records-staging-revised.csv) · [number reservations](01c-phase-1-number-reservations.csv).

## Status before the staging cleanup — 2026-12-02

- The clean local seed now defines the ten approved departments. AA and VIP issuance now writes permanent, owner-independent number reservations, with a guarded backfill command for existing issued numbers.
- The disposable test emulator reserved 41 fixture numbers. A repeated dry run proposed zero new rows. The emulator test suites passed 25 files and 125 tests, with none skipped.
- A read-only refresh of `afhomes-staging` matched the saved inventory counts. Staging has no reservation table yet, no verified export/restore, and 787 append-only audit events. Some preserved audit events refer to sample account rows, so account removal needs an approved way to retain actor attribution.
- No staging or regular-local cleanup was applied. The staging removal manifest is pending review because an automatic safety review rejected a proposed list that removed all non-owner accounts while an earlier cleanup record still held the separately created Gmail account for review.
- Phase 5 needs an owner-provided editable checkout for the frozen `prototype` branch. The current checkout is `full-stack`.
