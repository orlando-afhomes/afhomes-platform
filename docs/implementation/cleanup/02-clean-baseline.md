# Phase 2 — Clean baseline

## Goal

Define the records that remain after the sample cleanup and the minimum setup needed for AFHomes to sign in and operate.

## Retained owner and organization

- Keep Orlando Dela Cruz (`orlandodelacruz@afhomes.com.ph`) as the sole account and staff profile. Preserve his existing UserAccount, linked StaffMember, protected Super Admin DepartmentRole, and Super Admin role assignment.
- Keep the following departments. Department codes are unique, so the two GSD departments use `GSD-R` and `GSD-U`.

| Code | Department name |
| --- | --- |
| SSD | Smart System Department |
| FAD | Finance Accounting Department |
| IMS/SMD | Sales Marketing Department |
| SOD | Satellite Office Department |
| DCD | Development Construction Department |
| KITCHEN | Kitchen Department |
| TEPANYAKKI | Tepanyakki Department |
| SOD/HRAD | Human Resource Department |
| GSD-R | Guest Service Department |
| GSD-U | General Service Department |

- Remove the `Operations Staff` DepartmentRole and other sample DepartmentRoles after checking and removing sample assignments. Retain only the owner-approved protected role and any role explicitly required by the approved baseline.
- Preserve Orlando's existing Firebase UID, password, account status, and sign-in link in staging. Never delete and recreate the owner account during cleanup.

## Retained application configuration

- Keep approved products, payment schemes, tier levels, reference lists, print templates, and application settings required for normal operation. Inventory each configuration record and its owner before cleanup.
- Remove sample catalog or organization records only when they are proven sample data, not referenced by retained configuration, and approved in Phase 1.
- Keep all Firebase and Supabase credentials outside source control. Cleanup commands must validate the exact target environment and require an explicit confirmation matching that target.

## Issued number reservations

- Start the active accreditation register and the customer and sales lists empty. Keep the reservations needed to prevent reuse of previously issued AA and VIP numbers outside those active lists. Retain only the number and sequence information needed for allocation, subject to the audit and retention decisions in Phase 1.
- Verify that both number allocators consult the retained reservations, including reservations from older sample records. Preserve the existing numbering formats and allocation rules.
- The reservation backfill defaults to a count-only dry run. Use `npm run db:reserve:numbers:test -- --dry` for the disposable emulator, `npm run db:reserve:numbers -- --dry` for regular localhost, and `npm run db:reserve:numbers:staging -- --dry` for staging. An apply requires an explicit `--apply --confirm=<exact project id>` and is only allowed after the schema is deployed.

## Acceptance

- The baseline contains one owner Super Admin account with its linked staff record and protected role.
- All ten departments exist with unique codes and correct names.
- `Operations Staff` is absent, and no retained account depends on it.
- Required application configuration still loads and is usable.
- The active accreditation list is empty, and a new AA or VIP issuance cannot reuse an earlier number or a reserved sequence within its allocation period.
