# VIP counter and hotel: short staff guide

Where each job is done. Screens show only what your account may do.

## Membership office
- **Membership → Memberships:** card pickup, card and QR, lost card, transfer, extra years, change contact, upgrade points.
- **Membership → VIP Requests:** a second person approves extra years, points corrections, contact changes and upgrade points.
- **Membership → Messages:** points QR, release and expiry messages, statements. The list shows what was sent.
- **Membership → VIP Reports:** points report, entrance report, unusual use to check, complaints.
- **Membership → VIP Settings:** room prices, holidays, cancellation cut-off, entrance fees, counters, limits. Set these first.

## Hotel front desk
- **Stay Points → Hotel Stays:** New Booking holds the points. Check In (after the photo ID) uses them. Check Out returns unused nights as points, never cash. Cancel late or No Show loses them.
- Print the slip and have the cashier collect the cash shown.

## Entrance
- **Membership → Entrance → Record Visit** (every guest): scan or search the card, or choose No Card. Check the ID. A good card and ID: count the people and record. Anything else becomes a saved refusal; **Refuse Entry** also covers a good card.
- **Ticket window:** open the visit and press **Mark Paid** (Cash, Card or E-wallet). Needs Counter payment. The person who recorded the visit cannot mark it paid, except a Super Administrator.
- **Supervisor:** voids same-day mistakes, corrects a payment, and presses **Close Day**. Type only the cash in the drawer; a difference or an unpaid guest needs a note.

## Counters
- **VIP Officer:** New Slip (approval), VIP discount or Stay Points. Points are taken at once; voiding the slip returns them. Handles no cash.
- **Cashier:** Collect Payment on the slip. Cannot collect a slip they approved.
- **Supervisor:** void on the same day, register and receive back paper pads, encode paper slips after an outage. Do not accept points while the system is down.
- **Accounting:** Check POS Lines, then Daily Check. Not as the cashier or officer of that day.

## Stay Points bills
- **Stay Points → Pending Bills → Upload POS File:** columns `receipt_no, date, vip_number, outlet, gross_amount, excluded_amount, points_amount, holder`. Preview, then save. Each bill still needs approval.

## Card misuse
- **Membership → Card Misuse:** open the case, record the answer (7 days), then decide. A person always decides.

## Roles to create on the Roles screen
| Role | Permissions |
|---|---|
| VIP Officer | Membership module; Counter approval; Record Scope: All sales |
| Cashier | Membership module; Counter payment; Record Scope: All sales, if this cashier also makes slips |
| Supervisor | Membership module; Entrance supervisor, Counter supervisor; Record Scope: All sales |
| Accounting | Membership module; Daily counter check, VIP reports |

Without the record scope **All sales**, the list of cards is empty.

## Added on 2027-01-02
- **Scan Card** is on New Slip, hotel New Booking and the entrance form. It finds the card; still check the ID.
- **Paper slips after an outage:** type the slip's own number and its real day and time. The system refuses a day on which the card was not valid or belonged to someone else.
- **Paper entrance visits** are saved as Waiting For Payment. Another person marks them paid.
- **Ready roles:** on the Roles screen, choose a VIP template (VIP Officer, Cashier, Supervisor, Accounting) instead of ticking each box.
- **Second cardholder of a Gold card:** give their own app code on the card's page after checking their own ID.
