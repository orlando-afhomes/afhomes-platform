# Staging v1.0 verification record

[Staging v1.0](README.md) · [Staging index](../README.md)

This record lists what was tested, on which revision, with what result, and what is left. It is evidence for the owner's sign-off. It is not the sign-off.

## Tested revision

- Branch `full-stack`, base commit `ad3c48b3f72e97f47858d48b9aa945710b540ed7`.
- **Tested commit: `08f7b976ecd26f00f603c00b1fce8bc852342730`** ("feat: add staging environment and concurrency tests", branch `full-stack`, 2026-11-29 17:40 +08:00). The checks ran on the working tree before it was committed. After the commit, `git diff HEAD` over `src`, `scripts`, `dataconnect/schema`, `dataconnect/connector`, `dataconnect-staging`, `package.json` and the Firebase configuration files is empty and no file in those paths is untracked, so the tested code is the committed code. The working-tree fingerprint taken at test time was `ea5bbaa4081f8881` (first 16 characters of a SHA-256 over `git diff HEAD` against the base commit plus the untracked files in those paths; it identifies the tree that was tested and cannot be recomputed from the commit alone).
- The commit also contains `staging-dev.log`, a 20-line local server log. It held no keys or tokens when checked earlier; consider removing it from the repository.
- The app ran from this working copy on the tester's computer (`npm run dev:staging`, with the fault flag only for the forced-failure check) against hosted Firebase Auth and SQL Connect. No hosted copy of the app was tested.

## Environment

- Firebase project `afhomes-staging`, Spark plan, region `asia-east1`, SQL Connect service `afhomes`, Cloud SQL instance `afhomes-staging-instance`.
- Trial start: 2026-11-29. **Trial expiry: February 27, 2027.** Copied on 2026-11-29 from the Firebase console, SQL Connect, Schema page, which reads: "You have a Cloud SQL no-cost trial. To avoid archiving, please upgrade project by Feb 27, 2027."
- Schema deployed for this run: the reviewed schema plus two additions made during v1.0 testing. (1) `Contract.vipMonth` and `Contract.vipSequence` with a unique constraint on the pair, which reserves each monthly VIP Number sequence in the database. (2) The `MonthLock` table, which makes a receipt approval, a payout confirmation and a month close change the same month row first.
- All data is synthetic. No file storage was used in these checks.

## Results on `afhomes-staging` (fresh run, 2026-11-29, on the fingerprint above)

| Check | Result | Evidence |
|---|---|---|
| Staff access | Pass | Administrator, Finance, Clerk and both sellers signed in; the deactivated account was refused (403 `no_access`); a seller could open their own contract (200) and not another seller's (404). |
| Full sales flow | Pass | Customer, contract, sale approval, receipt entry and Finance approval. The collections total rose by exactly the receipt (₱15,000.00), one receipt counted, and the sale became Confirmed. |
| Duplicate receipt approval | Pass | Two approvals at the same moment: one 200 and one 409, the receipt counted once (collections rose by exactly ₱10,000.00). |
| Forced failure | Pass | The approval returned 500 `staging_fault`. The receipt stayed submitted, the contract version did not change (2 before and after), no audit event was written and the collections total did not change. |
| Receipt approval while the month closes | Pass in both orders | Close first (month 2025-08): the close returned 201, all four approvals returned 200, the four receipts (₱22,000.00) were counted in the next open month, the frozen totals were 0 and that month's total rose by exactly ₱22,000.00. Approvals first (close started 7 seconds later, month 2025-03): all four receipts counted in the closed month and the frozen totals equal ₱22,000.00. |
| Payout confirmation against the month close | Pass in all three orders | Payout first: counted in its own month and inside the frozen totals (₱2,700.00). Close first: counted in the next open month and not in the closed totals (0). Both at once: the frozen totals (₱5,400.00) equal the payouts counted in that month. |

The month-close and payout checks require the close to return 201, every approval or confirmation to return its expected status, every receipt or payout to be counted exactly once in the closed month or the next open month, and the destination month's live total to rise by exactly the amounts counted there. Matching zero totals cannot pass by themselves.

Also checked on staging earlier on 2026-11-29: three contracts issued during the run took sequences 4, 5 and 6 of the November 2026 month, after the seeded numbers, with no repeat.

## Local evidence for the same code

- Typecheck and lint pass (853 files); the non-emulator unit tests pass (148 files, 1,166 tests).
- `npm run test:emulators` now refuses to run when a required test emulator is down. With the disposable emulators stopped it exited with code 1 and named the missing emulators (Auth, SQL Connect and Storage). With the emulators running but no fixtures it refuses and says to run `npm run db:seed:test`. The script also fails a run that passes with skipped tests (this check exists in the script and was not triggered in these runs). Inside the suites, the required mode makes a missing emulator throw instead of skipping; a plain `vitest run` still skips them, by design.
- With the disposable emulators started and seeded, the receipt, payout and VIP sequence race tests all ran and passed in required mode (3 files, 4 tests, none skipped). The full command then passed: 23 files, 109 tests, none skipped.
- The ordinary (practice) emulator was not used: before and after it still held 48 contracts and no closed months.

## Test data left on staging

- Sixteen past months are closed: 2025-03 to 2026-05 and 2026-10. Closed months cannot be reopened through the app. A staging reseed (`npm run db:seed:staging -- --confirm-clear=afhomes-staging`) clears them.
- Synthetic customers, contracts, sales, receipts and six paid commissions from the checks remain.

## Receipt storage follow-up (2026-12-01)

- The receipt upload and download routes now support a staging-only private Supabase bucket. Existing receipt references without a provider still use Firebase. This changes the working tree after the tested commit above.
- The private `afhomes-staging-receipts` bucket was created in the Supabase Free project `afhomes-platform`, with a 5 MiB limit and PDF, JPEG and PNG allowed. The staging configuration uses this bucket for new receipt files.
- All 14 focused storage tests passed, including simulated Supabase uploads, downloads, replacement and rollback. All three Firebase receipt API tests passed on disposable emulators, including the receipt scope checks.
- The live pilot from localhost passed using Firebase staging and private Supabase Storage. The Clerk uploaded a sample PNG (201) and downloaded identical bytes (200). A signed-out request returned 401, a seller outside the record scope received 404, and the public Supabase URL denied access. An unsupported file returned 422. Replacement returned 201, the replacement downloaded with identical bytes, the old AFHomes URL returned 404, and the old Supabase object was gone.
- One synthetic, unapproved test receipt (`PAY-20261201-0001`) and its current sample file remain on staging. The live check exercised the app's HTTP routes from localhost. A browser walkthrough on the hosted Vercel preview remains pending.

## Local browser follow-up (2026-12-01)

- The isolated local QA walkthrough used one fictional Silver VIP customer. Finance verified five receipts totaling ₱240,000, the contract reached a zero balance, the membership stayed Active after refresh, and the commission showed Released.
- The repair was tested on base revision `ff43f71` plus the uncommitted Finance and customer audit changes. Both dashboard Payment Verification links opened Waiting. Finance View All opened All. Super Admin saw the customer's registration approval, submission, draft update and draft creation. The Clerk saw the restriction message and no events.
- Vercel lists the same Firebase project and Supabase receipt configuration entries under Preview and Production. A separate Preview database and bucket were not verified. Hosted submission and private receipt checks for this repair remain pending. No hosted records were changed during repair verification.

## Review for v1.0 sign-off

### Vercel preview attempt (2026-12-01)

- The owner confirmed that Vercel approved using Hobby for this personal developer test. Vercel Authentication was enabled with Standard Protection. The approved Firebase staging and Supabase receipt credentials were stored as sensitive Preview environment variables.
- The upload used an isolated copy of `5a1a358` with the staging Firebase credential adapter. All 12 focused Firebase Admin and receipt tests passed, and the Vercel upload list excluded local environment files, credentials, logs and workflow files.
- Vercel assigned the first deployment to Production despite the Preview request. The build was canceled before it became Ready, and the production alias returned HTTP 404 afterwards. No production credentials were configured. Hosted Preview testing remains pending. [Vercel first-deployment behavior](https://vercel.com/docs/domains/working-with-domains/deploying-and-redirecting#deploying-your-domain)

The [v1.0 guide](README.md) now has five steps: the project and database, staff access, the pilot from the tester's computer, hosting on Vercel with private Supabase Storage after owner approval, and this record.

- **Met (steps 1 to 3 and the record):** access, the sales flow, duplicate approval, forced failure, month close and payout close pass on the hosted database, on the current code. Three real problems were found by these checks and fixed: the VIP Number sequence race, the month close against receipt approval, and the month close against payout confirmation. The emulator test command can no longer pass without running.
- **Partly met (step 4): v1.0 is not ready for sign-off.** Private Supabase receipt upload, download and denial checks passed from localhost. Hosting the pilot on Vercel and repeating the checks through the hosted browser preview remain pending. Hosting, billing and external access need separate owner approval.
- **Owner direction for step 4:** Use Supabase Free for the private receipt pilot on localhost first. The Vercel preview is pending plan eligibility and approval. Firebase Storage remains the production storage provider.
- **For the owner now:**
  - Decide whether the closed test months on staging are acceptable or should be cleared by a reseed.
- **Open findings to review before opening the hosted v1.0 preview** (see `docs/review/implementation-review.md`): sale status changes without a concurrency guard; guarded updates without a row-count check; contract cancellation ignoring an existing membership; unscoped referral lookup; no rate limiting on the public endpoints; no security headers. The public endpoints and security headers matter most once a hosted copy of the app is opened to anyone.
- **Separate checks:** Firebase App Hosting and private Cloud Storage for Firebase belong to v2.0. Load testing has not been performed. The staging seed and the forced-failure hook are test tools and must not be used outside `afhomes-staging`.

Recommendation: do not sign off v1.0 yet. Steps 1 to 3 have passing evidence. Record the hosted preview and private storage results (step 4) before requesting sign-off. The sign-off is the owner's decision.
