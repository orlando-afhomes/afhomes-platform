# Plano: VIP Card, Stay Points, Hotel, Entrance at Counter

Approved by the owner on 2026-12-27. Phase 1 (rules) is done, not committed. Each later phase starts only on the owner's command. Progress is tracked in [todo.md](todo.md); company papers are listed in [company-requests.md](company-requests.md).

## Utos

Hintayin ang utos ni Dos bago simulan ang Phase 1. Isang phase lang bawat pagkakataon. Huwag mag-commit, mag-push, mag-release o gumalaw ng live database nang walang hiwalay na utos.

## Context

Nagpadala ang company ng VIP package (tatlong Excel workbook, manual at counter rules). Test version pa ito. Gusto ni Dos na gawin ang mga feature nito sa AFHomes system, gamit ang mga desisyong pinili niya noong December 27, 2026. Kapag tapos na, sa system na gagawin ang trabaho ng tatlong workbook.

Lahat ng record ngayon ay sample data (sabi ni Dos), kaya walang phase para sa pagtama ng lumang cards. Ire-refresh lang ang samples.

## Resulta ng review: mga salungatan at solusyon

| # | Nakita sa code o rules | Solusyon sa plano |
|---|---|---|
| 1 | Hindi maitatama ang petsa ng approved na resibo o due date ng final na contract, kaya walang silbi ang Recheck. | Bagong date fix na may approval (Phase 3). Pinili ni Dos. |
| 2 | Kapag binago ang schedule, puwedeng mabura ang lumang late days. | Bibilangin pa rin ang mga ito (Phase 3). Pinili ni Dos. |
| 3 | Sinasabi ng rules 06 §9.3 at 09 §18 na lilipat ang points sa upgrade. | Babaguhin sa Phase 1: naka-hold ang points hanggang sa Upgrade Agreement. |
| 4 | Kinakansela ang lumang card kapag kinumpirma ng Finance ang upgrade, at puwedeng ma-expire ang points nito. | Hindi mag-e-expire ang naka-hold na points (Phase 4). Pinili ni Dos. |
| 5 | Sinasabi ng rule 01 §3.7 na puwedeng i-approve ng Admin ang sarili niyang entry. | Exception para sa VIP actions lang ng planong ito. Hindi magbabago ang approval ng receipts, resort bills, sales at contracts. |
| 6 | Sinasabi ng rule 10 na buong gabi lang ang hati ng points at pera, Finance ang nag-a-approve ng pera, at pagkatapos ng stay kinukuha ang points. | Papalitan sa Phase 1 ayon sa mga desisyon ni Dos. |
| 7 | Kailangan ng Phase 4, 8 at 9 ang companion status, pero sa Phase 10 pa sana ito gagawin. | Gagawin ang status sa Phase 4. Ang mga case at desisyon ay sa Phase 10. |
| 8 | Walang "terminated" na status ang membership, at walang termination rule ang hawak nating Grants. | Hindi io-on ang termination hangga't walang Grant o Terms of Use na nagpapahintulot dito. |
| 9 | Format lang ang laman ng `member-qr.ts`. Walang gumaganang server para sa card QR. | Bagong gawa ang server part sa Phase 4. |
| 10 | "Payout Early" lang ang special permission na maibibigay ngayon sa custom roles. | Idaragdag ang bagong VIP permissions sa `DELEGABLE_OPERATIONS`. |
| 11 | Walang server schedule ang system. | Protected na address at Google schedule sa Phase 7, sa hiwalay na utos. |
| 12 | Hindi binabanggit ng Privacy Policy ang EmailJS o ang pagpapadala ng member emails. | Bagong wording na aaprubahan ni Dos bago mag-email. |

## Mga patakaran sa bawat phase

- Magsisimula ang phase kapag sinabi ni Dos.
- Tapos ang phase kapag pasado ang tests at nasubukan sa browser sa localhost.
- May **on/off switch** sa server ang mga feature na naghihintay ng company paper. Naka-off ang mga ito sa live site. Sundan ang pattern ng `AFHOMES_LEADER_PAYROLL_LIVE` sa `src/server/services/leader-payroll.ts`.
- Dagdag lang ang babaguhin sa database: bagong tables at optional na columns. Walang buburahin.

## Mga phase

| # | Phase | Puwede nang i-live pagkatapos? |
|---|---|---|
| 1 | Isulat ang final rules | Dokumento lang |
| 2 | Card validity at petsa | Oo |
| 3 | Late payment hold at date fix | Oo |
| 4 | Approvals, lost card, card QR, POS card list at upgrade hold | Oo; ang POS list, kapag nasubukan na sa totoong POS |
| 5 | Extra years, points correction, contact change | Oo; ang extra years, kapag may signed notice |
| 6 | POS file upload | Kapag may totoong sample file mula sa POS |
| 7 | Points QR, emails at awtomatikong takbo | Kapag may EmailJS account, server schedule at Privacy Policy update |
| 8 | Hotel stay gamit ang points | Hindi pa: Terms of Use v4 at **tapos na Phase 11** |
| 9 | Entrance desk at companions | Hindi pa: entrance fees at Terms of Use v4 |
| 10 | Maling paggamit ng card | Hindi pa: Terms of Use v4 |
| 11 | Counter slips, daily check at backup | Hindi pa: listahan ng counters at POS setup |
| 12 | Monthly review, statements, reports, complaints | Hindi pa: approved wording |
| 13 | Upgrade points | Hindi pa: approved Upgrade Agreement |
| 14 | Buong test, training at go-live | Sa utos ni Dos |

### Phase 1: Rules
- Lagyan ng dated amendment ang business rules 01, 05, 06, 07, 09, 10, 11 at 12, pati ang `decision-register.md` at `permission-matrix.md`. Isama ang salungatan 1 hanggang 8. Markahan ng "waiting for company document" ang mga hindi pa kumpleto.
- Ilagay ang planong ito sa `docs/tasks/vip-plan.md`, at ang mga phase sa `docs/tasks/todo.md`.
- Isulat ang listahan ng hihinging papel sa company.
- Itala ang mga pagkakaiba ng package at ng platform: simula ng validity, points sa upgrade, bagong card levels, laman ng card QR, at numbering guide (v5.0 sa package, v6.2 sa platform).

### Phase 2: Card validity
- Magsisimula ang valid years sa Card Claim Date. Kapag hindi na-claim sa loob ng isang taon mula sa full payment, awtomatiko itong magsisimula sa petsang iyon. Ngayon, kailangan pang pindutin ng staff.
- Ang huling valid day ay ang araw bago ang anniversary. Itama ang lahat ng paghahambing ng petsa para magamit pa ang card sa huling araw nito.
- Bago ma-claim ang card, "Starts when the card is claimed" ang ipakita sa halip na blangko.
- Sa pag-claim, itala ang version ng Terms of Use na tinanggap ng member at kung nasaan ang pirma niya. Optional ito hanggang dumating ang v4.
- Files: `src/modules/membership/rules.ts` (`computeValidityEnd`), `activate` at `recordCardClaim` sa `src/server/services/membership.ts`, `stay-ledger.ts`, `src/modules/stay-points/engine.ts`, `src/modules/redemption/rules.ts`, `membership-table.tsx`, at sample data sa `src/data/seed/`.

### Phase 3: Late payment hold at date fix
- Bilangin ang late installments at late days mula sa payment schedule at petsa ng approved receipts. Hindi kasama ang reservation fee.
- Kapag **higit sa 3** late payments o **higit sa 90** kabuuang late days, i-hold ang lahat ng yearly gifts at ipakita sa listahan ng Admin.
- Dalawa lang ang puwedeng gawin: **Recheck** pagkatapos ng approved na date fix, o **Confirm loss**. Walang "patawarin" na button. Tuloy ang ibang benefits ng card.
- **Date fix:** itatama ang petsa ng approved na resibo o due date ng final na contract. Kailangan ng dahilan, patunay at approval ng ibang tao. Super Admin lang ang puwedeng gumawa ng dalawa. Mananatili ang lumang petsa sa history.
  - Hindi nito babaguhin ang halaga, ang buwan kung saan binilang ang bayad, o ang commissions.
  - Kapag nagbago ang petsa ng full payment, ipakita muna ang epekto sa card at gifts bago i-approve.
- Kapag walang due date ang isang bayad, huwag itong bilangin at magpakita ng babala sa staff.
- Kapag may confirmed na bagong payment schedule, mananatili ang late days bago ang pagbabago. Ang bagong schedule ay para sa mga susunod na bayad.
- Dito unang gagawin ang `VipServiceRequest` table at ang shared approval check, dahil kailangan ito ng date fix.
- Files: bagong function sa `src/modules/finance/rules.ts` katabi ng `buildScheduleState`, gate sa `computePointsLedger`, `payments.ts`, `contracts.ts`, at tab sa Stay Points.

### Phase 4: Approvals, lost card, card QR, POS card list at upgrade hold
- **Approvals:** gamitin ang check mula Phase 3: **iba ang nag-request at iba ang nag-approve**. Super Admin lang ang puwedeng gumawa ng dalawa, na may written reason. Gamitin din ito ng kasalukuyang waiver.
- **Lost, stolen o damaged card:** ihinto agad ang card. Pagkatapos ng ID check at approval, pareho ang VIP Number pero may bagong issue number. Optional ang resibo ng fee.
- **Card QR:** random code ang laman, walang pangalan o personal na detalye. Hiwalay ang QR ng primary at supplementary holder ng Gold. Kapag pinalitan ang card, hindi na gagana ang lumang QR. Gamitin ang format sa `src/data/contracts/member-qr.ts` at gawin ang server part.
- **Companion status:** active, suspended hanggang isang petsa, o tanggal. Active ang lahat sa simula. Sa Phase 10 lang ito mababago.
- **POS card list:** export ng active cards lamang, para tamang discount ang lumabas sa POS. Laman: QR code, VIP Number, level, discount, pangalan ng holder, companion status at huling valid day. Isama ang birthday kung kailangan lang talaga ng POS.
  - Ihinto ang export kapag may dobleng card o QR.
  - Kailangan ng sariling permission at audit record ang bawat export.
  - Ipakita kung kailan ang huling export. Magbabala kapag may inihintong o pinalitang card pagkatapos nito, dahil gagana pa ang card na iyon sa POS hanggang ma-import ang bagong listahan.
- **Upgrade hold:** sa bawat upgrade, i-hold muna ang lahat ng unused points ng lumang card. Hindi ito magagamit, awtomatikong lilipat, o mag-e-expire habang naka-hold. Palitan nito ang kasalukuyang `carryInPoints` sa `membership.ts`. Ipakita sa staff kung ilan ang naka-hold. Aayusin ang final na points sa Phase 13.
- Palawakin ang `serviceCard`; gamitin muli ang `versionedUpdate` at `transact` sa `src/server/services/common.ts`.

### Phase 5: Extra years, points correction, contact change
- **Extra years:** ilagay ang bilang ng taon at ang signed notice, ipakita ang luma at bagong end date, saka i-approve. Isang beses lang magagamit ang bawat notice sa isang card. Walang dagdag na gift points.
- **Maramihang extra years:** puwedeng pumili ng card levels at isang notice para sa maraming cards. May buong preview at approval bago i-save. Laktawan ang upgraded, cancelled at terminated cards. May listahan ng luma at bagong petsa para sa pagpapadala ng notice.
- **Points correction:** may dahilan at approval. Hindi puwedeng bumaba sa zero ang balance.
- **Bagong mobile o email:** may ID check, approval at history.

### Phase 6: POS file upload
- Mag-upload ng CSV: resibo, petsa, VIP Number, outlet, gross amount at hindi kasamang halaga. May preview bago i-save.
- Hindi kasama sa minimum na gastos ang bahaging binayaran gamit ang points.
- Harangin ang maling row at dobleng resibo, kahit pinalitan ang file name o na-type na ang bill.
- Dadaan pa rin sa kasalukuyang approval ang bawat bill bago mabilang. Manatili ang manual entry.
- Gamitin ang `ResortSpend`, ang duplicate check sa `paper-numbers.ts` at ang approval sa `stay-points.ts`. Walang bagong library.
- Kulang ang resibo at outlet sa sample file ng company, kaya kailangan ang totoong POS export bago gawing final ang columns.

### Phase 7: Points QR, emails at awtomatikong takbo
- **Points QR:** hiwalay para sa weekday at weekend points. Random code ang laman, walang pangalan o balance. Kapag nagpadala ng bago, hindi na gagana ang luma. Makakapag-print ang staff kung hindi dumating ang email.
- **Mga email sa member:**
  - na-release ang yearly points;
  - resibo kapag nagamit ang points (gagamitin mula Phase 8);
  - paalala 60 at 30 days bago matapos ang card at mag-expire ang points.
- **Pagpapadala:** sa server lang tatawag sa EmailJS para hindi makita ang private key. May email log, retry, at limit na isang email bawat segundo. Huwag magpadala ng dobleng email para sa iisang pangyayari.
- **Awtomatikong takbo:** gumawa ng protected na address na tatawagin ng Google schedule para sa reminders at monthly statements. Dapat ligtas ito kahit tumakbo nang dalawang beses. Maglagay ng "Run now" na button para sa may permission. Hiwalay na utos ni Dos ang pag-setup ng schedule sa Firebase.
- **Kailangan mula kay Dos:** EmailJS account at tatlong key na siya mismo ang maglalagay.
- **Presyo:** nakita sa official page ng EmailJS noong December 27, 2026: Personal plan, $9 bawat buwan, 2,000 emails, at 500 KB na attachments. Walang attachments ang free plan. I-check ulit bago magbayad, at bilangin kung kasya ang statements at reminders.
- **Privacy:** dadaan sa EmailJS ang pangalan at email ng member. Patayin ang email history sa bawat template. I-update ang `privacy.ts` at ipaapruba ang wording kay Dos bago magpadala.
- Subukan muna kung tumatanggap ng QR attachment ang direktang tawag. Kung hindi, humingi ng OK bago idagdag ang official na EmailJS package.
- Gamitin ang naka-install nang `qrcode`.

### Phase 8: Hotel stay
- Ilagay sa Settings ang rooms, published prices na may petsa, holidays at cancellation cut-off.
- 1 point = ₱1. Weekend points ang gamit sa Saturday, Sunday at holiday nights. Weekday ang Friday night kung hindi holiday.
- Puwedeng ihalo ang pera, pero walang VIP discount sa perang iyon. Puwede ring piliin ng member ang VIP discount sa halip na points.
- Naka-hold ang points sa booking at kukunin sa check-in. Babalik bilang points ang unused nights, hindi kailanman cash. Mawawala ang points sa no-show o late cancel.
- Kapag nag-extend ng stay, panibagong bayad at panibagong slip.
- Sa unang aktwal na gamit, o 2 taon pagkatapos ma-claim ang card, magsisimula ang yearly gift schedule, alinman ang mauna. Kung wala pang gift, room hold lang muna at walang points na iho-hold.
- Puwede ang designated guest kapag may pahintulot ng member at may photo ID, maliban kung suspended ang companion privileges.
- Ang cashier ang kukuha ng pera. Ipakita sa numbered slip ang babayaran, at i-check ito sa Phase 11. Papalitan nito ang lumang rule na may hiwalay na Finance approval ang bayad.
- Gamitin muli ang `src/modules/redemption/rules.ts`, ang redemption screens, at ang `redemptionPad` at `movement` inputs ng `computePointsLedger`. Bagong tables para sa bookings at points movements.
- Harangin ng database transaction ang dalawang booking na sabay gagamit ng parehong points.
- **Huwag i-on sa live hangga't hindi tapos ang Phase 11.**

### Phase 9: Entrance desk at companions
- I-scan ang card QR, i-check ang ID, itala kung isa o dalawang cardholder ang dumating, itala ang companions, at i-print ang numbered slip. Itala rin ang hindi pinapasok at ang dahilan.
- Markahan, pero huwag harangin, ang pangalawang visit sa parehong araw.
- Re-entry ng overnight guests, same-day void ng supervisor, daily close at ticket check. Hindi na mababago ang saradong araw.
- Regular na fee ang babayaran ng companions kapag suspended ang companion privileges.
- Entrance fees na may petsa sa Settings.
- Hindi kasama ang "Phase 1B gate" dahil para ito sa card levels na hindi pa ibinebenta.

### Phase 10: Maling paggamit ng card
- Gumawa ng case na may petsa, ebidensya, notice at sagot ng member. May 7 araw ang member para sumagot mula sa notice.
- Ipakita ang bilang ng findings sa huling 3 taon at ang susunod na hakbang para sa public na pag-aalok ng discount:
  1. written warning;
  2. suspended ang companion privileges nang 3 months;
  3. suspended nang 1 year;
  4. permanenteng tanggal ang companion privileges.
- Hiwalay na case ang pagpapanggap at sabwatan sa staff. Puwede itong humantong sa termination ng card, na kailangan ng management approval. May **sariling switch** ang termination, at naka-off ito hangga't walang Grant o Terms of Use na nagpapahintulot dito.
- Tao ang laging magdedesisyon. Walang awtomatikong parusa.
- Sa suspension, tuloy ang sariling benefits ng member. Sa termination, hihinto ang card, points at susunod na gifts.
- Kapag may pagbabago, paalalahanan ang staff na mag-export ng bagong POS card list.

### Phase 11: Counter slips, daily check at backup
- VIP Officer ang mag-a-approve at cashier ang kukuha ng bayad. Hindi puwedeng iisang tao. May listahan ng maliliit na outlets na walang VIP Officer.
- May numbered slip kapag hindi kaya ng POS ang approval, at palagi sa hotel front desk. Same-day void lang, ng supervisor.
- Upload ng daily POS VIP lines. Hanapin ang walang approval, cashier na nag-approve sa sarili, dobleng slip, maling halaga, nawawalang slip, at bill na may points at discount.
- Daily check: benta = cash + card + e-wallet + VIP discount at points + ibang approved na bawas. Dapat zero ang difference; may paliwanag at pirma ng accounting kung hindi.
- **Backup kapag walang internet o system:** irehistro ang pre-numbered paper slip pads, kung kanino ibinigay at kailan ibinalik. May screen para i-encode ang paper slips pagkatapos, may markang "encoded later", tunay na oras ng transaksyon, at check laban sa dobleng number. Huwag tumanggap ng points habang walang system dahil hindi makikita ang balance.
- Gamitin muli ang CSV upload ng Phase 6.

### Phase 12: Review, statements, reports at complaints
- Monthly list ng kakaibang gamit ng card: discount na walang entrance record, discount bago pumasok, dalawang counter nang halos sabay, at paulit-ulit na card at cashier. Paalala lang ito; tao ang magdedesisyon.
- Ilagay sa Settings ang limits kung kailan "kakaiba" ang gamit: bilang ng visits, companions, agwat ng oras at pag-uulit. Internal lang ito.
- Monthly statement sa email, gamit ang Phase 7.
- **Points report para sa Finance bawat buwan:** released, nagamit, nag-expire, na-correct, naka-hold at nakansela.
- **Entrance report bawat buwan at taon:** visits, re-entry, companions, libreng entrance, halagang hindi siningil at hindi pinapasok.
- Pagtanggap at pagsubaybay ng complaints ng staff. Hindi kasama ang ₱5,000 reward at public hotline hangga't walang approval ng company.

### Phase 13: Upgrade points
- Kanselahin ang naka-hold na lumang points at ibigay lang ang nakasulat sa approved Upgrade Agreement. Isang beses lang ito maibibigay, may approval.
- Hangga't naka-off ang switch, manatiling naka-hold ang lumang points mula Phase 4. Huwag ilipat ang mga ito.

### Phase 14: Buong test, training at go-live
- Buong test mula bentahan hanggang hotel, entrance at counter gamit ang sample data, pati scanner at printer.
- Patakbuhin ang kaparehong test cards ng company package at ikumpara ang resulta. Ihiwalay ang mga pagkakaibang sinadya ayon sa desisyon ni Dos.
- Maikling gabay at training para sa VIP Officer, cashier, supervisor, accounting at membership office.
- Ilang araw na sabay ang Excel at system. Dapat magtugma o may paliwanag ang lahat bago ihinto ang Excel.
- Ihanda ang database changes at rollback notes, at i-update ang `docs/deployment/deployment-record.md`.
- Sa utos ni Dos: alisin at ibalik ang live samples gamit ang `npm run live:sample` para sumunod sa bagong rules.

## Kasama sa bawat phase
- Bagong permissions sa `src/modules/identity/permissions.ts`, kasama ang `DELEGABLE_OPERATIONS`. Gawin ang VIP Officer, cashier, supervisor at accounting bilang roles sa kasalukuyang Roles screen.
- API at checks sa `src/app/api/v1/` at `src/server/api/schemas.ts`, audit history, at pagdagdag ng bawat bagong table sa Data Cleanup (`src/modules/data-cleanup/map.ts`).
- Screens gamit ang kasalukuyang tables, dialogs at `AppAlert`.

## Hindi kasama
Pagbenta ng apat na bagong card level, physical points cards, customer portal, public card lookup, awtomatikong parusa o reward, at direktang koneksyon sa POS. File export at upload lang ang gamit sa POS.

## Mga kailangan mula sa company
- Terms of Use v4, Upgrade Agreement v1.1 at Annex A, Goodwill Notice, at pinakabagong Grants.
- Replacement fee, entrance fees, room prices at holiday list.
- Listahan ng counters at VIP Officers, at kung aling outlets ang walang VIP Officer.
- Sample na POS export, at ang format ng card list na kayang i-import ng POS.
- Sagot kung kaya ng POS na hingin ang approval ng VIP Officer at basahin ang random na card QR.
- Limits para sa kakaibang gamit ng card.

Kapag iba ang nakasulat sa mga ito, baguhin muna ang plano bago i-on ang feature.

## Verification
- **Unit tests:** claim day at huling araw, February 29, 3 laban sa 4 late payments, 90 laban sa 91 days, late days bago at pagkatapos ng bagong schedule, Friday laban sa Saturday at Sunday, halong points at pera, unang gamit ng points, at bilang ng findings sa loob ng 3 taon.
- **Emulator tests** (`npm run test:emulators`):
  - bawal ang sariling approval, dobleng notice at dobleng resibo mula sa ibang file;
  - hindi binabago ng date fix ang halaga, saradong buwan o commissions;
  - sabay na booking at isang beses na points credit;
  - lumang card QR at points QR, at nakahintong card;
  - active cards lang ang nasa POS card list;
  - naka-hold ang points sa upgrade, hindi lumilipat at hindi nag-e-expire;
  - walang dobleng email kapag tumakbo nang dalawang beses ang schedule;
  - dobleng paper slip number.
- **Bawat phase:** targeted Vitest, `npx tsc --noEmit`, `npm run lint`, `npm run build`, at browser check sa desktop at phone size.
- **EmailJS:** test inbox lang ang padadalhan. Naka-off ang totoong email sa tests.
- Iulat nang hiwalay ang mga dati nang bumabagsak na test.

## Status (2026-12-27)

Phases 1 to 13 are built locally with automated tests; nothing is committed or released. Features waiting for a company paper are off on the live site (switch list in `docs/deployment/deployment-record.md`). Staff guide: `docs/tasks/vip-guide.md`.

Still open, and not doable from the code:
- Company documents, fees, the real POS export and card-list format (`docs/tasks/company-requests.md`).
- EmailJS account and keys, Privacy Policy approval, the Google schedule.
- Scanner and printer test, staff training, the comparison with the company workbooks' test cards, and the Excel parallel run.
- Release, database migration and live sample refresh, each on the owner's command.

## Comparison with the company test package v1.2 (2026-12-27)

The package tests Excel workbooks, so the macros themselves do not apply. The behaviour was compared case by case.

| Package cases | In the system |
|---|---|
| L-21 VIP check (9 expected lines) | Same rules; an automated test reproduces the 9 lines. Officer names are set under VIP Settings. |
| L-27 VIP review signals | Entry, two counters and same cashier signals from imported POS lines and slips. No pair summary table. |
| E-02, E-03 entrance | Weekday and weekend fee; companions get the card's VIP discount; suspended companions pay full. |
| E-05 to E-07 second visit, re-entry, void | Present. Re-entry is a tick, not linked to the first visit number. |
| E-08, E-09 day close | Ticket count and money checked; no signer name fields (the signed-in user is recorded). |
| R-03 confirm entitlement, R-05 duplicates, R-09 goodwill | Contracts hold the entitlement; duplicates are refused by the database; extra years need two people. |
| L-04 duplicate spend file | Each receipt is refused once recorded, whatever the file name. |
| L-05 to L-07 activation | Different on purpose: yearly gifts follow the signed Grant (owner decisions). |
| L-08, L-09, L-11 physical points cards | Not included (plan, "Hindi kasama"). |
| L-10 Friday and weekend nights | Each night takes its own bucket. |
| L-13, L-14 adjustments and upgrade credit | Two-person correction; never below zero; upgrade points once. |
| L-19 void a points slip | Points return automatically when voided. |
| L-20 import POS VIP lines twice | Not refused: each check is kept and compared again. |
| E-11 to E-14, L-26, L-28, X-03 file exchange and archive | Not needed: one database. |
| INS, X-02 printers | Not tested: needs the office PC and printer. |
