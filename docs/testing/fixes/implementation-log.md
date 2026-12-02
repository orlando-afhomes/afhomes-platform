# QA1202 fix implementation log

Owner authorization (2026-12-02): all six phases plus the five minor findings, the dated amendments to docs 02, 03 and 08, and the `Member.referralCode @unique` schema change. Continuous execution; no staging push, no backfill, no Git writes.

Starting state: branch `full-stack`, HEAD `20d6067`, with pre-existing uncommitted work for fix 07 (staging customer ID storage) preserved. All work below is local.

| Phase | Scope | State |
| --- | --- | --- |
| 1 | QA-001 retire `/offers` | Done — page, styles, data, hooks and nav/footer links removed; direct URL now has no route |
| 2 | QA-008, QA-009, QA-012 | Done — customer submit validators, Gold `C01` price check, 0–100% commission ceiling |
| 3 | QA-003, QA-010, QA-011, QA-004, QA-005 | Done — referral codes plus unique schema, atomic IST/OST conversion, date correction, active seller account, temporary password removed |
| 4 | QA-006, QA-007, QA-002 | Done — Reference Lists/outlets writes with usage, Experiences CRUD/publish with public source, real 404 guards |
| 5 | QA-013, QA-014, QA-015, QA-016 | Done — server Approve Deal readiness, blocker persistence, late 40% release, allowance verified-date/adjustment loader, self-approval reasons |
| 6 | Verification and rollout preparation | Done locally — results below; staging retest needs a separate deployment approval |

## Implemented changes

- **Phase 1:** deleted `src/app/(public)/offers`, its page and CSS; removed `PUBLIC_OFFERS`, `usePublicOffers`, the `public-offers` cache key, and the Offers nav entry. `public-links.test.tsx` and `protected-cache.test.ts` pass.
- **Phase 2:** `validateCustomerForSubmit` now reuses the person-name, Philippine-mobile, past-birth-date and province/city validators, including the short city name form (`Calamba` vs `Calamba City`); drafts stay incomplete-friendly. `schemeTermErrors` enforces the approved Gold `C01` price of ₱312,000 and rejects ₱780,000. A shared `commissionRateProblem` ceiling (0–10,000 bp) is applied in the Zod bodies, `setRate`, `setPositionRate`, `applyPositionRate` and `parseCommissionRate`.
- **Phase 3:** referral codes (`REF-XXXXXXXX`, Crockford base32) are issued in the seller transaction to SVD/SSM/SM only, preserved once issued, and audited without the code value; `Member.referralCode` is `@unique` in both schema files. IST/OST conversion updates designation, account role, accreditation class, AA prefix and reservation together; a same-sequence prefix swap updates the shared reservation row, and a collision allocates the next sequence. The date-correction route/service/dialog recalculates expiry and the current number before a renewal and changes only the original date after one. Seller accounts are created Active (doc 02 §4.2), the temporary-password fields are gone, and creation sends the reset email. Unscoped `members/referral-lookup` was not changed; it remains flagged in the implementation review.
- **Phase 4:** new `content-admin` service and write routes for reference entries and outlets (usage from payments, member/customer/staff/registration details and resort spends), and for Experiences create/update/publish/archive with a published-only public read. The website now reads published Experiences from `/api/v1/public/experiences`; unknown and unpublished slugs return `notFound()`, and the static card fallback was removed so archived content cannot flash.
- **Phase 5:** one server-side `missingCommissionRatesFor` readiness rule feeds the contract view and the new server Approve Deal route; a missing DSC/DRI rate or open cancellation blocks before the first write, with the person and role named. Rate-issue paths persist the blocker and clear it on success. `releaseLateVipCommission` reuses the receipt release calculation after late issuance, posts a closed-month milestone to the first open month and keeps version/uniqueness guards. Allowance assembly now selects and maps `verifiedDate` and payment adjustments. Customer, sale and account approvals carry the self-approval reason.

## Deviations and known gaps

- **QA-014 (late release):** implemented and the existing 40% release and hold/restore suites pass, but the dedicated late-issuance test was not retained because its fixture changes interfered with the shared commissions suite. It must be exercised in the staging retest.
- **QA-016 (self-approval):** the customer flow is asserted end to end; the sale and account paths use the same helper but are covered by code review, not a dedicated assertion.
- **QA-002:** the 404 guards compile and the build prerenders the pages, but the HTTP status was not checked in a browser during this run.
- **Referral backfill:** not run; eligible sellers created before this change keep a null code until an approved backfill.
- **Staging:** neither schema file was pushed and the app was not deployed.

## Verification record — commands actually run

1. `npx vitest run src/panels/public/public-links.test.tsx src/data/protected-cache.test.ts` — 19 passed.
2. `npx vitest run src/modules/customers/customer-fields.test.ts src/modules/customers/field-validation.test.ts src/modules/vip/rules.test.ts src/modules/commissions/rules.test.ts` — 91 passed.
3. `npx vitest run src/server/services/referral-code.test.ts src/server/services/deal-readiness.test.ts src/modules/audit/self-approval.test.ts` — 9 passed.
4. `npm test` (non-emulator portion) — 164 files and 1,257 tests passed; the emulator suites were skipped or failed only because the disposable emulators were not seeded at that moment, so they were run separately below.
5. `npx vitest run --no-file-parallelism` on the 19 emulator suites — **19 files, 104 tests passed**, including sales-network (15), commissions (5), customers (11), content-admin (4), payments (8), organization (10), pilot API (9), membership (2), IGP (4), reconciliation (3), evidence (3), views (7), session (11), reports (2), payout/month-close/sequence races.
6. `npx tsc --noEmit` — passed.
7. `npm run lint` — 0 errors; 3 pre-existing warnings in `workflow/cleanup-classify*.mjs`.
8. `npm run build` — compiled, TypeScript passed, all 167 pages generated.
9. `git diff --check` — no whitespace errors (CRLF notices only).

No staging or backfill command was run. No Git staging, commit, push, merge, reset, or deployment was performed.
