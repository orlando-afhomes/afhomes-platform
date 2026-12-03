# Sample data cleanup closeout

## Staging

The original staging sample cleanup was applied and verified on December 2, 2026. Later QA runs had their own approved cleanup records. The latest run confirmed zero QA1203 records and preserved the owner's draft, ten departments, the frozen November close, audit history, and issued-number reservations. See the [original result](04c-result.md), [recovery rehearsal](04b-recovery.md), and [later QA run log](../run-log.md#qa1203-cleanup-dry-run-2026-12-03).

## Regular localhost

On December 3, 2026, the owner authorized a fresh local baseline. No earlier emulator data or export was located. The new `demo-afhomes` instance had zero Auth users and zero rows in the sampled organization, business, audit, and issued-number tables before initialization. No earlier local records or reservations were imported, and staging data was outside this task.

- The approved baseline created one Super Admin account and staff profile, one protected role, ten departments, three products, and four payment plans.
- Customers, members, accreditations, contracts, sales, payments, memberships, commissions, audit events, closed months, and issued-number reservations were empty.
- Browser sign-in worked for Orlando. The dashboard showed zero sales and collections, and Customers showed “No customers yet.”
- Firebase exported Authentication, SQL Connect, and Storage. A restart imported the export, matched all 16 checked counts, and confirmed the Auth identity still matched the sole SQL account. The issued-number dry run found zero additions.

From the repository when restarting the emulator, use `npm run emulators -- --import=.firebase/local-baseline --export-on-exit=.firebase/local-baseline`. Run `npm run dev` in a second terminal for the app. The export is local and Git ignores it. Shut the emulator down normally so it can save changes.

## Frozen prototype

The editable copy is `C:/Users/SSD-ORLANDO/Documents/Project/afhomes-prototype-clean`, exported from `prototype` at `4a64b44`. It opens with the owner account, ten departments, and empty business lists. Browser checks verified owner sign-in, zero totals, and an empty customers list after refresh. The 29 focused tests passed, along with TypeScript and lint for the changed files. The full prototype suite remains unverified. The frozen branch keeps its original revision.

## Archived planning records

The [original cleanup index](README.md) and its inventories, plans, approved removal lists, and recovery records are retained as historical evidence. Use this closeout for the final status.
