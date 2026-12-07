# Performance — Complete Implementation Plan (staging)

Status: **proposal, awaiting owner approval.** This document does not authorize work. Each milestone below needs its own approval, and every commit, push, deploy, migration, staging write and flag change needs a separate direct command (AGENTS.md).

The measurements below are historical pilot evidence. Further hosted performance checks need a separately approved environment if local testing cannot answer the question. Do not run the pilot fixtures or load tests against production.

Branch: `develop` (the owner confirmed this is the active branch for code and documentation changes).

## 1. Targets and where we are

**Targets** for everyday operations, measured with representative data and a Philippine connection:

- Click until the saved result or page is visible and usable: **median ≤ 2 s, p95 ≤ 3 s**.
- API duration reported separately. First request after idle reported separately from repeat requests.
- Errors and failures counted separately, never mixed into timings.
- Photo uploads measured separately, including time until the whole workflow is complete.

**Done so far** (all on `develop`, deployed to staging):

| Commit | Change | Seller save: name + AA visible |
|---|---|---|
| (baseline) | Functions in `iad1` (Washington DC), database in `asia-east1` | 9.1 s |
| `34ef7da` | `Server-Timing` header on API answers (measurement only) | — |
| `d4737b8` | Functions moved to `hkg1` (Hong Kong) | 5.7 s |
| `cd0cce8` | No cache wipe or list re-read after a seller save that cannot change the operator's access; new seller prefetched | 4.5 s |
| `a296f4b` | Loading screen and prebuilt shell for the seller page | 3.7 s |

Each number is **one run**. The Customers SQL list (`bc40f6a`, `4f0954d`) is also live with `AFHOMES_CUSTOMERS_SQL_LIST=1` on staging, but it is unproven on real rows (staging has 0 customers).

**Where the 3.7 s goes now** (last run):

| Part | Time | Notes |
|---|---|---|
| Save request | 2.5 s | Firebase login creation 1.2 s (two Google calls), sign-in check 0.4 s, ~14 database calls ~0.4 s, network ~0.3 s |
| Page switch | 0.9 s | Server renders a seller URL it has not seen; varied 0.9–2.2 s between runs |
| Detail data | ~0.3 s | Already prefetched during the switch |

**Realistic outlook.** After the planned fixes the remaining floor for a seller save is roughly: network 0.2 s + sign-in 0.3 s + one Firebase call 0.6 s + database 0.3 s + page switch 0.4–0.9 s ≈ **1.8–2.3 s**. The p95 ≤ 3 s target looks reachable; the median ≤ 2 s target is uncertain for seller saves that create a new login. Other workflows (no Firebase call) should reach it.

## 2. Ground rules for every milestone

- One reviewable change per item. Measure before and after with the same role, data, browser and connection.
- No change to business rules, permissions, record scope, redaction, audit events, idempotency, AA number rules, or transactions.
- Every changed path keeps its existing tests and gains a focused test for the new logic.
- Checks each time: `npx tsc --noEmit`, `npm run lint`, `npm run build`, targeted unit tests, `npm run test:emulators` (disposable emulators).
- Test data on staging uses made-up details and `@example.com` emails, never real people.
- I never type passwords. Any workflow that needs a starting password needs Dos to type it (see 3.3).

## 3. Milestone M0 — Finish the baseline (Phase 0)

Goal: a complete, honest baseline so every later fix has a fair before/after.

### 3.1 Measurement kit (code, no behaviour change)

- Keep the existing `Server-Timing` header. Add the same header to the **page** responses' proxy hop only if it can be done without touching rendering (otherwise skip).
- Add `docs/implementation/02-full-stack/02-staging/perf/measure.md` with the browser snippet already used (resource timing + `Server-Timing` + click-to-visible poller), so any run is repeatable. Tooling stays out of the app.
- Add a small results template (CSV) per workflow: run id, first-after-idle yes/no, click-to-usable ms, API ms, request count, bytes, status, error.

### 3.2 Representative data (needs approval: staging test writes)

Staging is nearly empty (4 test sellers, 0 customers), so list and lookup costs are understated.

- New script `scripts/perf-fixtures.ts` (staging mode guarded like `reserve-issued-numbers.ts`, dry run by default, `--confirm=afhomes-staging` to apply). It inserts clearly marked disposable records: about **300 sellers** in a realistic SVD → SSM → SM → OST tree, **2,000 customers**, a few hundred contracts and receipts. Names start with `PERF ` and emails use `@example.com`.
- AA numbers: the fixtures **do not** take real AA numbers. They use a reserved test prefix or no AA number, so the official sequence is untouched. (Decision needed if fixtures must carry AA numbers.)
- A matching `--clean` mode removes only `PERF `-marked rows.
- Alternative if staging writes are not approved: run the same fixtures on the disposable local emulators for server-side scaling numbers only (cannot prove browser or staging targets).

### 3.3 Baseline runs (Chrome, signed in as Super Admin)

| Workflow | Runs | Needs Dos |
|---|---|---|
| Seller create, new login, no photo | 10 | Types the starting password each run |
| Seller create, new login, with photo | 3 | Password |
| Seller create, existing employee account | 3 | No (needs disposable employee accounts from 3.2) |
| Staff create without login | 10 | No |
| Staff create with login | 3 | Password |
| Customer draft create / edit / delete | 10 each | No |
| Open Sales Network, Customers, Finance, Dashboard | 10 warm + 3 first-after-idle (≥ 15 min idle) | No |

Report per workflow: median, p95, sample count, requests, response size, errors; API time separate from click-to-usable.

### 3.4 Server-side evidence (needs approval: private staging access)

- **Vercel function logs** (`vercel logs`, read-only): confirm cold starts and their share of the page switch and parallel-request delays.
- **Cloud SQL** query insights / `EXPLAIN` on staging: only after targeted reads land (M2/M3), to decide indexes. Read-only.

**M0 acceptance:** every workflow above has a recorded baseline, or is listed as blocked with the reason.

## 4. Milestone M1 — Seller save, server side (Phase 1)

Each item is a separate change, measured on its own.

### M1.1 Firebase login creation in parallel (expected −0.6 to −1.0 s)

Today: field checks → all reads → `createUser` → `setCustomUserClaims` → AA reads → transaction, one after another.

Change in `commitAccreditedSeller` (`src/server/services/sales-network.ts`) and `createFirebaseLogin` (`src/server/auth/firebase-login.ts`):

- Start `createUser` as soon as the input passes field validation, **in parallel** with the database checks.
- Start `setCustomUserClaims` (password-change claim) in parallel with the AA-number reads.
- Wait for both before the transaction. The database is never written before the claim is set.
- If any check fails, or the transaction fails, delete the new Firebase user (existing cleanup, now covering the parallel path too).

Tests (emulator):
- Email already in Firebase → 409 and no database rows.
- Email already in the database → 409 and the parallel Firebase user is deleted.
- Claim fails → no database rows, Firebase user deleted.
- Transaction fails (unique AA collision exhausted, or forced fault) → Firebase user deleted.
- Happy path: claim present, account row has the uid, audit events written.

### M1.2 One read for the signed-in account and its roles (every request; expected −0.05 to −0.15 s each)

`loadActorByUid` (`src/server/auth/actor.ts`) reads the account, then its roles. Combine into one SQL Connect query using the account's role-assignment relation. Revocation check (`verifySessionCookie(..., true)`) stays exactly as is.

Tests: existing actor and permission tests unchanged; new test that status, roles, department grants and member link match the two-read version for active, suspended, staff-linked and seller accounts.

### M1.3 Targeted reads in the seller save (expected −0.1 to −0.4 s now, more as data grows)

Replace whole-table reads in `commitAccreditedSeller`:

| Today | Change |
|---|---|
| All reference entries | Only the `program-category` list |
| All members (twice: checks and AA numbers) | Sponsor by id and its accreditations; account-link check by `accountId`; referral codes by a targeted uniqueness query; full member list only for a non-admin operator's scope check |
| All accreditations | Only the sponsor's |
| Seller email duplicates via all members | **Decision:** keep the full read for this one check, or add an indexed `normalizedEmail` column to `Member` (migration + backfill, same rollout pattern as the Customers columns) |

Tests: every existing sales-network emulator test; new tests for sponsor outside scope, missing sponsor, account already linked, duplicate seller email, duplicate account email.

### M1.4 AA number allocation reads only the month (expected −0.1 to −0.3 s, grows with history)

`loadReservedNumbers` reads every AA number, every member AA and every reservation. Narrow each source to the month being allocated (`startsWith` the month prefix), across **all three** sources. Keep the shared IST/OST sequence, historical reservations, never-reuse, unique constraints and collision retries.

Tests:
- Parity: for legacy and current number formats, the narrowed reader returns the same next number as the full reader.
- Concurrency: two seller saves in the same month at the same moment get different AA numbers (race test like `vip-sequence-race.test.ts`).
- Retry: a forced collision retries and succeeds.

### M1.5 Photo upload after the page opens (UI)

- Navigate to the new seller as soon as the save is confirmed. The photo uploads in the background with a visible "Uploading photo…" state on the detail page.
- On failure: show it clearly on the detail page with a **Retry** action; the seller stays saved and visible.
- The avatar upload stops wiping the whole cache unless it changes the operator's own record.

Tests: component tests for uploading, success, failure + retry; access-wipe rule test.

### M1.6 Page switch (measure, then decide)

Use the M0 logs to split the 0.9–2.2 s page switch into cold start vs render. Options, only if the evidence supports them: keep the route warm via the platform's own settings (owner approval, hosting change), or reduce the page's server work. No change without numbers.

**M1 acceptance:** 10 seller saves (new login, no photo): p95 ≤ 3 s; median reported against 2 s. Correct seller, AA number, status and expiry every run; zero errors; AA numbers unique.

## 5. Milestone M2 — Other workflows (Phase 2)

Order follows the M0 measurements; each item is traced with `Server-Timing` first and changed only where the trace shows the cost.

### M2.1 Staff create / edit

- `uniqueEmail` (`src/server/services/organization.ts`) loads all staff and all accounts. Replace with two targeted case-insensitive lookups on the existing unique `email` columns. Keep the same error codes and messages.
- Run Firebase login creation in parallel, same pattern and tests as M1.1.
- Staff mutations always wipe the cache (`affectsAccess: true`). Narrow to the cases that can change the operator's own access (own account, own role, own department), same pattern as seller creation.
- Tests: duplicate email in either table, case differences, linking an account already linked, own-account wipe test.

### M2.2 Customer draft create / edit / delete

- Server: `createCustomerDraft` / `updateCustomerDraft` load all scope members and all accreditations for attribution checks. Replace with lookups of only the named seller, referrer and recommender, keeping the same scope rule.
- Browser: `invalidateBusiness` re-reads every active business query after any customer change. Narrow to the customer lists, the changed record and the counts.
- Tests: attribution errors unchanged; record scope and redaction unchanged; delete still refuses a record with a contract.

### M2.3 Lists and navigation

- **Seller detail page:** stop loading the whole member, account and vacancy lists to show one seller. Use the existing `members/resolve` plus small targeted reads (parent, direct downline, actor names) with the same scope.
- **Sales Network list:** server-side paging and filters, same pattern as Customers.
- **Contracts, sales, payments lists:** they page through the API 500 at a time in a loop (`fetchAllPages`). Move the table pages to server paging; keep full reads only for exports and reports.
- **Dashboard:** `summaries/overview` makes ~15 database calls; combine where the trace shows it.
- Preserve role scope, redaction, filters, sorting, totals and Manila date rules; parity tests per list as done for Customers.

### M2.4 Customers SQL list rollout (decision)

The switch is **on** in staging but proven only on the test emulator. With the M0 fixtures: run the date audit and reconcile on staging, run the parity check against the in-memory path, then decide to keep it on. **Decision needed now:** leave it on, or turn it off until that check passes.

### M2.5 Indexes

After M1–M2 targeted reads, review the remaining slow queries' plans on staging (read-only, approval needed). Propose only indexes that help a measured query, with write cost and rollout impact. Schema changes follow the migrate → deploy → backfill → reconcile order.

## 6. Milestone M3 — Verification and acceptance

- Repeat the full M0 matrix on the same fixtures, roles and connection.
- Per workflow: median, p95, sample count, first-after-idle, requests, bytes, errors; API vs click-to-usable.
- Confirm correctness each run: right records, permission scope, redaction.
- Required safety tests, all green:
  - Seller: IST and OST, new and existing account, sponsor eligibility, permissions, AA uniqueness under concurrency, idempotent retry, transaction and audit integrity, password-change claim, photo failure.
  - Cache: protected data disappears when the operator's own access changes.
- Final report in the AGENTS.md format, per workflow, with what still misses the target and why.

## 7. Housekeeping

- Staging test sellers `AAI26120031`–`AAI26120034` (Perf Tester, Testerb, Testerc, Testerd): **decision** — keep as test records, or deactivate. AA numbers are never reused, so they stay in history either way.
- `workflow/save-session.md` is still uncommitted.
- Run-log entries in `docs/implementation/02-full-stack/02-staging/qa-records/run-log.md` for the deploys made during this work.

## 8. Approvals summary

| Step | Needs |
|---|---|
| Any code change in M0–M2 | Approval of that milestone |
| Commit, push | Direct command each time |
| Staging deploy | Direct command |
| Staging fixtures (M0.2) and cleanup | Approval (staging writes) |
| Vercel logs, Cloud SQL insights (read-only) | Approval (private staging access) |
| `Member.normalizedEmail` column (M1.3 option) | Approval (migration + backfill) |
| Any index (M2.5) | Approval (migration) |
| Customers SQL switch on/off | Owner decision |
| Hosting/platform setting for warm routes (M1.6) | Approval (hosting change) |

## 9. Suggested order

1. M0.1 measurement kit → M0.2 fixtures (if approved) → M0.3 baseline.
2. M1.1 → M1.2 → M1.4 → M1.3 → M1.5 → M1.6, each measured.
3. M2.1 → M2.2 → M2.3 → M2.4 → M2.5.
4. M3 final verification.

## 10. Status after the second build pass (2026-12-07, uncommitted)

Built and tested locally on the disposable emulators; **not committed, deployed or measured on staging**.

| Item | State | Notes |
|---|---|---|
| M1.1 login in parallel | Shipped (`3699b82`) | |
| M1.2 one-read sign-in | Shipped (`3699b82`) | |
| M1.3 indexed seller-email check | **Built, not shipped** | New `Member.normalizedEmail` column + `@index`, written by every member save through `memberColumns`; `hasSellerProfileEmail` is one indexed lookup. **Rollout order: migrate, deploy, then run `npm run db:reconcile:member-email:staging -- --apply --confirm=afhomes-staging`** (until the backfill runs, an old member with an email only in `details` is not seen as a duplicate). Staging has 0 members today. |
| M1.4 AA reads by month | Shipped (`3699b82`) | Uses `contains`; `month` columns exist on `AccreditationNumber` and `IssuedNumberReservation` and could replace it (see 11). |
| M1.5 photo after the page opens | **Built** | Seller page opens at once; photo uploads in the background with a loading notice, success, or failure with Retry (`background-photo-upload.ts`). Photo upload no longer wipes the cache unless it is the operator's own member record. |
| M1.6 page switch | **Investigated, not resolved** | Vercel CLI logs carry no durations or cold-start flags. Evidence: a first-visit seller URL costs 0.25–0.4 s warm and 1–2.2 s under load or cold; the page is the same 22–27 KB shell for every id. Fewer parallel requests on arrival (M2.3) is the lever that is in our hands; confirm cold starts in the Vercel dashboard (Observability) before any hosting change. |
| M2.1 staff | **Built** | `uniqueEmail` is one case-insensitive, LIKE-escaped lookup (staff + accounts), also used by account create/edit. Staff create starts the Firebase login in parallel and deletes it on any later failure. Staff create/edit/photo wipe the cache only for the operator's own staff record or account link. |
| M2.2 customer drafts | **Built (server)** | Office roles read only the members a draft names; attribution reads only the named sellers' accreditations. Sellers and managers keep the full scope read. Browser refresh after a draft save is unchanged (active queries only). |
| M2.3 lists / detail page | **Partly done** | Seller detail page loads products (Profile tab) and accounts (History tab) only when that tab opens. **Not done:** Sales Network list paging, contracts/sales/payments table paging, the seller page's whole member list (needs a context endpoint: ancestors, descendants, history names), dashboard overview call count. |
| M2.4 Customers SQL list | Switch **off** on staging | Re-enable only after fixtures + reconcile + parity on staging. |
| M2.5 indexes | **Analysis only** | See 11. No index added beyond `Member(normalizedEmail)` and the Customer columns already migrated. |
| M3 verification | **Blocked** | Needs staging fixtures (Dos earlier approved PERF fixtures, then asked for staging to hold only the Super Admin, so this needs a fresh decision) and Dos typing the starting password for every new-login seller save. Local safety tests pass (below). |

**Local checks:** `npx tsc --noEmit`, `npm run lint` (with architecture check), `npm run build` pass; `npm run test:emulators` 215 of 215 (run twice on one database). A plain `npx vitest run` runs the emulator suites in parallel against one shared database and fails 10 of them; this is how the project's runner differs (`--no-file-parallelism`), not a regression.

**Safety tests now in the suite:** duplicate seller email by column, case and backfill repair; seller login cleanup on every failure path; AA numbers unique under concurrent saves; staff/seller/photo cache-wipe rules (kept for others' records, removed for the operator's own); staff email duplicates case-insensitive with `_` not a wildcard.

## 11. Index review (M2.5, no data on staging yet)

Review the plans on staging only after fixtures exist. Candidates, in order of expected value:

1. `Member(normalizedEmail)` — added with M1.3 (equality lookup).
2. `Customer(createdOn desc, listRank desc, id)` — the default Customers sort; add only if the SQL list is kept and the plan shows a sort step on a few thousand rows.
3. AA allocation: switch the two tables that have a `month` column to `month = $yymm` (exact, indexable); `Member.aaNumber` has no month column and keeps `contains`.
4. Name search on lists uses `contains`/ILIKE and cannot use a btree index; a trigram index is the usual answer if search on 10k+ rows is slow (needs approval and the `pg_trgm` extension).

Every index is a staging migration (separate approval), then plan check, then production only after rehearsal.

## 12. Measured on staging with fixtures (2026-12-07)

Data: 300 `PERF` sellers and 2,000 `PERF` customers (`scripts/perf-fixtures-staging.ts`; remove with `--clean --apply --confirm=afhomes-staging`), 3 real sellers, 1 real customer. Staging in `hkg1`, measured from the owner's Chrome in the Philippines, one signed-in session. Numbers are small samples, not final p95s.

| Workflow | Samples | Median | p95 / max | Notes |
|---|---|---|---|---|
| `GET /customers` page 1, SQL list off (all 2,000 read) | 6 | 2.3 s (server 1.7 s, 27 database calls) | 31.6 s | the p95 coincided with a network failure on the test machine (`getaddrinfo ENOTFOUND` seen at the same time) |
| `GET /customers` page 1 with `status=draft` (narrowed in SQL) | 6 | 0.76 s | 0.99 s | 9 database calls |
| Customers page click to rows, SQL list **on** | 5 fresh loads | **0.68 s** | 0.86 s | |
| SQL list vs in-memory list, 13 request shapes over 2,001 rows (default and status filters, 6 page positions, page size 100, `owner=me`) | 13 | — | — | **identical ids, order, totals, counts and link counts** |
| Customer draft create / edit / discard (API) | 10 each | 0.51 / 0.58 / 0.51 s | 0.88 / 0.66 / 0.73 s | server 0.42 / 0.48 / 0.41 s; 6 / 7 / 5 database calls; 0 errors |
| `GET /members` (303 members, 281 KB) | 6 | 5.4 s (server 0.6 s) | 33.8 s | server time is small; the rest is transfer on a flaky connection |

**Hosted query limit:** an explicit `limit` up to 5,000 returned every row on staging (narrow rows 1.9 s for 2,001); wide rows with `profile` cost bandwidth, so full-list reads of customers stay slow however they are paged. This is why the SQL list reads 25 rows.

**Blocked, needs the owner:** the Sales Network page and seller-save timings. The owner's browser session expired mid-run and the app redirected to sign-in; the sign-in page needs the robot check and the owner's own login. Seller saves with a new login also need the owner to type the starting password.

**Decision recorded:** `AFHOMES_CUSTOMERS_SQL_LIST=1` is on in staging after the reconcile (0 mismatches on 2,001 rows) and the parity check above.
