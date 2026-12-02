# Phase 1 — Remove retired public offers

**Finding** · QA-001

## Why it happens

The public `/offers` route, its page title, and its copy still describe Promo Points as available. The Explore menu and footer still link to it. The owner retired Promo Points and member QR scanning on November 26, 2026 under the [redemption rules](../../business-rules/10-redemption.md) and [project instructions](../../../AGENTS.md).

## Implementation

1. Remove the `/offers` page and the related Explore and footer links. Let old bookmarks reach the site's standard page-not-found screen.
2. Remove page-specific styles and data consumers if they have no other callers. Check links by searching the public site for the route and the retired claim. Preserve required historical references in business records.
3. Keep the existing public FAQ, Help Center, seller verification, and published Experiences links available.

## Acceptance checks

- Signed-out and signed-in visitors see no Offers link in desktop navigation, mobile navigation, or the footer.
- Opening `/offers` directly returns HTTP 404 and displays the standard page-not-found screen.
- The public navigation tests pass and the remaining menu links lead to their existing pages.
