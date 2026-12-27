# AFHomes Platform — Customer Management Business Rules

> Single source of truth for the **Customer Management** module.
> Sales Network: `docs/business-rules/02-network.md`.
> Accreditation: `docs/business-rules/03-accreditation.md`.
> Organization Management: `docs/business-rules/01-roles.md`.

---

## 1. Document Metadata

- **Module:** Customer Management
- **Version:** 1.0
- **Status:** Approved business rules
- **Type:** Business rules documentation
- **Implementation:** Not included in this document

---

## 2. Purpose and Scope

Customer Management is the central customer identity and information management module.

It maintains the customer master record, supports authorized customer creation (including drafts), preserves customer identity independently of VIP membership, and enforces authorized data access and auditability.

It integrates with other modules without taking responsibility for their separate business processes. Creating a customer record is **not** a completed VIP sale, finalized VIP contract, confirmed payment, activated VIP membership, commissionable sale, or issued VIP card.

---

## 3. Official Terminology

- **Customer Master Record** — persistent identity and registered information of a person.
- **Customer ID** — official unique customer identifier. The Reservation Agreement has no separate number; it carries the VIP Number (doc 06).
- **Draft** — a saved, possibly incomplete customer registration.
- **Submit** — action to validate and finalize a customer registration.
- **Closing Seller** — the IST or OST seller who closed the sale; linked to the VIP Number (owner ruling R5, 2026-11-12).
- **Referrer / VIP Recommender** — the optional seller (IST or OST) who referred the customer. Recorded separately from the closing seller and may be a different person.
- **Acquisition Channel** — how the customer was acquired.
- **VIP Membership** — separate lifecycle from customer identity.

---

## 4. Relationship to Other Modules

- **Organization Management** provides staff accounts, roles, permissions, and access control.
- **Sales Network** provides IST/OST identities, designations, genealogy, and sales associations.
- **VIP Products and Contracts** provide VIP tiers, pricing, and payment schemes.
- **Finance** handles payment verification and collections.
- **VIP Membership** manages membership status and validity.
- **Commissions** handles entitlement and payouts.

Customer Management references existing records in these modules and must not duplicate their registries or invent their rules.

---

## 5. Customer Registration Authority (owner ruling R5 and authority rule, 2026-11-12)

A new customer is registered in three steps:

1. **Start a draft.** A seller (IST or OST) may start a customer draft for their own customer. Office users may also start drafts.
2. **Check and complete.** The office Clerk checks and completes the draft and submits it (sections 9 and 10).
3. **Approve.** The Administrator or the Super Administrator approves the submitted registration. Either may approve a registration they entered themselves; the audit history then shows that the same person entered and approved it (doc 01 §3.7).

| User Type | Start a draft | Complete and submit | Approve |
|---|---|---|---|
| Super Administrator | Yes | Yes | Yes |
| Administrator | Yes | Yes | Yes |
| Clerk (office staff with the customer entry permission) | Yes | Yes | No |
| IST — SVD, SSM, SM | Yes, own customers | No | No |
| OST | Yes, own customers | No | No |

A seller's draft is visible to the office for completion. Apart from starting a draft, a seller may only upload a payment slip photo for their own customer as proof (doc 07); otherwise sellers view only (doc 01 §3.7). Sellers do not prepare contracts: the office Clerk prepares the VIP contract and the Administrator approves it (doc 05 §11). A seller does not gain access to unrelated customers, or to other sellers' customer records, by starting a draft or by being listed as closing seller or referrer.

All registration actions still respect applicable authentication and access permissions.

---

## 6. Customer Master Record

The customer master record represents the person's persistent identity and registered information. It may exist without an active VIP membership. The customer retains identity across changes in VIP status.

Customer identity does not change when a customer buys another VIP product, when a salesperson transfers teams, or when VIP membership expires.

---

## 7. Customer Creation Form

The Customer Creation form supports the following official information groups. Not all fields are mandatory. The form supports both Save as Draft and Submit.

### 7.1 Section A — VIP Information

Fields: VIP Plan, Contract Classification (Standard — S; Non-Standard — N; doc 05 §7 and §10), Payment Scheme.

VIP Plan options (exact identifiers):

| Code | VIP Tier |
|---|---|
| G1 | Gold |
| S1 | Silver |
| B1 | Bronze |

Do not introduce additional tiers without business approval.

Payment Scheme uses the official payment schemes established by VIP Products, Contracts, and Finance business rules. Do not invent payment schemes, terms, down payments, installment schedules, or prices. The selected plan, contract classification and payment scheme are associated with the relevant VIP application or intended purchase, not permanently embedded as immutable customer identity properties.

### 7.2 Section B — Government Identification

Fields: Valid ID; Image of Government ID; ID Number (optional); TIN Number (optional).

Valid ID supports selection/recording of the customer's government identification type using the official company-approved list where defined. Do not invent an unsupported ID list.

Government ID image is sensitive personal information. It must be accessible only to appropriately authorized personnel, not visible in ordinary Sales Network reporting, not exposed through public customer lookup, and handled per privacy and security controls. Uploading an image is not automatic verification of authenticity.

ID Number is explicitly optional. Do not change to mandatory without business approval.

TIN Number is explicitly optional. Do not change to mandatory without business approval.

TIN Number, ID Number, and the Government ID image are sensitive personal information. They must be accessible only to appropriately authorized personnel, never included in downline, public, or otherwise restricted projections, never recorded as values in audit logs (reference the affected operation without reproducing the sensitive value), and handled per privacy and security controls.

### 7.3 Section C — Personal Information

Fields: First Name, Last Name, Middle Name, Suffix, Birth Date, Gender, Citizenship, Civil Status.

Suffix options: Jr., Sr., II, III, IV (a customer without suffix is supported).

Gender options (approved form values): Male, Female.

Civil Status options: Single, Married, Widowed, Separated.

Preserve actual entered name components. Do not require middle name or suffix for every customer unless a separate approved rule requires it. Do not introduce automatic customer-name masking in authorized internal Customer Management records.

Citizenship is collected as inventoried above. Age, where shown, is a derived display computed from Birth Date only; it is never stored as a customer attribute.

#### 7.3.1 Secondary card holder (Gold)

Gold-tier registrations support an optional secondary card holder toggle. This toggle applies to Gold only; do not offer it for Silver or Bronze. When the toggle is on, a full mirror of Personal → Government ID (+ Employment/Business) is captured as the supplementary holder profile. The supplementary holder profile is optional at Submit: First Name and Last Name are required only when the profile has been started; an untouched profile does not block submission. The exact per-field mandatory matrix remains open per §10 and §20; do not invent it as finalized policy.

### 7.4 Section D — Permanent Address

Fields: Permanent Address Line 1, Permanent Address Line 2, Province, City/Municipality, Barangay, Postal Code.

Province, City/Municipality, and Barangay use fixed selectable reference values with dependent selection: Province → City/Municipality → Barangay. Show only matching cities for the selected province and matching barangays for the selected city. Prevent invalid combinations. Do not require manual typing of standard location names when official reference exists.

Postal Code is automatically populated based on selected location when an unambiguous official mapping exists. Where multiple valid postal codes may apply, do not invent one; document the need for appropriate selection or verification. Use authoritative location reference data.

### 7.5 Section E — Contact Information

Fields: Landline, Mobile, Email. Support incomplete contact information in Draft status. Do not invent additional contact fields. Do not assume all contact fields are simultaneously mandatory; validate provided information appropriately during Submit.

### 7.6 Section F — Employment / Business

Fields: Occupation / Business, Office / Business Address, Business / Industry, Employed Position. The accepted Office / Business Address shape is: No./Street, Municipality, Province, Zip Code. Support partial information during Draft. Do not require customers to be formally employed. Do not invent mandatory employer names, income declarations, or employment documents. The form should remain usable for customers whose employment or business circumstances do not apply to every field.

### 7.7 Section G — Customer ID

**Owner ruling (A2, 2026-11-12): keep the Customer ID `YYYY-NNNN`, assigned when the customer application is submitted.** It identifies the person only. It is never the Reservation Agreement, Grant or card number; that is the VIP Number, issued once the signed Reservation Agreement is on file and the qualifying scheduled payment is approved (doc 06). The two identifiers are independent and neither is derived from the other.

The official identifier is the Customer ID. Support two methods: Automatic (system generates the next unique Customer ID in the format `YYYY-NNNN` when the application is submitted) and Manual (the Clerk, the Administrator or the Super Administrator, according to permissions, may manually enter; sellers do not, because sellers view only, doc 01 §3.7).

Validation: every officially established Customer ID must be unique; duplicates prohibited; manual IDs must satisfy official company identifier format. A Customer ID belongs to its customer and does not change when a customer buys another VIP product, when a salesperson transfers teams, or when VIP membership expires.

The Reservation Agreement has no separate RA Number pattern: it uses the VIP Number issued when the agreement and qualifying payment requirements in doc 06 are met, and the Customer ID format above is not reused for it. Do not reuse the IST/OST `AAI`/`AAO` accreditation number format for customers. Do not confuse Customer ID with the VIP Number, VIP Control Number, VIP Contract Number, IST/OST Accreditation Number, or Sales Transaction Number.

**Owner ruling (2026-12-07): a Customer ID may be reused after its record is permanently deleted.** The automatic ID is the highest existing number for the year plus one, so permanently deleting the newest rejected customer frees that number for the next submission. Uniqueness applies to current customers only. The earlier `CUSTOMER_SUBMITTED` audit event keeps the old number in its details, so read audit history together with its date.

Blank drafts must be possible without requiring a finalized Customer ID. Separate technical draft identification from official customer identity. Because the Customer ID is assigned at submission, blank or abandoned drafts never consume a Customer ID sequence number.

### 7.8 Section H — Sales and Recommender Details

Fields: Closing Seller, SVD, SSM, SM, Referrer / VIP Recommender, Recommender Contact, Recommender Email, Acknowledged At.

Sales Network follows SVD → SSM → SM → OST, with OST able to attach directly to eligible SVD/SSM/SM. Do not create imaginary intermediate managers. Use existing Sales Network member records; reflect applicable actual genealogy; do not allow independently selected contradictory upline relationships; use valid existing IST designations.

**Approved rule (owner ruling R5, 2026-11-12): closing seller plus an optional referrer.**

- The **closing seller** (IST or OST) is the seller credited with the sale and is linked to the VIP Number.
- An optional **referrer** (IST or OST) is recorded separately. The referrer may be a different person from the closing seller.
- Each is paid on their own basis (doc 08).
- This replaces the former rule that the Referrer and the VIP Recommender had to be the same OST member and that only an OST could be recorded.

"Referrer" and "VIP Recommender" are two labels for the same field and the same person. Recommended form behavior: one searchable dropdown for the closing seller and one optional searchable dropdown "Referrer / VIP Recommender", both sourced from the existing seller directory. Recommender Contact and Recommender Email are populated from the selected referrer's registered contact information. Do not create duplicate seller accounts merely to represent different labels.

A referrer is optional. When the closing seller acquired the customer without a referral, the customer is registered without a referrer. Do not invent a referrer to complete the form. When a real referral exists, select the actual referrer and associate it.

Acknowledged At is the recorded acknowledgment information. Do not assume a particular timestamp source, actor, or automatic acknowledgment event without supporting business rules.

**Owner follow-up (2026-11-12).** A blank draft may omit the closing seller. Approval requires the actual eligible closing seller, even for a walk-in. If the closing seller is also the referrer, the Clerk records a short reference to an existing dated referral and the approving Administrator or Super Administrator verifies it. The original evidence stays in its existing location. Finding and closing one's own lead without a separate referral earns closing commission only. Keep prior submitted attributions as recorded and refer unclear legacy assignments for review before calculating new commission.

**Owner decision (2026-12-14), referral number.** The Clerk no longer types the referral reference. The Clerk enters the date on the referral form, which cannot be later than today, and the system issues a referral number `RF-YYYY-NNNN` on Submit; the sequence restarts each Manila year. The stored reference reads `RF-2026-0003 · dated 2026-12-01`, and the Clerk writes the number on the paper form. Issued numbers are never reused or renumbered; if the referrer later changes to someone else, the number is dropped and the gap stays. References typed before this change stay as recorded. The approving Administrator or Super Administrator still verifies the referral before approval. IGP sales use the same RF sequence (doc 14).

### 7.9 Section I — Acquisition Channel

Acquisition Channel dropdown options (exact approved labels):

1. CMP
2. DRP
3. GDP
4. Corporate
5. Walk-In
6. Public Servant
7. Referral
8. FB Ads

GDP appeared twice in the original list; include it only once. Do not create duplicates or silently rename or invent additional channels.

Acquisition Channel and Referrer / VIP Recommender are not the same field. The channel describes how the customer was acquired; the referrer identifies the seller who referred the customer, where applicable. Do not create a new Sales Network role from acquisition-channel labels.

### 7.10 Section J — Customer Certification

Two separate certification controls.

Certification 1 — Personal Data Consent, statement: "I certify the information and consent to verification and processing under RA 10173." Provide a checkbox.

Certification 2 — Government ID Receipt, statement: "Valid government ID with specimen signatures received." Provide a separate checkbox.

Both checkboxes are unchecked by default. They must not be automatically checked during data entry or when saving a draft. They represent actual certification, consent, or ID receipt. A government ID receipt acknowledgment must not be recorded as true unless the supporting ID has actually been received. Preserve appropriate records of certification and acknowledgment. Do not infer consent simply from the existence of a customer record.

RA 10173 refers to the Philippine Data Privacy Act of 2012. Document privacy and consent requirements carefully; do not interpret a generic checkbox as automatically satisfying every legal obligation. Preserve the company's need for an appropriate privacy notice, authorized handling, and actual evidence of consent or another lawful basis where applicable. Do not invent detailed legal compliance guarantees.

Not all Customer Creation fields are required. Do not assume both certification fields must be checked for every possible customer workflow. Do not allow false certification. Where certification is applicable to the submission, require valid evidence. Distinguish blank or inapplicable values from a positive certification. If exact mandatory certification conditions are not established by approved policy, document that dependency without fabricating it.

---

## 8. Customer vs. VIP Membership Status

Customer Record and VIP Membership Status are independent.

The customer master record represents the person's persistent identity and registered information. It may exist without an active VIP membership. The customer retains identity across changes in VIP status.

VIP Membership has a separate lifecycle (e.g., No VIP membership yet, Pending, Active, Expired, Cancelled). Do not automatically copy VIP membership status into the customer's primary identity status.

Examples: a newly registered customer with no activated VIP membership retains the customer master record; a person with an existing customer record and pending VIP application remains a customer even if the VIP application does not proceed; an expired or cancelled VIP membership retains the customer master record and customer ID. Do not delete the customer simply because VIP status changes.

---

## 9. Save as Draft

**A customer draft may be saved even when EVERY form field is blank.** This is an explicit approved requirement.

An office user may save a draft without a closing seller, referrer or branch. The actual closing seller and branch are recorded before customer approval. Seller-started drafts remain owned by the starting seller under the existing access rules.

Do not require any field (including Customer name, VIP Plan, Payment Scheme, Mobile, Email, Address, Government ID, ID image, Customer ID, Acquisition Channel, Recommender, Certification checkboxes) in order to save a blank draft.

The users allowed to start a draft in section 5 (office users and sellers, IST or OST) may create a new draft, save an empty draft, save a partially completed draft, reopen a previously saved draft, edit draft information, and save changes repeatedly. The Clerk, the Administrator or the Super Administrator completes missing information and submits once applicable validation requirements are met; sellers do not submit.

Drafts have a clearly identifiable Draft state. A Draft is not automatically a completed customer registration, verified customer identity, finalized VIP application, finalized contract, confirmed sale, Finance-approved payment, or active VIP membership.

Saving a draft must not fail merely because required-for-submission fields have no values. Preserve values actually provided. Do not populate missing personal information with fabricated placeholders (fake mobile numbers, fake emails, artificial birth dates, fictitious ID numbers, dummy addresses, invented recommenders, automatic consent checkmarks). A blank draft remains blank until actual information is supplied.

The system must distinguish and reopen saved drafts, including completely empty drafts. This does not mean it must immediately assign the final official Customer ID to each draft. Separate technical draft identification from official customer identity. Avoid unnecessary consumption of official Customer ID sequences by blank or abandoned drafts unless required by the established official allocator policy.

---

## 10. Submit Registration

Submit is distinct from Save as Draft. When Submit is used:

1. Validate applicable mandatory information.
2. Validate provided field formats.
3. Validate the Customer ID when manually entered.
4. Validate relevant Sales Network references (closing seller and referrer).
5. Check for duplicate Customer IDs.
6. Apply the established customer duplicate-prevention process.
7. Evaluate applicable certification and ID requirements.
8. Return clear validation errors where necessary.
9. Submit the registration only after required conditions pass.

**Not every form field must be completed to submit.** Do not make the entire form mandatory. Fields should be classified as: Required for submission, Optional, Conditionally required, Auto-populated, Derived, System-managed. The business owner approved the complete field inventory but has not explicitly approved an exhaustive per-field mandatory matrix. Do not invent that matrix as finalized policy; document any unresolved required-field criteria as a focused dependency for the later detailed form specification.

If Submit fails validation: preserve the user's entered data, do not discard the draft, explain which applicable requirements remain incomplete or invalid, and do not fabricate information to make the submission pass.

After successful submission: preserve the customer data, record the submitting user and appropriate timestamp, maintain customer identity and registration status, and make the resulting record available according to Customer Management access rules. The submitted registration then waits for approval by the Administrator or the Super Administrator (section 5); the approver and timestamp are recorded. When reviewing a seller-started customer, the Administrator (or the Super Administrator) may approve it, send it back to the Clerk with a reason, or reject it with a reason. Rejecting deletes nothing (owner follow-up ruling, 2026-11-12). **Amendment (owner ruling, 2026-12-04):** after a rejection, the Administrator or the Super Administrator may choose to permanently delete the rejected application at once, to keep the records clean. The record and its ID images are erased; the audit history stays and gains a `CUSTOMER_REJECTED_DELETED` event that holds no personal data. A rejected application with a contract attached is refused. Only a rejected application can be deleted this way; drafts are still discarded by their owner. The actual closing seller is required at approval; a blank draft may omit it. Do not automatically activate a VIP membership merely because customer registration was submitted or approved.

---

## 11. Internal Customer Search

Use role-based and Sales Network-scoped visibility. Do not implement unrestricted global customer search for every Sales Network user.

- **Authorized Staff:** access follows assigned Customer Management module permissions and other applicable administrative restrictions.
- **IST — Personal customers:** SVD, SSM, and SM may view permitted customer information associated with their own direct sales. Allowed: full customer name, mobile/phone, email, own sales details.
- **IST — Downline customers:** IST managers may view authorized downline sales information. Allowed: full customer name, VIP tier, sale amount, sale date, sale status. Restricted in ordinary downline Sales Network views: customer phone numbers, customer email addresses, complete customer profiles, detailed payment records. An IST manager must not obtain unrestricted customer contact information merely because the customer belongs to a downline salesperson.
- **OST — Personal customers:** OST may view permitted customer records associated with their own sales. Allowed: full customer name, mobile/phone, email, own sales information. OST cannot view customers belonging exclusively to other OST members. OST may start a customer draft (section 5) but cannot submit or approve a registration.

Full, unmasked customer names are approved for authorized internal sales views. Do not mask surnames in those views. This does not remove applicable access restrictions on other customer information.

---

## 12. Historical Customer Access After Team Transfers

Sales Network team transfers must not rewrite customer identity.

- An OST member retains permitted access to personally acquired historical customers after moving to another team, including full names, phone numbers, email addresses, and personally recorded sales.
- The previous manager retains authorized historical sales visibility for transactions recorded under that manager's team. Historical sales ownership remains with the original team.
- The new manager may view sales recorded under the new team after the transfer becomes effective. The new manager does not automatically gain access to all historical sales from the member's previous team.
- When an OST becomes IST: preserve personally acquired historical customer access and historical own sales; apply current IST designation permissions for new management responsibilities; restrict downline customer contact information under standard IST downline rules. Do not erase customer relationships simply because IST/OST classification changes.

---

## 13. Customer Search vs. Public VIP Lookup

There is no public VIP lookup (owner ruling R11, 2026-11-12): only authorized staff check customers and cards. Internal search may show complete records only to appropriately authorized users within permitted scope. Internal customer search does not extend to the public website. The public website exposes no customer or card information. Do not expose customer contact information, government ID images, sensitive personal information, or complete customer profiles anywhere on the public website.

**Staff Customer Look Up (owner decision UI21, 2026-11-16).** Inside the staff application only, the Super Administrator, Administrator, Clerk and Finance can look up an active VIP card. Sellers cannot.
- **Search:** at least 2 characters. It is a partial match on the name, Customer ID, VIP Number or email. Only active, unexpired memberships are returned, up to 50.
- **Card shown:** the tier card, the full name, the VIP Number, Valid Until, and the total, weekday and weekend points.
- This does not change the rule above: there is still no public customer or card lookup.

---

## 14. Duplicate Customer Prevention

Customer creation must avoid creating multiple master records for the same real customer when an existing record should be reused.

- Customer ID uniqueness is mandatory.
- Manual Customer IDs must be validated.
- Existing customers should be identified before creating duplicates.
- A customer may have multiple relevant VIP transactions without creating duplicate customer identities.
- Incomplete drafts are not automatically duplicate confirmed customers.
- Historical purchase records must remain associated with the correct customer.

Do not invent a rigid duplicate-matching algorithm based solely on matching names. Do not silently merge different people. Where a potential duplicate cannot be safely determined, require a documented review or resolution approach during future implementation planning. Do not invent additional business approval workflows without authorization.

---

## 15. Customer Record Access and Privacy

Customer information may include personal and sensitive supporting documents. Require appropriate access controls for identity information, birth date, contact details, permanent address, government identification, certification records, and VIP purchase associations.

Enforce access restrictions at the data/API authorization level in future implementation. Frontend visibility alone is insufficient. Distinguish: permission to access Customer Management; permission to create or modify a customer; whether a particular customer or sale falls within the user's allowed scope; permission to access sensitive attached documents. Do not assume Sales Network genealogy automatically grants access to complete customer master records.

Document the need to preserve accurate customer records, prevent unauthorized disclosure, protect ID images and supporting documents, preserve meaningful changes and audit records, and avoid exposing sensitive data in ordinary sales summaries. Do not invent blanket legal retention periods or deletion rules; defer those specifics to approved company privacy and records-management policies.

---

## 16. Audit History

Document appropriate auditability for significant customer operations: customer registration creation, draft creation, draft updates, customer submission, Customer ID assignment, manual Customer ID entry, customer data corrections, recommender selection or change, customer association changes, significant certification updates.

Preserve, where appropriate: acting user, operation, date and time, previous and new values, relevant customer or draft reference. Do not fabricate certification or consent history. Do not treat historical sales or previously issued official identifiers as disposable draft data.

---

## 17. Business Validation Rules

- Sellers (IST or OST) may start a customer draft; the Clerk completes and submits it; the Administrator or the Super Administrator approves it.
- VIP Plan uses G1/S1/B1.
- Payment Scheme references official definitions (do not invent).
- ID Number is optional.
- Province/City/Barangay use dependent reference selections.
- Postal Code derived from location data.
- Acquisition Channel contains the eight unique approved options.
- The closing seller (IST or OST) is linked to the VIP Number; an optional referrer (IST or OST) is recorded separately and may be a different person.
- The referrer is optional.
- Recommender contact/email linked to the selected referrer.
- Certification fields not automatically checked.
- Customer identity independent of VIP membership.
- Duplicate Customer IDs rejected.
- Customer access role-based and Sales Network-scoped.

---

## 18. Acceptance Criteria

Given / When / Then style for core workflows:

1. **Clerk completes and submits customers.** Given a Clerk, when they complete a draft and submit valid applicable information, then the registration is submitted for approval without automatic VIP activation.
2. **Administrator approves customers.** Given a submitted registration, when the Administrator or the Super Administrator approves it, then the customer record becomes official and the audit history records the approver, including when the approver also entered it.
3. **IST seller starts a draft.** Given an IST seller (SVD, SSM or SM), when they start and save a customer draft for their own customer, then the draft is saved and visible to the office for completion.
4. **OST seller starts a draft.** Given an OST seller, when they start and save a customer draft for their own customer, then the draft is saved and visible to the office for completion.
5. **Sellers cannot submit or approve.** Given an IST or OST seller, when they attempt to submit or approve a registration, then the action is denied.
6. **Completely blank draft can be saved.** Given an authorized user with an empty form, when they select Save as Draft, then the draft saves successfully with no invented data.
7. **Partially completed draft can be saved.** Given a partially completed form, when Save as Draft is used, then entered values are preserved and other fields remain incomplete.
8. **Draft can be reopened and edited.** Given a saved draft, when reopened, then it can be edited and resaved.
9. **Submission performs applicable required-field validation.** Given a submission attempt with missing applicable required information, when Submit is used, then validation errors are returned and the draft is preserved.
10. **Optional fields do not automatically block submission.** Given valid applicable required information with optional fields blank, when Submit is used, then submission can succeed.
11. **Customer ID can be generated automatically.** Given a registration without manual ID, when submitted, then the system generates a unique Customer ID per official allocator.
12. **Office users can manually enter a valid Customer ID.** Given a Clerk, the Administrator or the Super Administrator with a valid manual ID, when submitted, then the ID is accepted.
13. **Sellers cannot enter a Customer ID.** Given an IST or OST seller, when they edit a draft, then manual Customer ID entry is not available.
14. **Duplicate Customer IDs are rejected.** Given a manual ID already assigned, when submitted, then submission is rejected and entered data preserved.
15. **VIP Plan uses official G1/S1/B1 values.** Given the form, when selecting VIP Plan, then only G1/S1/B1 are available.
16. **Province, City, Barangay use dependent reference selections.** Given location selection, when Province is selected, then only matching cities are shown and then matching barangays.
17. **Postal Code populated from valid location data.** Given an unambiguous location, when selected, then Postal Code auto-populates.
18. **Acquisition Channel contains eight unique approved options.** Given the dropdown, when opened, then exactly CMP, DRP, GDP, Corporate, Walk-In, Public Servant, Referral, FB Ads are present.
19. **Closing seller and referrer may differ.** Given a closing seller and a different referrer (each IST or OST), when submitted, then both are recorded separately and the closing seller is the one linked to the VIP Number.
20. **Referrer is optional.** Given a closing seller who acquired the customer without a referral, when submitted without a referrer, then submission can succeed.
21. **Recommender contact and email populated from the selected referrer.** Given a referrer selection, when selected, then Recommender Contact and Email reflect that seller's registered info.
22. **Certification fields not automatically checked.** Given a new form, when loaded or drafted, then both certification checkboxes are unchecked.
23. **Government ID number remains optional.** Given a registration without ID Number, when submitted, then submission is not blocked solely by missing ID Number.
24. **Customer identity separate from VIP membership.** Given a customer with no active VIP membership, when viewed, then customer record remains retained.
25. **OST can view authorized own customers.** Given an OST, when searching, then they see permitted own-customer records including contact details.
26. **OST cannot access unrelated customers.** Given an OST, when attempting to view another OST's customers, then access is denied.
27. **IST managers have limited downline customer visibility.** Given an IST manager, when viewing downline sales, then customer contact details are restricted.
28. **Authorized internal sales views display unmasked customer names.** Given an authorized view, when displayed, then full customer names are shown unmasked.
29. **Customer access survives valid team transfers.** Given an OST transfer, when completed, then the OST retains access to personally acquired historical customers and historical sales remain with original team.
30. **Customer submission does not automatically confirm a sale or activate VIP membership.** Given a successful customer submission, when completed, then no sale is confirmed and no VIP membership is activated solely from submission.

---

## 19. Cross-Module Dependencies

- **Organization Management:** staff accounts, roles, permissions, authorized access.
- **Sales Network:** IST/OST identities, designations, genealogy, sales associations, visibility.
- **VIP Products and Contracts:** VIP tiers, pricing, payment schemes.
- **Finance:** payment verification, collections, balances.
- **VIP Membership:** membership status and validity.
- **Commissions:** entitlement and payouts (no new commission policies here).

---

## 20. Deferred Business Decisions

Decided since the original list (2026-11-12):

- **Customer ID format:** decided, `YYYY-NNNN`, assigned at submission (section 7.7).
- **Payment Scheme enumeration:** decided, Spot Cash, Move A, 4-Month Installment, Move B plus Admin-configured schemes (doc 05 §8).
- **Commission percentages and referral payouts:** decided, doc 08 (per-person rates, DSC and DRI).
- **VIP activation requirements:** decided, docs 07 and 09 (Finance-verified full settlement; approval never auto-activates).
- **Retention:** a working ten-year schedule was adopted on 2026-11-22 (doc 12 amendment); nothing is deleted automatically in the prototype.

Still deferred:

- Exact mandatory field matrix for Submit.
- Detailed ID verification standards.
- Mandatory certification conditions for every registration scenario.
- Legally advised customer record retention and deletion periods.
- Detailed duplicate matching formulas.
- Contract cancellation and refund procedures.

---

## 21. Business Validation Rules

See Section 17.

---

## 22. Audit and Privacy

See Section 16.

---

## 23. Customer Search and Access

See Section 11.

---

## 24. Historical Customer Visibility

See Section 12.

---

## 25. Duplicate Prevention

See Section 14.

---

## Completion Report

- **File created/updated:** `docs/business-rules/04-customers.md`
- **Superseded (owner ruling, 2026-11-12):** the original report below listed "Staff/IST allowed, OST not", "RA Number" and "Referrer/VIP Recommender same OST". These are replaced by seller-started drafts (R5), the Customer ID `YYYY-NNNN` for the person only (section 7.7) and closing seller plus optional referrer (R5).
- **Approved rules covered:** Registration by seller-started draft, Clerk completion and Administrator approval; full field inventory; VIP Plan G1/S1/B1 and Contract Classification; optional ID Number; dependent location dropdowns; Customer ID `YYYY-NNNN` auto or manual; closing seller plus optional referrer; eight Acquisition Channels; two certifications; blank draft allowed; separate Submit with applicable validation; customer identity independent of VIP membership; role-based/Sales Network-scoped search; unmasked names in authorized views; historical access after transfers; duplicate prevention; audit/privacy; acceptance criteria.
- **Draft and Submit verification:** Blank drafts allowed; Submit separate with applicable validation; incomplete submission preserves draft.
- **Sales Network reconciliation:** Compatible with IST/OST, SVD/SSM/SM, genealogy, historical customer access, and Roles & Permissions.
- **Outstanding dependencies:** mandatory field matrix, ID verification standards, mandatory certification conditions, legally advised deletion/retention periods, duplicate matching formulas, contract cancellation/refund (see section 20).
- **Validation results:** All approved sections included; no actual contradictions found; no invented business policies.
- **File change summary:** Created `docs/business-rules/04-customers.md` only. No application implementation, database modification, push, merge, or deployment performed.
## Owner rulings amendment (2026-11-12, rounds R4–R5 and authority rule)

These rulings take precedence over earlier text in this document where they differ.

1. **Closing seller plus optional referrer (R5).** The closing seller (IST or OST) is linked to the VIP Number. An optional referrer (IST or OST) is recorded separately and may be a different person. Both are paid on their own basis (doc 08). This replaces the former rule that the Referrer and the VIP Recommender must be the same OST member (section 7.8).
2. **Customer intake (R5).** A seller (IST or OST) may start a customer draft. The office Clerk checks and completes it, and the Administrator or the Super Administrator approves it (section 5). This replaces the former rule that OST could not create customers and that IST could register customers directly.
3. **Authority rule.** The Administrator can do everything in the system and the Super Administrator has no blocks. Both may approve a registration they entered themselves, and the audit history shows that the same person entered and approved. Clerks enter only; sellers view only, except for starting a customer draft (doc 01 §3.7).
4. **Seller visibility (R4).** SVD, SSM and SM see their own and their team's customers, sales and pay, within the field limits of section 11; OST sees only their own.
5. **Forgotten passwords (R5).** Account recovery is covered in doc 01 §6.2.1: a signed-in user may request a self-service password-reset email; an Administrator or Super Administrator may request a reset for another account. No password is generated, shown or stored, except the starting password a creator types for a new seller or staff login (doc 01 amendment 2026-12-06), which the person must change at first sign-in.

## Owner rulings amendment (2026-11-12, follow-ups)

These rulings take precedence over earlier text in this document where they differ. Item numbers 6, 7 and 23 follow the master follow-up list in `docs/implementation/decision-register.md` (that list's item 5 is this document's item 7); the numbers are kept because other documents cite them.

6. **Contracts.** Sellers do not prepare contracts. The office (Clerk) prepares the contract and the Administrator approves it (section 5; doc 05 §11).
7. **Seller payment slip (master follow-up item 5).** A seller may upload a payment slip photo for their own customer. It is proof only and counts only after a Clerk enters the receipt and Finance, an Administrator or the Super Administrator approves it (section 5; doc 07).
23. **Review of a seller-started customer.** The Administrator can approve it, send it back to the Clerk with a reason, or reject it with a reason. Rejecting deletes nothing, but a rejected application may then be permanently deleted by the Administrator or the Super Administrator (owner ruling, 2026-12-04; section 10).

## Owner decision amendment (2026-12-09, permanent customer delete)

The Super Administrator may permanently delete a customer (doc 12 amendment, 2026-12-09; the Testing-mode gate was removed 2026-12-13). The delete removes the customer and every linked contract, sale, receipt and adjustment, commission and clawback, membership, card, Stay Points row and uploaded file. It is allowed even when verified money, an issued VIP Number or a paid commission exists, after the strong warning and typed confirmation. Past reports and payout totals change. A deleted VIP Number is never reissued. This is separate from the safe archive, cancel or void actions.

## Owner rulings amendment (2026-11-16, Approve deal)

This ruling refines section 5 and takes precedence over earlier text in this document where it differs.

24. **Approve deal.** When a customer registration is attached to a submitted contract, the Administrator approves it through one "Approve deal" action on the contract. That action records the separate customer approval event (`CUSTOMER_APPROVED`) before any other step. A registration with no contract is still approved on the customer page. Send back and Reject are unchanged.

## Owner decision amendment (2026-12-27, member portal stage 1)

Status: **built locally; not released.** The collaborator reported the owner's approval on 2026-12-27; the project owner confirms it through the Pull Request. This amendment takes precedence over earlier text in this document only where they differ. Design: `docs/implementation/member-portal/README.md`.

1. **A member may read their own record.** A signed-in member sees only their own card, Stay Points, yearly gifts, resort bills and history in the member app, and may add, change or remove their own picture. They change nothing else.
2. **Never shown.** Tax and government ID numbers, ID images, contact details, staff names, approvals and internal notes.
3. **Still no public lookup.** Section 13 stays: only authorized staff search customers and cards. A failed member sign-in gives one same answer, so the sign-in page cannot be used to test VIP Numbers.
4. **Primary Cardholder only.** Access for a Gold Supplementary Cardholder is not part of stage 1.
5. **Permanent delete** also removes the member app access, its sessions and the member's picture.

## Owner decision amendment (2026-12-27, member portal stage 2)

Status: **built locally; not released.** The collaborator reported the owner's approval on 2026-12-27; the project owner confirms it through the Pull Request. Design: `docs/implementation/member-portal/README.md`, section "Stage 2".

1. A member may also claim points on the screen and send a paper receipt (doc 09 amendment of the same date). They still cannot change any record of ours.
2. A member now also sees the receipt number and the full amount of their own bills. The list of what is never shown stays the same.
