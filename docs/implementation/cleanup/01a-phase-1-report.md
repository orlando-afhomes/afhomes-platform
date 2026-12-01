# Phase 1 — Inventory and approval report

The owner later confirmed that Orlando Dela Cruz is the only real person and that the separately created Gmail account, Sales Manager, and AA number are samples. The findings, counts, and classifications below describe the original inventory. Refresh the record list using the [revised inventory plan](01-inventory-and-approval.md) before applying any cleanup.

Status: **inventory complete; approval not granted; no data changed.** This report is the dry-run package for the owner's approval gate. It does not authorize deletion.

- Date: 2026-12-01 (Asia/Manila).
- Repository: `afhomes-platform`; branch `full-stack`; HEAD `7ed59a4` at report time.
- Method: read-only SQL Connect queries, Firebase Auth listing, Supabase/Firebase Storage listing, seed-source inspection, and read-only Git reads. No writes, deletes, reseeds, migrations, or deployments.
- Exact record IDs: [01b-phase-1-records-staging.csv](01b-phase-1-records-staging.csv) (1,247 rows; IDs only, no credentials or customer PII; the 787 audit events are summarized as one preserve row).

## 1. Executive result

The Phase 1 approval gate is **not met**. Staging cannot be cleaned as originally scoped until five decisions are made:

1. **Retention and audit conflict.** 82 contracts, 82 sales, 145 payments, 6 commissions, 6 memberships, 2 payout lists, 16 closed months, 16 month locks, 95 customers, 16 members and 4 registration applications are covered by or depend on the current ten-year/two-year retention rules, and 787 audit events must be preserved. The cleanup plan requires owner and Legal review before deleting business records covered by those rules, and audit history must not be silently erased.
2. **VIP and AA sequence conflict.** Six November 2026 VIP Numbers (sequences 4–9) and 20 AA Numbers are issued. Deleting the rows that hold them can free the sequences for reuse, which doc 06 and doc 03 forbid.
3. **Department baseline mismatch.** Staging has six departments (`HR`, `FIN`, `OPS`, `ADM`, `SSD`, `SLS`); the Phase 2 baseline requires ten different departments (`SSD`, `FAD`, `IMS/SMD`, `SOD`, `DCD`, `KITCHEN`, `TEPANYAKKI`, `SOD/HRAD`, `GSD-R`, `GSD-U`). Only `SSD` matches. Phase 2 acceptance cannot pass without an approved mapping or creation step.
4. **New records outside the verification set.** On 2026-12-01 the database gained a personal Gmail account and an SM member with a new AA Number, plus a Supabase receipt test payment/object. These are not seed or verification samples. Phase 4 preflight must stop until the owner decides what they are.
5. **Recovery limitation.** The Spark staging project has no verified restorable backup. No full export was taken. The inventory file is an ID-level snapshot, not a restore backup. A staging write cannot be approved until an export exists or the owner records acceptance of the loss risk.

A separate, safe set can be approved now without touching the blocked records: **12 business samples** (3 sample outlets, 3 IGP projects, 6 IGP units) and **534 idempotency records**, all with no business-retention dependency. Everything else stays in place.

## 2. Staging inventory

| Table | Count | Classification | Note |
|---|---:|---|---|
| UserAccount | 18 | 1 keep, 1 owner review, 16 seed review | Seed accounts are actors in retained records |
| Department | 6 | 1 keep, 5 review | Baseline requires ten different codes |
| DepartmentRole | 11 | 1 keep, 10 dependent | Protected Super Admin kept; `Operations Staff` present |
| StaffMember | 7 | 1 keep, 6 dependent | Orlando kept; other staff linked to accounts |
| RoleAssignment | 20 | 1 keep, 19 dependent | Orlando `super_admin` kept |
| Member | 16 | 16 review | 15 seed + 1 owner-created; AA Numbers issued |
| Customer | 95 | 95 review | 40 seed + 55 verification; personal data |
| Contract | 82 | 82 review | 28 seed + 54 verification; 28 issued VIP Numbers |
| Sale | 82 | 82 review | 28 seed + 54 verification |
| SaleAdjustment | 32 | 32 review | 21 seed + 11 verification |
| Payment | 145 | 145 review | 84 seed + 61 verification; one has a Supabase object |
| Membership | 6 | 6 review | Verification-created |
| Commission | 6 | 6 review | Verification-created, paid |
| CommissionPayoutList | 2 | 2 review | Verification-created |
| ClosedMonth | 16 | 16 review | 2025-03 to 2026-05 and 2026-10 |
| MonthLock | 16 | 16 review | Includes open months 2026-06 and 2026-11 |
| Accreditation | 16 | 16 review | 15 seed + 1 owner; AA Numbers |
| AccreditationNumber | 20 | 20 review | 19 seed + 1 owner |
| RegistrationApplication | 4 | 4 review | Personal data; rejected-application rule |
| SeatVacancy | 1 | 1 dependent | Seed sample |
| IgpProject | 3 | 3 verified sample | No IGP sales |
| IgpUnit | 6 | 6 verified sample | No IGP sales |
| IgpAccreditation | 4 | 4 dependent | Seed JA&D records |
| CommissionRateSetting | 42 | 42 dependent | Keyed to sample members |
| VipPositionRate | 8 | 8 keep | Approved position rates |
| IgpSettings | 1 | 1 keep | Configuration |
| TierLevel | 3 | 3 keep | Configuration |
| Product | 3 | 3 keep | Configuration |
| PaymentScheme | 4 | 4 keep | Configuration |
| Experience | 3 | 3 keep | Public content |
| Outlet | 5 | 2 keep, 3 verified sample | Sample flag is explicit |
| ReferenceEntry | 20 | 20 keep | Configuration |
| PrintTemplate | 8 | 8 keep | Configuration |
| AuditEvent | 787 | preserve | Append-only history; never deleted in cleanup |
| IdempotencyRecord | 534 | 534 verified sample | Operational; no business retention |
| Supabase receipt object | 1 | 1 review | 90-byte test PNG linked to a payment |
| Firebase Storage object | 0 | — | Bucket `afhomes-staging.firebasestorage.app` does not exist |

Empty tables: `AccountStatusEvent`, `PaymentAdjustment`, `UnmatchedReceipt`, `ReceiptImportBatch`, `CommissionClawback`, `AllowanceReview`, `StayPointsLedgerEntry`, `ResortSpend`, `StayPointsWaiver`, `ReconciliationEntry`, `MonthSwitchSignOff`, `CustomerImportJob`, `CustomerImportRow`, `IgpSale`, `IgpBuyerMembership`, `IgpHistoryBatch`.

### Provenance

- **Seed:** 17 accounts, 15 members, 40 customers, 28 contracts, 28 sales, 21 adjustments, 84 payments, 6 departments, 11 department roles, 7 staff, 42 commission-rate settings, 8 position rates, 15 accreditations, 19 AA Numbers, 4 registration applications, 1 seat vacancy, 3 IGP projects, 6 IGP units, 4 IGP accreditations, 1 IGP settings, and all configuration tables.
- **Verification run:** 54 contracts, 54 sales, 55 customers, 61 payments, 11 adjustments, 6 memberships, 6 commissions, 2 payout lists, 16 closed months, 16 month locks, 787 audit events, 534 idempotency records.
- **Owner-created on 2026-12-01:** one personal Gmail UserAccount, one SM member, one accreditation/AA Number, one SM role assignment, one submitted payment with a Supabase receipt object. These are outside the verification record.
- The seed script does not insert memberships, commissions, payout lists, closed months, audit events or IGP sales. The verification checks created the 6 memberships, 6 commissions, 2 payout lists and 16 closed months; the 787 audit events also include the 2026-12-01 owner activity.

## 3. Classification and approval sets

Exact rows and IDs are in the CSV. Counts:

| Classification | Count | Meaning |
|---|---:|---|
| Keep | 57 records + 1 audit summary row | Baseline and approved configuration |
| Verified sample | 546 | Safe to approve: 3 sample outlets, 3 IGP projects, 6 IGP units, 534 idempotency records |
| Verified sample, dependent | 82 | Hold until member/account decisions: 10 roles, 6 staff, 19 assignments, 1 seat vacancy, 4 IGP accreditations, 42 rate settings |
| Review required | 561 | Retention, sequence, baseline, personal-data, owner or storage decisions |
| Audit events | 787 | Preserve; no deletion proposed |

### Keep (baseline and configuration)

- Super Admin account `20d73e1d0adf45e4bbd0f91d85eef471`; staff `2879723bd57c4e7bb57128a4b7768984`; `super_admin` assignment `abe9ae6c663e211944a1c54cc66a49089d4820074f043f544eeb67226b85e57c`; protected role `0809745d12cf49df8ead02b012d50c01`; Smart System Department `a5ace5ae2c624606a641260962321c2f`.
- Tier levels (3), products (3), payment schemes (4), experiences (3), reference entries (20), print templates (8), VIP position rates (8), IGP settings (1).
- Real outlets (2): Smart Wellness Hotel and Hotspring & Ecofarm Resort.
- Audit history: all 787 events preserved.

### Safe verified samples (12 business records)

- Sample outlets: Teppanyaki Restaurant `70da7ddb159349208c6cfad31ff9e4ef`; Resort Spa `dd4e26014c6b4d0b9ed4b0e2ce9a5651`; Souvenir Shop `01d9cd5c1f3a4c7cb5eac6a1ca92569a`.
- IGP projects: Altamira Ridge Residences `70a01f8f119c4021b200417dea1c7a23`; Lakeview Narra Estates `23dd937511f44b7c8583c93350050062`; Casa Sampaguita Townhomes `78695e5e7d324eae846ff77a32518116`.
- IGP units: `ddac26b7cdab4e819b8a2a01096eb920`, `4198568b36064f12a24c027976c5f50d`, `100fbdf27a934d6198348c80b03b1b2b`, `98d6c2850b3b4ad39baa21451666a707`, `6023460e1e7744f7a74c7bda56381c1b`, `02441f44dadd49e68fcddbda12726048`.
- No IGP sales, resort spends or stay-point entries reference these records.
- Idempotency records (534) are operational duplicate-request rows. They are safe to delete after approval and before deleting any account they reference.

### Review-required highlights

- **Contracts/sales/payments:** all 82 contracts and 82 sales are held; 145 payments are held. The 61 verification payments include the one with the Supabase object.
- **Personal data:** 95 customers, 16 members, 4 registration applications.
- **Period records:** 16 closed months and 16 month locks.
- **Sequence records:** 16 accreditations and 20 AA Numbers; 28 contracts carry issued VIP Numbers (6 in the current month).
- **Owner records:** Gmail UserAccount `3d9d602d4f7d40ad863ff91dac81fe53`, member `fac38613afc648d1b93c31f84331a78c`, accreditation `2de76dd5b08f4747977745dd15f0e356`, role assignment `fe3af69fe89128df20d4c531f51bc7dced0f1afc3ec0ec072cd7f1c380156623`.
- **Storage:** `payments/7a4adc46fefb457eb4064547e70de336/cfd34abd-47d2-4d3a-8aff-de4737e9b597.png`, 90 bytes, linked to payment `7a4adc46fefb457eb4064547e70de336`, contract `060c3a478fdb4340b858bf5f0d84e954`, customer `2026-0060`.

## 4. Retention and audit

The current rule keeps finance, contracts and audit records for ten years, customer/seller personal data for ten years, rejected applications for two years, and public verification records for one year. The cleanup plan says to preserve audit events and the business records they describe under that rule, and to flag sample business records for owner and Legal review before proposing deletion.

The staging data is synthetic, but it is persisted and has an audit trail. Deleting the business records while keeping the audit events would leave audit references to missing records; deleting the audit events would violate the append-only history rule. The owner must choose one documented path before any staging deletion:

1. **Keep the retained records** and clean only the safe set; staging remains a populated pilot.
2. **Treat staging as disposable synthetic data** with an explicit owner/Legal exception, and record how the audit history is handled.
3. **Anonymise or archive** retained records instead of deleting them, preserving audit references.

No option is assumed in this report.

## 5. VIP and AA sequence conflict

- Six contracts have `vipMonth = 2611` and sequences 4–9 (VIP Numbers issued 2026-11-29). Deleting them would free those sequences; a later November issuance could reuse a number. Doc 06 forbids reuse or renumbering.
- Twenty-two other contracts carry VIP Numbers but have null `vipMonth`/`vipSequence` because they were seeded before the reservation columns existed. They are still issued numbers. Fifty-four contracts have no VIP Number.
- 20 AA Number ledger rows (19 seed, 1 owner) exist; doc 03 forbids reuse. Deleting them can reuse AA Numbers.
- Before any deletion, preserve a high-water mark or keep the sequence-bearing rows. This is a business decision, not a cleanup detail.

## 6. Department and role baseline

Current departments: `HR`, `FIN`, `OPS`, `ADM`, `SLS`, `SSD`. Target: `SSD`, `FAD`, `IMS/SMD`, `SOD`, `DCD`, `KITCHEN`, `TEPANYAKKI`, `SOD/HRAD`, `GSD-R`, `GSD-U`. Only `SSD` matches.

- The five non-matching departments are **Review required**; do not delete them until Phase 2 maps or replaces them.
- `Operations Staff` is present and must be removed after its staff assignments are cleared.
- The ten target departments do not exist yet. Phase 2 needs an approved creation/renaming step; deletion alone cannot produce the baseline.
- Non-protected roles (10), staff (6) and assignments (19) are dependent on the account/member decision and the department mapping.

## 7. New records outside the verification set

On 2026-12-01 the staging database gained:

- A personal Gmail UserAccount `3d9d602d4f7d40ad863ff91dac81fe53`, status `pending`, portal `sales`, with an active `sm` role assignment.
- An SM member `fac38613afc648d1b93c31f84331a78c`, active, parented to the seed SSM, with a new accreditation `2de76dd5b08f4747977745dd15f0e356` and a December AA Number.
- Audit events `MEMBER_CREATED`, `ACCREDITATION_ISSUED`, `ACCOUNT_ROLE_ASSIGNED`, plus session events.
- A submitted payment `7a4adc46fefb457eb4064547e70de336` (contract `060c3a478fdb4340b858bf5f0d84e954`, customer `2026-0060`) with a Supabase receipt object and two evidence-upload audit events.

The account and member are not linked by `UserAccount.memberId`; the member profile uses the same Gmail identity. This is either an owner test or a real owner record. It is **not** seed or verification sample data. Phase 4 preflight must stop until the owner decides whether to keep, correct or remove it. It also consumes an AA Number and creates audit history.

## 8. Actor dependencies

Nine user accounts are referenced by payments, sales, commissions or audit events:

| Account ID | Role | Payments submitted | Payments verified | Approval/payout refs | Audit events |
|---|---|---:|---:|---:|---:|
| `4a4a7f31076e48439535a72a98a3ccd8` | Administrator | 0 | 0 | 79 | 434 |
| `6bf775fd97d34e1b826d913721ab9e0e` | Clerk | 137 | 0 | 0 | 99 |
| `0ef8077f16f34fd88f1767c32c2ca4dd` | Finance | 0 | 128 | 12 | 135 |
| `20d73e1d0adf45e4bbd0f91d85eef471` | Super Admin (Orlando) | 0 | 0 | 0 | 8 |
| `7ff26ea785564878a7969e269b40be0d` | OST | 2 | 0 | 0 | 91 |
| `1914be42f2fa45a0ae99e79fbcc43acb` | OST (inactive login) | 0 | 0 | 0 | 5 |
| `99cbff78abe14549ac1000a15a035d92` | OST | 5 | 0 | 0 | 12 |
| `ad5d5be400c34d82ba14814e4d469f34` | SM | 0 | 0 | 0 | 3 |
| `61de42acee954efbb925d3c18c62e0ff` | OST | 1 | 0 | 0 | 0 |

Approval/payout refs combine sale approvals, commission approvals and payout processing. Deleting these accounts before their retained records are resolved would break actor references and audit attribution. Other seed accounts are staff or sellers/members; sellers are referenced by contracts or sales, and staff records are linked to accounts. Account deletion is therefore retention-blocked, not a simple sample removal.

## 9. Storage

- Supabase bucket `afhomes-staging-receipts`: one object, `payments/7a4adc46fefb457eb4064547e70de336/cfd34abd-47d2-4d3a-8aff-de4737e9b597.png`, 90 bytes, `image/png`, updated 2026-12-01T01:40:42Z. It is linked to the submitted payment above. Keep until the payment decision; if the payment is approved for deletion, delete this exact object after copying it if evidence is needed.
- Firebase Storage bucket `afhomes-staging.firebasestorage.app` does not exist; zero Firebase objects.
- No other files were found.

## 10. Recovery

- **Staging:** Spark project; the verification record and Spark trial terms record no restorable database backup, no export and no HA. The inventory JSON and CSV are not restore backups. Before any staging write, take a full export and verify a restore, or record the owner's explicit acceptance of the loss risk. Phase 4 is blocked until this is resolved.
- **Local:** the regular emulator is not running. Data Connect emulator storage is ephemeral; no persisted local database was found. The seed source is the recovery path. No live local IDs exist to approve.
- **Prototype:** browser-memory only; source-controlled seed is the recovery path. No persisted data.
- **Supabase:** the single object can be downloaded and re-uploaded; that is not a database backup.

## 11. Localhost

At inventory time, ports 9099, 9399 and 9199 were not listening and no persisted Data Connect database was available. The regular localhost database therefore could not be inventoried live.

Source-derived counts from `buildSeed(2026-11-29)` and the same builders used by `scripts/seed-local-db.ts`:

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

The seed script does **not** insert memberships (23 built), commissions (25 built), payout lists (3 built), closed months (4 built), audit events (294 built) or IGP sales (5 built). Tests may have added data to the regular emulator, but it is stopped and cannot be inspected.

Local baseline gap: the same six departments (`HR`, `FIN`, `OPS`, `ADM`, `SSD`, `SLS`) versus the ten target departments. Phase 3 must start a disposable emulator, seed it, capture live IDs, and inventory the regular emulator if it contains data. Local approval is separate and not requested here.

## 12. Prototype

The prototype is frozen and uses browser-scoped in-memory mock data, not a database. Its seed lives in `src/data/mock/seed/index.ts`, `src/data/mock/seed/*`, `src/data/mock/seed.ts`, and `src/data/mock/dev-identities.ts` on the `prototype` branch. It builds the full business set in memory (members, customers, contracts, sales, payments, memberships, commissions, payout lists, closed months, audit events and IGP records).

Phase 5 must be performed only in an owner-provided editable checkout. It must keep the mock Super Admin, the protected role and approved configuration, start the business lists empty, and keep fixture-building support separate. No prototype cleanup was performed; no branch was switched.

## 13. Approval gate

### Safe set proposed for approval now

- **12 business samples:** 3 sample outlets, 3 IGP projects, 6 IGP units.
- **534 operational records:** idempotency records.
- No audit, financial, personal-data, sequence-bearing, account, role, staff, department or storage record is included.

### Decisions required before staging cleanup

1. Retention/Legal: keep, dispose with a documented synthetic-data exception, or anonymise/archive the 355 financial/period records, 115 personal records and 787 audit events.
2. VIP/AA sequence: preserve a high-water mark or keep the sequence-bearing rows.
3. Baseline: approve the ten-department creation/renaming and the mapping from the current six.
4. Owner records: decide the Gmail account/member/AA and the Supabase test payment/object.
5. Recovery: produce and verify a staging export or record acceptance of the loss risk.
6. Phase 4 preflight: re-run this inventory and stop if new records appear outside the approved set.

## 14. Acceptance checklist

- Every proposed deletion has documented sample provenance and dependencies: **yes for the 546 safe records**; exact IDs in the CSV. The blocked records are listed separately.
- Retained records and audit-history conflicts are explicit: **yes**, sections 4–5 and the CSV.
- A recovery method is verified or the limitation is recorded and accepted: **limitation recorded, not accepted**; Phase 4 blocked.
- No data is changed in this phase: **yes**. Only read-only queries and Git reads were performed.

## 15. Limitations

- The inventory is a point-in-time snapshot. Owner activity on 2026-12-01 occurred during the run; re-run before any write.
- The local regular database was not running and is ephemeral; only source-derived counts are available.
- No full-row export or backup was taken. The CSV contains stable IDs and classifications, not full records.
- Composite `_id` values for keyed tables (role assignments, month locks, rate settings, idempotency) are Data Connect identifiers, not UUIDs.
- The audit actor counts come from a separate read-only query; per-record dependencies are in the CSV.
- The Supabase listing covered the configured receipt bucket only. The Firebase Storage bucket does not exist.

## 16. Next action

1. Owner reviews this report and the CSV and approves or rejects the 546-record safe set.
2. Owner decides the six items in section 13.
3. Phase 3 rehearses only the approved set on a disposable emulator, then re-inventories the regular emulator.
4. Phase 4 remains blocked until retention, sequence, baseline, owner-record and recovery decisions are recorded.

No cleanup was executed. All records remain in place.
