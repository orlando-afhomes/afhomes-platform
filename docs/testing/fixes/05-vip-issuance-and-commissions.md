# Phase 5 — Explain VIP Number holds and release eligible commission

**Findings** · QA-013, QA-014

## Approve Deal and VIP Number readiness

The service needs an approved rate on each applicable seller record. The current deal action checks rate availability in the browser, and some server issuance paths stop without saving or clearing the explanation. [Commission management §9.1](../../business-rules/08-commission-management.md) requires approval of the seller's service terms before a position rate is applied. Follow that rule and the [Approve Deal and VIP Number rules](../../business-rules/05-vip-products-and-contracts.md) in conjunction with [VIP Number issuance](../../business-rules/06-vip-card-issuance.md).

1. Reuse one server-side readiness check for the closing seller's DSC rate and the applicable referrer's DRI rate. Treat an approved zero as present. Use the same result in the contract screen and approval flow.
2. Move the combined Approve Deal check to the server before its first write. Recheck the latest contract, rates, and open cancellation state at the write boundary. Keep the individual steps and their audit entries. Preserve the ability to resume a partly completed deal after an unrelated failure.
3. When a contract is waiting for issuance, show the current reason and identify the missing seller and rate. Clear any stored hold after successful issuance. Freeze the approved rates on the sale at issuance.

**Acceptance:** A missing DSC or applicable DRI rate blocks Approve Deal before it changes the customer, sale, agreement, or contract. An open cancellation also blocks it. A rate that exists only in the position template still requires authorized application. An approved zero passes. Once the prerequisites are met, retrying issues one VIP Number and removes the outdated hold.

## Late release at 40%

The existing receipt path evaluates release at 40%. A VIP Number issued after approved receipts are already on record can freeze the rates without triggering that same evaluation.

1. Reuse the existing VIP commission release calculation when the number is issued after payment, including issuance triggered by recording a signed agreement or applying the last missing rate. Evaluate the approved net collection already on record for the confirmed sale. Do not count pending receipts or money removed by reversals.
2. Use the recorded counted date of the 40% milestone and follow the approved open-month posting rules for any late correction. Preserve the source milestone and closed accounting records. If an existing case has no approved posting rule, flag it for owner review before writing a release.
3. Save issuance, the frozen rates, the release and audit together when release is due. Use the existing version checks and uniqueness protections so simultaneous receipts, rate changes, or retries cannot issue a second number or release the same commission twice.

**Acceptance:** Cover a sale below 40%, a sale at 40% before issuance, a reversal before late issuance, and a milestone already on record in a closed month. Confirm that eligible DSC and DRI amounts release once without another receipt and retain the correct month and amounts. Test simultaneous updates and a forced write failure. Release alone does not mark commission as paid.
