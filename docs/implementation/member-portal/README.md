# Member portal: design of stages 1 and 2

Approved for local building on 2026-12-27 by Claud (collaborator), who reported that the project owner approved the member portal. The project owner confirms this by merging the Pull Request. Production migration, secrets, release and deployment are **not** authorized here.

## Why
VIP members, aged about 40 to 80, need an easy and beautiful way to see their own card and Stay Points. It must feel fast on an ordinary phone and must never show one member's record to another person.

## Stages
1. **This document:** one-time code, own PIN, home, card, picture, points, yearly gifts, history, purchases, English and Filipino, and the staff button that makes the code.
2. Buying with the card (member QR, staff bill entry) and claiming points.
3. Booking: ALM tables, room stays, cancellation and waiting list. Rooms stay closed until an Administrator opens a venue.
4. Messages, places and services, and the photo of a receipt (built 2026-12-31). Promo Points, visit planner and tours are not built.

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
10. **Card states:** hold, suspended and expired may sign in and look, with a clear notice. Cancelled, replaced and transferred cards lose access. The card still works on its validity end date and is expired from the next day (`today > validityEndDate`).
11. **Primary cardholder only.** One VIP Number and PIN cannot tell two people apart. Gold family access needs its own design: see rule 12.
12. **Second cardholder of a Gold card (stage 5).** Their own code, PIN, cookie and sessions, kept in two separate tables (`PortalFamilyAccess`, `PortalFamilySession`). The same staff give the code, after checking this person's own ID. View only: no points code, booking, receipt, picture or claim. Each request checks the card, its holder, its issue and the person on the customer record again, so a transfer, a replacement or another person on the record ends the access at once. Off on the live site until `AFHOMES_FAMILY_APP_LIVE=true`.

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

Motion (2027-01-02): the highlight slides between tabs and choices, the page fades in from its gray shapes, the switch knob is squashed while it saves, and the Claim and Send Receipt buttons fill only as the server answers each step, then show a check mark. Everything lasts 0.3 seconds or less, apart from the check mark (0.4), and stops for a member who asked their phone for less motion.

## Speed targets
Main content of home within 2.5 seconds on a mid-range phone and normal mobile data, layout shift under 0.1. Member pages are rendered on the server with one membership read, no whole-table loads, and small script islands only.

## Stage 2: buying with the card, receipts and claiming points (2026-12-27)

### What the member gets
- **Card page:** a QR code beside the card, with the steps at the counter (show the VIP card, the code and a valid photo ID, staff take the discount, pay in cash, by bank card or by e-wallet, keep the receipt). A stopped card shows no code.
- **What will I pay (`/customer/buy`):** type the bill; see the discount, the amount to pay and the amount that counts. Two more boxes, closed at first: taxes, service charge and tips; items already on sale. It is an estimate; the cashier's bill is final. Nothing is saved.
- **My purchases:** each bill opens to show its receipt number, the whole bill, the part that does not count, the part that counts, refunds, and where the check is.
- **Send a receipt (`/customer/receipt`):** place, date, amount before discount and the number on the receipt. Shown as "we are checking" until staff decide.
- **Claim my points (`/customer/claim`):** one tap, then a short celebration. A switch lets the app claim by itself. Home shows a gold band while points wait.

### Rules
1. **Card QR code.** `AFH1.<app access id>.<check>`. The check is a keyed hash of the access row, its version, the holder and the card number; it is made each time and never stored. It holds no name, number or points. It stops working by itself when staff give a new app code (this is how staff replace a code), when the card goes to another holder, when the card is replaced and when the card is cancelled. Primary cardholder only.
2. **Scanning finds the record and nothing more** (doc 10, staff QR rules). Staff still check the ID, and purchases still go through bill entry and approval. A stopped card shows its state and no "Earn Points". Every role with `customers.lookup` may scan. A bill entered with a scanned code opens only that card, so counter staff (GSD) need no access to other records; the server checks the code again when the bill is saved. GSD itself stays a development-only role.
3. **No online payment.** The member pays at the counter as today.
4. **Discount shown** comes from the member's own signed contract. Taxes, service charge, tips and sale items get no discount; sale items still count (doc 09 section 10).
5. **Receipts from members** are a message to staff, not a bill. They count for nothing until staff save them as a resort bill, which Finance or an Administrator then approves like any other. The printed number becomes the bill's number, so one number never makes two bills on a card, however it is typed ("OR 20177" and "20177" are the same). Staff also see a warning, not a block, when the card has another bill from the same place and day, or when another card has a bill with the same number and day. A bill entered at the counter carries only a system number, so this warning is what helps staff notice the same purchase. One open receipt per number, at most 10 waiting and 20 a day per member. Dates run from the card's activation, or the day after a transfer, to today. People who enter bills see and save them; declining needs `stay-points.approve` and one of three fixed reasons, because the member reads it in English or Filipino: not found, already recorded, does not count.
6. **Declining a bill.** A bill that is not approved yet can now be declined with a reason by those who approve. It stays in history as voided and counts for nothing. An approved bill is still corrected only by a refund (doc 09 section 13). The declined bill keeps its receipt number, because a number is unique system-wide and the original bill is never edited (doc 09 section 11). To enter the corrected bill, staff enter a new bill, the system gives it a new receipt number, and staff write the paper number in Notes.
7. **Claiming never changes points.** Doc 09 says released points are usable from their release, so claiming is only the member's own step: the big number leaves out points that wait to be claimed, and the page says that nothing is lost by claiming later, as long as the card is still valid. Staff always see and use the whole balance. Nothing is written to the points ledger. Points carried from a replaced card are not claimed again. A transfer clears the former holder's claims.
8. Member claims are audit history, not staff activity. A receipt that is sent, saved or declined shows in the bell and lights the red dot on Stay Points and its Member Receipts tab, like every other record staff act on (doc 12). The list in `creation-actions.ts` is locked to the owner and was not changed.

### Checked on 2026-12-27
- Local browser, English and Filipino, 390 x 844 and 1536 x 684, three text sizes: claim, price, send a receipt, scan with a simulated camera, enter, save as bill, approve, decline, card on hold.
- Production build with a slowed phone (processor 4 times slower, 1.6 Mbps, 150 ms delay, empty cache, three rounds): main content in 0.9 to 1.4 s, layout shift 0.025 or less. The QR scanner is loaded only on the staff search page.
- **Not checked:** a real phone camera, a real hand scanner, App Hosting, and the Filipino text by a native speaker.

### Not in stage 2
Family (supplementary) QR codes and app access, Promo Points, and a live update of an open screen after staff save a bill. Messages, the list of places and the photo of a receipt came in stage 4.

## Stage 3: asking for rooms and tables (2026-12-28)

Status: **built locally; not released.** Every place starts closed. Nothing can be booked until an Administrator opens a place in Booking Setup, and a hotel or resort needs its number of rooms first.

### What the member gets
- **My bookings (`/customer/bookings`):** upcoming and earlier bookings, the waiting list, and buttons to ask for a room or a table. While every place is closed the page says so and shows the Call button.
- **Ask for a room:** place, dates, guests, points or money. Each night shows its points or price before the request is sent.
- **Ask for a table:** day, time, people and an optional occasion. A table uses no points.
- **Cancel:** the page says first whether points are lost.
- **Waiting list:** a member can wait for a full night.

### What staff get
**Bookings** (Member Programs) with four tabs: Room Stays, Restaurant Tables, Waiting List and Booking Setup. Staff with `redemption.book` accept, decline, check in, complete, cancel, record a no-show and make a booking for a member. Finance (`finance.verify`, `finance.refund`) approves and settles the money part. Only `redemption.configure` changes the setup.

### Rules
1. **Request first.** The member asks and staff accept. The request keeps the room at once, until its arrival day is over.
2. **Points** are reserved when staff accept, used at check-in, returned for nights not stayed and on a cancellation in time or by AFhomes, and lost on a late cancellation, a no-show or a card transfer (doc 10 sections 9, 10 and 12).
3. **One point pays one peso of the published room price, and points and money may pay the same night.** Saturday, Sunday and holiday nights use weekend points. A stay paid fully with money has the card discount. When a stay uses any point, its money part has no card discount, because points pay the published rate (VIP Front-of-House Control Rules v1.1 section 5; matched on 2026-12-28). The stay is confirmed only after Finance approves the receipt. The app takes no payment.
4. **A closed place.** A place, or a day, that closes stops new requests, and requests that were not answered can no longer be accepted. Confirmed bookings stay.
5. **Receipt numbers** are used once in the whole system (doc 07 section 9.2).
6. **Late money.** A stay not paid before its arrival day ended does not come back. Finance can still record the receipt; the stay shows "Money to settle" until the refund is recorded.
7. **First stay.** Before the first yearly gift arrives, the points are taken at check-in and only if the yearly goal is reached (doc 10 section 11).
8. Limits: 7 nights, 3 open stays, 3 open tables and 5 waiting nights per card. A waiting-list offer lasts 24 hours.
9. **Room prices come from VIP Settings** (Add Room Price), matched by room name. A room without a published price cannot be paid with points; staff give its price for each stay.
10. **Second person.** When staff ask for a stay that uses points, another person accepts it. A Super Administrator may accept their own request with a written reason.
11. **Last valid day.** A member may sleep on the last valid day of the card and leave the next day. A table is not booked after that last day.
12. Staff who may book but cannot open Membership (GSD) see only names and card numbers in New Booking, then the points and discount of the chosen card.

### Known limits
- A stay that ends unanswered or unpaid gives its points back by calculation, without a `return` row in the points records, because nothing runs in the background (doc 10 section 10 item 6 asks for a row).
- "Extra cardholder" is offered at every check-in; the server refuses it for a card without one.

### Matched with the VIP workbooks and manual (2026-12-28)
Compared with User Manual v1.2, Front-of-House Control Rules v1.1 and the settings of Workbooks 1 and 2. The Bronze, Silver and Gold discounts, yearly points, weekday and weekend split, years and minimum spending are the same. Corrected in the app: photo ID and the VIP card at the counter, e-wallet payment, points last only while the card is valid, and no card discount on a stay that also uses points.

Seven rules differed. After joining the owner decisions of 2026-12-27 (docs 05, 06, 07, 09 and 10):
- **Same now:** validity starts at card claim, and late payments hold the yearly gifts.
- **Unused points on a level change:** they are held, not moved to the new card (doc 09). The workbooks cancel them; the written owner decision is to hold them.
- **Same now in the member booking too:** Saturday and Sunday nights as weekend nights, points equal to the published room price, and a night paid by both points and money. Both desks use the same calculation (`src/modules/vip-work/rules.ts`).
- **Waiting for company document:** Super Bronze, Super Silver, Elite Prime and Elite Royale (doc 05, amendment of 2026-12-27).

There are two stay features: member booking and staff hotel stays. They share points, prices, holidays and, for a room type with the same name in both, the nights that are taken, so one room is never promised twice. A room name that exists only in VIP Settings is counted by the hotel desk alone.

### Added from the VIP staff package v1.9 (2026-12-28)
- Second person: check-in of a stay paid with points, and voiding a visit or a slip. Closing an entrance day follows the Entrance screen of 2026-12-29 instead: whoever recorded a visit cannot mark it paid, and the expected cash is shown only after the count.
- Re-entry of an overnight guest is linked to the first visit by the Entrance screen of 2026-12-29. A first visit with a re-entry cannot be voided before the re-entry.
- Holidays are one list: a day added or removed in VIP Settings or in Booking Setup changes for both, and for the entrance fee.
- Points of a finished day are signed by someone who recorded none of them (VIP Reports, "Points Day"). A day that changes after signing asks for a new signature.
- When a card is transferred, changes level or its contract is cancelled, stays booked at the hotel desk end too: the held points are lost on a transfer and go back otherwise.
- At the hotel desk, a no-show is recorded from the day after arrival, and a card without points for the nights keeps its discount.
- The POS date format is chosen in VIP Settings: YYYY-MM-DD or MM/DD/YYYY. It is never guessed.

## Stage 4: messages, places and the photo of a receipt (2026-12-31)

Status: **built locally; not released.**

- **Messages (`/customer/messages`):** made from records that already exist, so nothing is sent and no message can disagree with its record: a bill approved, a receipt declined with its reason, points that arrived, the card's last 90 days, AFhomes' answer to a room or table request, and a freed room that is kept for the member. News older than 90 days leaves the list; at most 50 are shown. What the member did themself makes no message. The app keeps only the ids of the messages already shown (`PortalAccess.seenMessages`). A new holder of the card starts with an empty list and never sees the former holder's news.
- **No SMS, email or phone notification.** The member sees messages after opening the app. Home shows how many are new.
- **Places and services (`/customer/places`):** only what the public site and the VIP agreement already say. A place that is not open is never shown as open; when an Administrator opens it in Booking Setup it changes to "Open now" and gets the booking link. The discount comes from the member's own contract.
- **Photo of the receipt:** optional. The phone shrinks it; the server makes a new WebP picture from it, which removes hidden data such as the location. At most 40 a day for one card. Only staff who may see the receipt can open it (`private, no-store`). It can be added only by the member who sent the receipt and only while the receipt waits. If the photo fails, the receipt still counts and the member may send the photo again.
- The photo belongs to the receipt (`portal-receipts/<receiptId>/`), so staff can still check it after a transfer. It is deleted when the receipt's customer or sale is permanently deleted.
- If the first answer to a receipt is lost, sending it again returns the waiting receipt's own id to that member, so the photo can still follow it.
- After a level change, a stay or table that AFhomes ended on the old card is shown as a message on the new card.
- Points of nights not stayed, when the card changed during the stay (member bookings and the hotel desk): lost after a transfer; after a level change they join the points held for the new card.
- The VIP Points Report also counts member bookings, by check-in month.
- New nullable columns: `PortalAccess.seenMessages`, `PortalReceipt.photoPath`, `StayBooking.decidedAt`, `TableBooking.decidedAt`, `StayWait.offeredAt`. Answers given before these existed show no message.

## Stage 5: second cardholder, planner, tour and booking emails (2027-01-02)

- **Second cardholder (`/customer/family`):** sees the card, the points balance and its use, in neutral words. Bills being checked and late payments are the main cardholder's own matters and are not named. Staff give and stop the code on the card's page. **Stop** signs the person out but does not change the QR code printed on the card.
- **Visit planner (`/customer/plan`):** the member picks days, people and what they want to do, and sees what each day needs. The plan stays on the phone. It books nothing and promises nothing.
- **Photo tour (`/customer/tour`):** only pictures that the public site already shows.
- **Booking emails:** after staff answer a room or table request, a short email with no amount, points, link or staff reason. Sent only when both `AFHOMES_EMAIL_LIVE` and `AFHOMES_BOOKING_EMAIL_LIVE` are on.
- **Promo Points are not in the app.** The owner keeps them disabled.
- **Turning the second cardholder app on again after an off period:** first end every open family access and session. Records that changed while it was off were not followed.

## Before production
- Owner confirms the texts of the places and services page.
- The picture on the ALM restaurant card (`hotel/teppan-scene-2-ps-1`) has the "Architectural rendering" label in the member app until someone confirms that it is a real photo. The public site uses the same picture without a label.
- Late arrival is decided (doc 10, 2026-12-31): a missed first night counts as used. Tell the hotel desk to leave the suggested number of nights when a guest came late.
- Owner confirms the stage 2 rules above, mainly: members may send receipts, the card QR code comes back after its retirement on 2026-11-26, a bill can be declined before approval, whether a declined bill should give its receipt number back, and whether to keep the red dot for member receipts.
- Owner confirms the stage 3 rules above, mainly: when points are reserved, used and lost; the 24-hour offer; that GSD may make bookings; how members pay the money part; that the money part of a stay that also uses points has no card discount; whether the receipt of a room payment may also be entered as a resort bill (now refused when the number is already used); whether checking in with carried-over points may start the first points year; and the missing `return` row.
- Owner authorizes the additive schema change in `dataconnect-production` and its migration.
- Create the secret `MEMBER_PORTAL_SECRET`, and in the same release add its entry to `apphosting.yaml`: `- variable: MEMBER_PORTAL_SECRET` with `secret: member-portal-secret`. Without the entry the running app never receives the secret, and sign-in, activation and Give App Code answer 503. An entry for a secret that does not exist breaks the rollout, so create the secret first. Losing or changing it makes every PIN and code useless.
- Finance and Administrator need the new permission ticked where a saved role grid exists.
- Test the real `x-forwarded-for` value on App Hosting before relying on per-address limits.
- A native speaker checks the Filipino text.
- `npm run live:sample -- --remove` deletes sample members' app access rows once the live database has them, but not an uploaded picture (`portal/<accessId>/`). Remove such pictures, or the live sample data, before members get codes.
- Legal and the Data Protection Officer review `/privacy`, which now names the member picture, the photos of receipts and the member app sign-in records. Set `PRIVACY_EFFECTIVE_DATE` on the day it is published.
