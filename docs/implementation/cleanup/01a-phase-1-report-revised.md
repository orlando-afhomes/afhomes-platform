# Phase 1 — Revised inventory and approval report

Status: **inventory refreshed; deletion not approved; no data changed.**

- Date: 2026-12-01 (Asia/Manila).
- Repository: `afhomes-platform`; branch `full-stack`; HEAD `7ed59a4` at report time.
- Owner confirmation applied. Orlando Dela Cruz is the sole genuine account and staff record. Every other customer, staff profile, login, member, and accreditation is a sample. All customer, finance, membership, sales, and contract records in scope are test data. The associated dashboard and report totals come from those records.
- Revised records: [01b-phase-1-records-staging-revised.csv](01b-phase-1-records-staging-revised.csv) (1,265 rows: 1,264 records plus one audit summary row).
- Number reservations: [01c-phase-1-number-reservations.csv](01c-phase-1-number-reservations.csv) (48 issued AA/VIP numbers).
- The original [report](01a-phase-1-report.md) and [record list](01b-phase-1-records-staging.csv) are historical. This report supersedes them for the revised scope.

## 1. Result

| Item | Count |
|---|---:|
| Keep (Orlando + approved configuration) | 58 |
| Sample records to export and remove | 1,206 |
| Audit events preserved | 787 |
| Issued numbers reserved | 48 (28 VIP, 20 AA) |

The inventory is complete for the revised scope, but **Phase 1 approval is not met**. Deletion is blocked by four gates:

1. The retention/audit decision for the 787 audit events and the business records they reference.
2. A persisted AA/VIP reservation store and allocator changes, because the numbers currently live on the sample rows being removed.
3. A verified restorable staging export.
4. The ten-department baseline (the current six do not match) and a fresh live localhost inventory.

There is no longer a “safe subset only” target. All active business records are in scope; the gates control when they can be removed.

## 2. What changed from the original inventory

- The Gmail account, Sales Manager member, December AA Number and sample receipt are now **samples**, not owner records to preserve.
- The target is an **empty active business dataset**: customers, members, active accreditations, contracts, sales, receipts, commissions, memberships, points, IGP and month records.
- Every issued **AA and VIP number** must be reserved before its sample owner is removed.
- A **restorable staging export** and verified restore are required before any staging deletion.
- The ten target departments must exist; the current six do not satisfy the baseline.
- Manually created logins and staff profiles are included, not only seed fixtures.

## 3. Staging inventory

| Table | Count | Classification | Note |
|---|---:|---|---|
| UserAccount | 18 | 1 keep, 17 sample | Orlando kept; all other logins samples |
| Firebase Auth | 18 | 1 keep, 17 sample | `dev-super-admin` kept; all other UIDs samples |
| Department | 6 | 1 keep, 5 sample | `SSD` kept; other five are not the ten target departments |
| DepartmentRole | 11 | 1 keep, 10 sample | Protected Super Admin kept; `Operations Staff` is a sample |
| StaffMember | 7 | 1 keep, 6 sample | Orlando kept |
| RoleAssignment | 20 | 1 keep, 19 sample | Orlando `super_admin` kept |
| Member | 16 | 16 sample | Includes the manually created SM |
| Customer | 95 | 95 sample | 40 seed + 55 verification |
| Contract | 82 | 82 sample | 28 seed + 54 verification; 28 issued VIP Numbers |
| Sale | 82 | 82 sample | 28 seed + 54 verification |
| SaleAdjustment | 32 | 32 sample | 21 seed + 11 verification |
| Payment | 145 | 145 sample | 84 seed + 61 verification; one has a Supabase object |
| Membership | 6 | 6 sample | Verification-created |
| Commission | 6 | 6 sample | Verification-created |
| CommissionPayoutList | 2 | 2 sample | Verification-created |
| ClosedMonth | 16 | 16 sample | 2025-03 to 2026-05 and 2026-10 |
| MonthLock | 16 | 16 sample | Includes open months 2026-06 and 2026-11 |
| Accreditation | 16 | 16 sample | 15 seed + 1 manually created |
| AccreditationNumber | 20 | 20 sample | 19 seed + 1 manually created; all reserved |
| RegistrationApplication | 4 | 4 sample | Personal data; rejected-application rule |
| SeatVacancy | 1 | 1 sample | Seed |
| IgpProject | 3 | 3 sample | No IGP sales |
| IgpUnit | 6 | 6 sample | No IGP sales |
| IgpAccreditation | 4 | 4 sample | JA&D numbers, separate from AA |
| CommissionRateSetting | 42 | 42 sample | Keyed to sample members |
| VipPositionRate | 8 | 8 keep | Approved configuration |
| IgpSettings | 1 | 1 keep | Configuration |
| TierLevel | 3 | 3 keep | Configuration |
| Product | 3 | 3 keep | Configuration |
| PaymentScheme | 4 | 4 keep | Configuration |
| Experience | 3 | 3 keep | Public content |
| Outlet | 5 | 2 keep, 3 sample | Sample flag is explicit |
| ReferenceEntry | 20 | 20 keep | Configuration |
| PrintTemplate | 8 | 8 keep | Configuration |
| IdempotencyRecord | 534 | 534 sample | Operational duplicate-request records |
| Supabase receipt object | 1 | 1 sample | 90-byte test PNG linked to a sample payment |
| AuditEvent | 787 | preserve | Append-only history; never deleted by cleanup |

Empty tables: `AccountStatusEvent`, `PaymentAdjustment`, `UnmatchedReceipt`, `ReceiptImportBatch`, `CommissionClawback`, `AllowanceReview`, `StayPointsLedgerEntry`, `ResortSpend`, `StayPointsWaiver`, `ReconciliationEntry`, `MonthSwitchSignOff`, `CustomerImportJob`, `CustomerImportRow`, `IgpSale`, `IgpBuyerMembership`, `IgpHistoryBatch`.

### Retained baseline

- Orlando Dela Cruz UserAccount `20d73e1d0adf45e4bbd0f91d85eef471`; staff `2879723bd57c4e7bb57128a4b7768984`; `super_admin` assignment `abe9ae6c663e211944a1c54cc66a49089d4820074f043f544eeb67226b85e57c`; protected role `0809745d12cf49df8ead02b012d50c01`; Smart System Department `a5ace5ae2c624606a641260962321c2f`; Firebase Auth UID `dev-super-admin`.
- Configuration: 3 tier levels, 3 products, 4 payment schemes, 3 experiences, 20 reference entries, 8 print templates, 8 VIP position rates, 1 IGP settings, and 2 real outlets.
- Audit history: all 787 events preserved.

## 4. Retention and audit

The active sample records carry the current retention flags:

| Retention | Records |
|---|---:|
| Ten-year contracts/memberships | 88 |
| Ten-year finance | 268 |
| Ten-year personal data | 95 |
| AA sequence | 52 |
| Financial period history | 32 |
| Two-year rejected/personal applications | 4 |
| Audit history | 787 events |

The owner confirmed the origin of the business records in scope. Treat them as test data in the cleanup list. When removing these records, preserve the audit events that show how they were created and handled, including actor attribution and record references. Record how this will work under the cleanup plan before the staging write.

Possible approaches to decide (not implemented):

- Keep audit events and add a cleanup archive/tombstone mapping for deleted sample IDs.
- Keep minimal source rows for referenced records while removing them from active lists.
- Another owner/Legal-approved archival approach.

## 5. Issued number reservations

- **48 unique issued numbers:** 28 VIP and 20 AA.
- **VIP:** 6 have stored `vipMonth`/`vipSequence` metadata (November 2026 sequences 4–9); 22 older records have no metadata and the month/sequence were derived from the number. No duplicate numbers or month/sequence slots; no parsing problems.
- **AA:** 20 ledger rows across months 2025-06 to 2026-12. No duplicate numbers or slots.
- **80 sample rows carry a reservation reference:** 28 contracts, 16 members, 16 accreditations and 20 AA ledger rows.
- Exact numbers and source IDs are in [01c-phase-1-number-reservations.csv](01c-phase-1-number-reservations.csv).

The application currently stores VIP Numbers on `Contract` rows and AA Numbers in the accreditation ledger. Removing those sample owners would break the allocation source. Before deletion, a reservation store and allocator change are required so both allocators consult the retained numbers, including older VIP records without metadata. This is a design/implementation task, not part of this inventory.

The four IGP JA&D accreditation numbers are separate from AA/VIP and are not in this reservation list.

## 6. Export and restore

Phase 1 acceptance requires a restorable staging export verified before any deletion. **This has not been done.**

- Export scope: every staging table (keep, sample and audit), the Supabase receipt object, and the schema version.
- Restore target: a disposable local emulator or another isolated environment, not staging.
- Verification: row counts, foreign keys, audit references, and the restored receipt file.
- Location: outside Git, access-controlled, approved by the owner. The export contains sample personal data even though it is synthetic.
- No staging write occurs during export or restore verification.

Until this is complete, the Phase 1 recovery acceptance criterion is unmet.

## 7. Department baseline

Current departments: `HR`, `FIN`, `OPS`, `ADM`, `SLS`, `SSD`. Target: `SSD`, `FAD`, `IMS/SMD`, `SOD`, `DCD`, `KITCHEN`, `TEPANYAKKI`, `SOD/HRAD`, `GSD-R`, `GSD-U`.

- `SSD` is kept; the other five current departments are samples and must be replaced.
- Nine target departments do not exist yet. Phase 2 needs an approved creation/renaming step before the current five are removed.
- `Operations Staff` is a sample DepartmentRole and must be removed after its staff assignments are cleared.
- The ten target departments are an acceptance requirement for Phases 2, 3, 4 and 5.

## 8. Manually created samples

The revised scope includes:

- Gmail UserAccount `3d9d602d4f7d40ad863ff91dac81fe53` and its `sm` assignment.
- SM member `fac38613afc648d1b93c31f84331a78c` and accreditation `2de76dd5b08f4747977745dd15f0e356`.
- The December AA Number in the reservation list.
- The submitted payment `7a4adc46fefb457eb4064547e70de336` (contract `060c3a478fdb4340b858bf5f0d84e954`, customer `2026-0060`) and its Supabase object.
- The object path `payments/7a4adc46fefb457eb4064547e70de336/cfd34abd-47d2-4d3a-8aff-de4737e9b597.png` (90 bytes).

These are included in the 1,206 sample records and must be part of the export before removal. No personal details are repeated in this report.

## 9. Localhost

The regular local emulator was not running at inventory time; Data Connect emulator storage is ephemeral, so no live local IDs were available. Source-derived counts from the seed builders:

| Table | Count |
|---|---:|
| UserAccount | 17 |
| Member | 15 |
| Customer | 40 |
| Contract | 28 |
| Sale | 28 |
| SaleAdjustment | 21 |
| Payment | 84 |
| Department | 6 |
| DepartmentRole | 11 |
| StaffMember | 7 |
| CommissionRateSetting | 42 |
| VipPositionRate | 8 |
| Accreditation | 15 |
| AccreditationNumber | 19 |
| RegistrationApplication | 4 |
| SeatVacancy | 1 |
| IgpProject / IgpUnit / IgpAccreditation | 3 / 6 / 4 |
| TierLevel / Product / PaymentScheme | 3 / 3 / 4 |
| Experience / Outlet / ReferenceEntry / PrintTemplate | 3 / 5 / 20 / 8 |

The seed script does not insert memberships, commissions, payout lists, closed months, audit events or IGP sales; those are built but not persisted. Tests may have added data to the regular emulator, but it is stopped.

Phase 3 must start a disposable emulator, seed it, capture live IDs, and inventory the regular emulator if it contains data. Local approval is separate. The target is empty customer, member, sales and active accreditation lists, with AA/VIP reservations kept in the local environment.

## 10. Prototype

The prototype is frozen and uses browser-scoped in-memory mock data. Its seed is in `src/data/mock/seed/index.ts`, `src/data/mock/seed/*`, `src/data/mock/seed.ts`, and `src/data/mock/dev-identities.ts` on the `prototype` branch.

Phase 5 must keep Orlando as the sole default mock account and staff profile, retain the ten departments and approved configuration, and start all business lists empty. AA/VIP reservations stay in their respective environments; the prototype uses its own mock state. Fixture-building support remains separate. No prototype cleanup was performed and no branch was switched.

## 11. Approval gate

The revised inventory is ready for review, but **no deletion is approved**.

Required before staging cleanup:

1. Owner/Legal/DPO decision on how the 787 audit events and their references are preserved while the sample business records are removed.
2. A persisted AA/VIP reservation store and allocator changes, backfilled from the 48-number list, including the 22 older VIP records without metadata.
3. A restorable staging export and a verified restore in an isolated environment.
4. The ten-department baseline creation/replacement plan.
5. A fresh live localhost inventory and disposable rehearsal.
6. Owner approval of the exact staging record set in the revised CSV.

## 12. Acceptance checklist

- Every proposed deletion has documented sample provenance and dependencies: **yes** for the 1,206 sample records; exact IDs are in the revised CSV.
- Retained records and audit-history conflicts are explicit: **yes**; the decision is pending.
- Staging recovery is verified before any deletion: **no**; export/restore is pending.
- No data is changed in this phase: **yes**. Only read-only queries were performed.

## 13. Limitations

- The inventory is a point-in-time snapshot; re-run before any write.
- The revised CSV has 1,265 rows including one audit summary; the 787 audit events are not listed individually.
- The reservation CSV inventories numbers but does not create a reservation store; the allocator still reads the sample rows.
- The export and restore are not done.
- The regular local emulator was not running; local counts are source-derived.
- No full-row export was taken; the CSV contains IDs and classifications, not full records.
- Composite `_id` values for keyed tables are Data Connect identifiers, not UUIDs.

## 14. Inventory cross-check and recovery requirements

- Checked the revised inventory against the reservation CSV. All 28 VIP and 20 AA entries match a source record in the inventory. There are no duplicate numbers or duplicate sequence slots within a number type and month. This checks the saved snapshot. Refresh it before applying cleanup.
- VIP issuance reads numbers from contract rows. The AA ledger requires both the member and accreditation rows, so it cannot hold reservations independently after cleanup. The proposed fix is a private reservation table keyed by number type, month, and sequence, with a unique issued number within each type. Backfill it from the refreshed inventory. Make every issuance path check existing allocations and reserve new numbers in the same transaction as issuance. Rehearse issuance after removing the sample source rows on a disposable emulator.
- The audit event stores the affected record ID as text and links its actor to a user account. Before removing sample accounts, verify that the approved audit approach preserves actor attribution as well as the references to removed records.
- The recovery rehearsal must cover the database, the sample Auth users and their database links, and the private receipt object. Record any limits on restoring Auth credentials or UIDs. Verify the recovery in isolation before the staging write.

## 15. Next action

1. Owner/Legal decision on retention and audit references.
2. Design and implement the AA/VIP reservation store and allocator changes.
3. Build and verify the staging export/restore.
4. Approve the ten-department baseline.
5. Refresh the local inventory on a disposable emulator, then proceed to Phase 3.

No cleanup was executed. All records remain in place.
