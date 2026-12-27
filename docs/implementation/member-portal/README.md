# Member portal: stage 1 design

Approved for local building on 2026-12-27 by Claud (collaborator), who reported that the project owner approved the member portal. The project owner confirms this by merging the Pull Request. Production migration, secrets, release and deployment are **not** authorized here.

## Why
VIP members, aged about 40 to 80, need an easy and beautiful way to see their own card and Stay Points. It must feel fast on an ordinary phone and must never show one member's record to another person.

## Stages
1. **This document:** one-time code, own PIN, home, card, picture, points, yearly gifts, history, purchases, English and Filipino, and the staff button that makes the code.
2. Buying with the card (member QR, staff bill entry) and claiming points.
3. Booking: ALM tables, room stays, cancellation and waiting list. Rooms stay closed until an Administrator opens a venue.
4. Promo Points, messages, visit planner and tours.

Nothing from stages 2 to 4 appears in stage 1: no claim button, QR, booking, buying, "free nights" line, or sample label.

## Approaches considered
- **Inside this application (chosen):** one set of records and rules.
- Attaching the prototype pages: heavy (about 440 KB of script and style) and hard to secure.
- A separate application: every points rule would live in two places.

## Access rules
1. **Who makes a code:** Finance, Administrator and Super Administrator only. The new operation `membership.app-code` **and** an active role check are both required, so delegating the operation to another role does not widen this.
2. **When:** membership `active`, card number present, card claimed (actual or deemed), before the validity end date, no Financial Hold, not replaced. Staff must confirm that they checked a valid ID in person.
3. **The code:** 8 random digits (`crypto.randomInt`), valid for 72 real hours, works once, shown to staff once, never stored or logged readable, and never kept by the idempotency layer. Making a new code cancels the previous code, disables the PIN and ends every open session at once.
4. **Using the code:** VIP Number + code. The VIP Number is needed because a code alone would let one guess test every live code. Five wrong tries cancel the code.
5. **PIN:** the member chooses 6 digits and types them twice. Repeated digits (111111), runs (123456, 654321), a short list of the most common PINs (112233, 121212) and the member's birth date (MMDDYY, DDMMYY, YYMMDD) are refused.
6. **Signing in:** VIP Number + PIN. The fifth wrong PIN in a row locks sign-in until staff give a new code. There is no timed unlock. A lock does not end sessions that are already open. One device gets 10 tries an hour and one internet address 50, counted by the database itself, so requests sent at the same moment cannot pass the limit.
7. **Same answer** (text, status, similar time) for an unknown number, a wrong PIN, a locked card and a card with no app access.
8. **Sessions:** separate cookie `afhomes_member`, a random 32-byte token of which only the SHA-256 is stored, 30 days, HttpOnly, Secure, SameSite Lax. Staff and member cookies never work for each other.
9. **Checked on every request:** session not ended or expired, access version unchanged, and the membership still belongs to the customer the access was given to. A transfer therefore cuts off the former holder at once.
10. **Card states:** hold, suspended and expired may sign in and look, with a clear notice. Cancelled, replaced and transferred cards lose access. A card is expired on its validity end date (`today >= validityEndDate`), as in the points engine.
11. **Primary cardholder only.** One VIP Number and PIN cannot tell two people apart. Gold family access needs its own design.

## Data rules
- Member services take only the resolved session. No endpoint accepts a member, card or customer id from the browser.
- The member sees the DTO in `src/modules/customer-portal/types.ts` and nothing else: no history, staff names, approvals, contact ids or government ids.
- A member read never writes ledger rows. Points come from the same engine as staff (`computePointsLedger`), computed without persisting.
- After a transfer or inheritance, bills, events and gift years up to the transfer date are hidden **after** the calculation, never before it.
- Before a refund, a Financial Hold or a card level change, a gift already due is recorded, so an earned gift never disappears (doc 09: a refund does not take back a released gift). A refund counts from its own date: a gift due on or after that date is decided with the refund counted.
- Contract without gift terms: "please call us", not "no points".
- Never write that a gift is lost for good: a late-approved bill can still release it. Dates are estimates while the schedule is projected.
- Picture: JPEG, PNG or WebP, shrunk on the phone, re-encoded on the server to 512 px WebP (this removes location data), private bucket, served only to the member's own session. The server takes at most 2 MB and 4 megapixels, unpacks two pictures at a time on one instance, and accepts 20 uploads an hour from one member. A transfer and a permanent delete remove everything stored under `portal/{accessId}/`.
- After a transfer, "member since" is the transfer date, and the former holder's card pickup date is hidden.
- Audit: code given, access opened, signed in, locked, picture changed. Actor class `customer`. Never the code, PIN, hash or token. Unknown VIP Numbers are counted in the quota, not audited.

## Pages
`/customer/sign-in`, `/customer/activate`, `/customer` (home), `/customer/card`, `/customer/points`, `/customer/years`, `/customer/history`, `/customer/purchases`, `/customer/profile`. Tabs: Home, Points, Card, Profile. A Back button in the same place on every inside page.

## Speed targets
Main content of home within 2.5 seconds on a mid-range phone and normal mobile data, layout shift under 0.1. Member pages are rendered on the server with one membership read, no whole-table loads, and small script islands only.

## Before production
- Owner authorizes the additive schema change in `dataconnect-production` and its migration.
- Create the secret `MEMBER_PORTAL_SECRET`, and in the same release add its entry to `apphosting.yaml`: `- variable: MEMBER_PORTAL_SECRET` with `secret: member-portal-secret`. Without the entry the running app never receives the secret, and sign-in, activation and Give App Code answer 503. An entry for a secret that does not exist breaks the rollout, so create the secret first. Losing or changing it makes every PIN and code useless.
- Finance and Administrator need the new permission ticked where a saved role grid exists.
- Test the real `x-forwarded-for` value on App Hosting before relying on per-address limits.
- A native speaker checks the Filipino text.
- `npm run live:sample -- --remove` deletes sample members' app access rows once the live database has them, but not an uploaded picture (`portal/<accessId>/`). Remove such pictures, or the live sample data, before members get codes.
- Legal and the Data Protection Officer review `/privacy`: its "What we collect" list does not name the member picture or the member app sign-in records.
- Owner decides how long the picture and the access and session records are kept (doc 12 amendment, 2026-12-27).
