# Daily follow-up work

Built 2027-01-02. It adds lists, notes, downloads and warnings to screens that already existed. It changes no business rule.

## Collections
- **Due soon:** an unpaid amount due from today through the next 7 days. A contract can be due soon and overdue.
- **Follow-up notes:** date, result, note and next call date. Notes are never changed or deleted. **Follow-Up Call Due** lists contracts whose next call date has come. A contract that is fully paid is never in it.
- **Prepare Download** loads the whole filtered list, then **Download List** makes the file.

## Payouts and refunds
- **Payout list file:** one line per seller with commission, payback, net and what is still to pay. A list that is not approved shows nothing to pay and says so. The file has no bank details, phone or email.
- **Refund Paid:** for a payback that was already collected when a stopped sale was restored. The server always uses the full amount. It refuses when:
  - the sale is stopped again; or
  - the payback was to come out of a payout that has not reached the seller.
- **Undo Refund Paid:** Administrator or Super Administrator, with a reason. Both records stay in the history.

## Customers and contracts
- **Possible duplicate:** same mobile, email or ID, or the same name and birth date. Never the name alone. It warns on submit and on approval, and the person may continue.
- **Payment slip to enter:** a customer sent a slip and no receipt was entered after it. One new receipt clears every earlier slip of that customer. A slip older than 90 days is not counted.
- **Awaiting signed agreement:** approved contracts with no signed agreement, oldest first.
- **Grant:** printing stops only when the citizenship on record is clearly not Filipino. When it is blank or dual, the screen warns and lets the person continue.

## Sellers, cards and reports
- **Accreditation:** filters for renewals due and expired, and one renewal window used everywhere.
- **Cards ending in 60 days** on the card list.
- **Property payments** have their own table. Payments Received still counts VIP receipts only.

## Old records
- A batch is typed, submitted, then approved by an Administrator who typed nothing in it.
- Old numbers are kept and never given out again. Old sales make no commission and no payout.
- A receipt in a closed month is refused.
- Each record is saved on its own. One that fails shows its reason and can be tried again; nothing is saved twice.
- An old card gets the points that are left of its gift years.
