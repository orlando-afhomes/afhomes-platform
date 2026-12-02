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

## Exit checklist

- [ ] All 11 major findings have a documented retest result and any open blocker is named.
- [ ] Role-limited users were tested and denied where expected.
- [ ] Number assignment, release, and audit records survive retries without duplication or partial writes.
- [ ] Closed months, signed contracts, and prior identifier history remain intact.
- [ ] Owner decisions are recorded in the affected business rules.
- [ ] Any staging or production rollout has its separate approval and verification record.
