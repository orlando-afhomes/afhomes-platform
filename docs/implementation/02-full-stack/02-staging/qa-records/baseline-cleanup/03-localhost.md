# Phase 3 — Localhost cleanup

## Goal

Rehearse the approved cleanup on a disposable emulator database, then clean the regular localhost emulator while preserving the retained baseline.

## Procedure

1. Confirm the regular and disposable emulator ports and project IDs from the repository configuration. Verify that the regular localhost emulator is not the disposable test instance and that the running app has no in-flight user work.
2. Implement or adapt a target-guarded cleanup operation that defaults to dry-run. Require the operator to confirm the exact local emulator target before applying changes.
3. Apply the operation first to a disposable test emulator seeded with fixtures plus the Orlando account and retained configuration. Remove verified sample entities in dependency order. Never use a full database wipe against a database containing retained records.
4. Verify foreign-key and storage references before removing a parent. Retain the AA and VIP number reservations before deleting their source records. Preserve audit records and references according to the Phase 1 decision. Remove `ClosedMonth` and `MonthLock` test data only when no retained financial activity depends on those periods.
5. After the disposable rehearsal passes, produce a fresh report for the regular localhost emulator, inspect it, then apply only the Phase 1 approved records.
6. Match every reviewed sample login, including manually created logins, to its exact Firebase UID. Remove those logins and sample staff profiles. Preserve Orlando's Firebase Auth identity and SQL link.
7. Remove sample files by exact storage object path after checking that no retained records reference them.

## Acceptance

- Repeating the dry-run after cleanup proposes zero additional deletions.
- Orlando can sign in as Super Admin, and his linked account and staff profile are the only ones remaining.
- The ten departments and retained configuration load correctly, and `Operations Staff` is absent.
- Customer, member, sales, and active accreditation lists are empty. On disposable localhost, a new test customer and sale can proceed, and test AA and VIP issuance skips the reserved numbers and sequences. Leave regular localhost ready for manual entry.
- Preserved audit events remain readable and retain their original references.
- Cleanup output records counts and skipped or retained dependencies without exposing credentials.
