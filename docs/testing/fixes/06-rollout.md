# Phase 6 — Verify the fixes and prepare rollout

## Local verification

1. Record the branch, starting commit, and pre-existing working changes. Preserve the December 2 QA evidence.
2. Run the changed modules' unit and component tests, then the relevant route and service tests with isolated local Firebase emulators. Include authorization, failed writes, number collisions, simultaneous writes, retries, and money calculations where the phase requires them.
3. Run `npx tsc --noEmit`, `npm run lint`, `npm test`, and `npm run build`. Record actual pass, fail, and skip results. A skipped emulator or browser case remains unverified.
4. On desktop and mobile, walk through retired offers, customer submission, referral application, accreditation correction, Settings publishing, and the VIP Number and commission workflow. Test the authorized and denied roles for each protected change. The original QA run skipped role-limited cases.

## Shared environments

- Database changes, data backfills, and deployment to staging or production need separate project-owner approval. Document which phases depend on one of those changes. Use the approved staging test process with isolated synthetic records once the owner authorizes it.
- Repeat the original failed cases against the approved staging release and record the outcome against each finding. Preserve signed contract snapshots, closed financial months, past audit events, and issued-number reservations. Use the existing reversal and correction paths if test data needs adjustment.
- Record the environment, code version, roles tested, and observed results in the QA log. Mark each finding fixed only after its checks pass in the environment claimed.

## Staging retest checks for the completed local fixes

### Retired public offers

- Signed-out and signed-in visitors see no Offers link in desktop navigation, mobile navigation, or the footer.
- Opening `/offers` directly returns HTTP 404 and displays the standard page-not-found screen.
- The public navigation tests pass and the remaining menu links lead to their existing pages.

### Submission, Gold pricing, and commission rates

- Cover mobile numbers with the wrong prefix or length, future birth dates, digits in names, and a city in the wrong province. Include valid names with accents or punctuation and a valid city/province pair. Verify that each rejected submission leaves the customer as a draft without an issued customer number. Confirm a valid submission and partial draft both work.
- Create and update a Gold `C01` plan with ₱780,000 and confirm both are rejected before saving. Verify a ₱312,000 plan saves, including when the code comes from a tier-specific mapping. Check the other approved Gold pricing paths and an existing signed contract.
- Verify 0 and 10,000 pass and negative, fractional, 10,001, and 20,000 fail. A saved position rate above the ceiling cannot be applied to a seller. Verify a rejected write creates neither a rate record nor a success audit entry.

### Seller referrals and accreditation

- A newly eligible seller can sponsor an application. Wrong, ambiguous, or ineligible codes are rejected. Two concurrent code assignments cannot save a duplicate. The office can still approve, return, or reject an application and each decision is recorded.
- Test conversion in both directions, an existing incompatible downline, a same-owner identifier restoration, and a collision with another seller. Verify that renewal uses the new prefix and that a failed or stale conversion leaves genealogy, access, accreditation, and audit consistent.
- Test same-month and different-month corrections, collision handling, conversion history with no renewal, and corrections after renewal. Verify that a missing reason, invalid date, stale form, or unauthorized request leaves the record unchanged.

### Reference lists and experiences

- Authorized staff can add, edit, and deactivate an entry. An in-use entry cannot be deleted through the screen or the server route. Historical records can still display inactive entries, while new selections use active entries. Unauthorized writes make no changes.
- An authorized editor can save an unpublished experience, publish it, and archive it. Before publication and after archive, the public listing and direct detail address cannot disclose its content. Publication makes the saved listing and detail visible. Verify duplicate slug messages, unauthorized writes, and existing standard pages. The separate HTTP status finding for unknown experience addresses is QA-002.

### VIP numbers and commission release

- A missing DSC or applicable DRI rate blocks Approve Deal before it changes the customer, sale, agreement, or contract. An open cancellation also blocks it. A rate that exists only in the position template still requires authorized application. An approved zero passes. Once the prerequisites are met, retrying issues one VIP Number and removes the outdated hold.
- Cover a sale below 40%, a sale at 40% before issuance, a reversal before late issuance, and a milestone already on record in a closed month. Confirm that eligible DSC and DRI amounts release once without another receipt and retain the correct month and amounts. Test simultaneous updates and a forced write failure. Release alone does not mark commission as paid.

## Exit checklist

- [ ] All 11 major findings have a documented retest result and any open blocker is named.
- [ ] Role-limited users were tested and denied where expected.
- [ ] Number assignment, release, and audit records survive retries without duplication or partial writes.
- [ ] Closed months, signed contracts, and prior identifier history remain intact.
- [ ] Owner decisions are recorded in the affected business rules.
- [ ] Any staging or production rollout has its separate approval and verification record.
