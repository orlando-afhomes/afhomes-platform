import type { PortalLanguage } from "./types";

/**
 * Every word a member reads, in English and Filipino. `{0}` marks a value put in later.
 * text.test.ts fails when a language is missing or its places differ. The Filipino still needs a native speaker's check.
 */
export const PORTAL_TEXT = {
  appName: { en: "AFhomes VIP", fil: "AFhomes VIP" },
  loading: { en: "Loading…", fil: "Sandali lang po…" },
  back: { en: "Back", fil: "Balik" },
  menu: { en: "Main menu", fil: "Pangunahing menu" },
  home: { en: "Home", fil: "Home" },
  points: { en: "Points", fil: "Points" },
  card: { en: "Card", fil: "Card" },
  profile: { en: "Profile", fil: "Profile" },
  call: { en: "Call AFhomes", fil: "Tawagan ang AFhomes" },
  callShort: { en: "Call", fil: "Tawag" },
  rendering: { en: "Architectural rendering", fil: "Larawan ng disenyo (rendering)" },

  // Signing in
  welcomeBack: { en: "Welcome back", fil: "Maligayang pagbabalik" },
  signInLead: { en: "Type your VIP Number and your PIN.", fil: "Ilagay ang VIP Number at PIN ninyo." },
  vipNumber: { en: "VIP Number", fil: "VIP Number" },
  vipNumberHint: { en: "The long number on your VIP card.", fil: "Ang mahabang numero sa VIP card ninyo." },
  pin: { en: "PIN", fil: "PIN" },
  pinHint: { en: "The 6 numbers you chose.", fil: "Ang 6 na numerong pinili ninyo." },
  showPin: { en: "Show PIN", fil: "Ipakita ang PIN" },
  hidePin: { en: "Hide PIN", fil: "Itago ang PIN" },
  remember: { en: "Remember my VIP Number on this phone", fil: "Tandaan ang VIP Number ko sa teleponong ito" },
  signIn: { en: "Sign in", fil: "Mag-sign in" },
  haveCode: { en: "I have an activation code", fil: "May activation code ako" },
  forgotTitle: { en: "Forgot your PIN, or it does not work?", fil: "Nakalimutan ang PIN, o ayaw gumana?" },
  forgotText: {
    en: "After 5 wrong tries, sign-in is locked to keep you safe. Please visit the AFhomes office with a valid ID. Our staff will give you a new activation code.",
    fil: "Pagkatapos ng 5 maling subok, naka-lock ang pag-sign in para ligtas kayo. Pumunta po sa opisina ng AFhomes at magdala ng valid ID. Bibigyan kayo ng aming staff ng bagong activation code.",
  },

  // Opening the app the first time
  welcome: { en: "Welcome to AFhomes VIP", fil: "Maligayang pagdating sa AFhomes VIP" },
  activateLead: { en: "Type your VIP Number and the activation code our staff gave you.", fil: "Ilagay ang VIP Number ninyo at ang activation code na ibinigay ng aming staff." },
  step: { en: "Step {0} of {1}", fil: "Hakbang {0} sa {1}" },
  code: { en: "Activation code", fil: "Activation code" },
  codeHint: { en: "8 numbers. Use it within 72 hours.", fil: "8 numero. Gamitin ito sa loob ng 72 oras." },
  next: { en: "Continue", fil: "Magpatuloy" },
  choosePin: { en: "Choose your PIN", fil: "Pumili ng PIN ninyo" },
  choosePinLead: { en: "You will use this PIN each time you sign in. Please do not share it with anyone, even our staff.", fil: "Ito ang PIN na gagamitin ninyo tuwing magsa-sign in. Huwag po itong ibigay kahit kanino, kahit sa staff namin." },
  newPin: { en: "New PIN", fil: "Bagong PIN" },
  againPin: { en: "Type the PIN again", fil: "Ilagay ulit ang PIN" },
  ruleSix: { en: "6 numbers", fil: "6 na numero" },
  ruleSimple: { en: "Not easy to guess, like 111111 or 123456", fil: "Hindi madaling hulaan, tulad ng 111111 o 123456" },
  ruleBirthday: { en: "Not your birthday", fil: "Hindi ang kaarawan ninyo" },
  ruleSame: { en: "Both PINs are the same", fil: "Magkapareho ang dalawang PIN" },
  ruleDone: { en: "Done", fil: "Ayos na" },
  ruleOpen: { en: "Not yet", fil: "Hindi pa" },
  openApp: { en: "Open my app", fil: "Buksan ang app ko" },
  havePin: { en: "I already have a PIN", fil: "May PIN na ako" },
  noCode: { en: "I have no code yet", fil: "Wala pa akong code" },
  way1: { en: "Pay your card in full", fil: "Bayaran nang buo ang card" },
  way1Text: { en: "You get no code while you are still paying.", fil: "Wala pang code habang naghuhulog pa kayo." },
  way2: { en: "We activate your card", fil: "Ia-activate namin ang card ninyo" },
  way2Text: { en: "We do this for you.", fil: "Kami na po ang gagawa nito." },
  way3: { en: "Pick up your card", fil: "Kunin ang card ninyo" },
  way3Text: { en: "Bring a valid ID to the AFhomes office.", fil: "Magdala po ng valid ID sa opisina ng AFhomes." },
  way4: { en: "Get your activation code", fil: "Kunin ang activation code ninyo" },
  way4Text: {
    en: "Our staff check your ID and hand you the code in person. It works once. Use it within 72 hours (3 days).",
    fil: "Titingnan ng aming staff ang ID ninyo at iaabot ang code. Isang beses lang ito gagana. Gamitin ito sa loob ng 72 oras (3 araw).",
  },

  // Problems
  needVip: { en: "Please check your VIP Number. It has numbers and letters, as on your card.", fil: "Pakitingnan po ang VIP Number. May mga numero at letra ito, tulad ng nasa card ninyo." },
  needPin: { en: "Your PIN has 6 numbers.", fil: "May 6 na numero ang PIN ninyo." },
  needCode: { en: "The code has 8 numbers. Please check it again.", fil: "May 8 numero ang code. Tingnan po ulit." },
  pinFormat: { en: "Please use exactly 6 numbers.", fil: "Gumamit po ng eksaktong 6 na numero." },
  pinSimple: { en: "That PIN is easy to guess. Please choose another one.", fil: "Madaling hulaan ang PIN na iyan. Pumili po ng iba." },
  pinWeak: { en: "Please choose another PIN. Do not use your birthday or numbers that are easy to guess.", fil: "Pumili po ng ibang PIN. Huwag gamitin ang kaarawan ninyo o mga numerong madaling hulaan." },
  pinDifferent: { en: "The two PINs are not the same. Please type them again.", fil: "Hindi magkapareho ang dalawang PIN. Ilagay po ulit." },
  signInFailed: {
    en: "We could not sign you in. Please check your VIP Number and PIN. If it still does not work, please visit the AFhomes office with a valid ID.",
    fil: "Hindi kayo na-sign in. Pakitingnan po ang VIP Number at PIN. Kung ayaw pa rin, pumunta po sa opisina ng AFhomes at magdala ng valid ID.",
  },
  codeFailed: {
    en: "We could not open your app with that VIP Number and code. Please check both. If it still does not work, please ask the AFhomes office for a new code.",
    fil: "Hindi mabuksan ang app gamit ang VIP Number at code na iyan. Pakitingnan po ang dalawa. Kung ayaw pa rin, humingi po ng bagong code sa opisina ng AFhomes.",
  },
  maybeOpen: {
    en: "Your app may already be open. Please sign in with the PIN you just chose. If that does not work, try again here or call AFhomes.",
    fil: "Baka bukas na po ang app ninyo. Mag-sign in po gamit ang PIN na kapipili lang ninyo. Kung ayaw gumana, subukan ulit dito o tawagan ang AFhomes.",
  },
  tooMany: { en: "Too many tries. Please wait a while, or call AFhomes.", fil: "Masyado nang maraming subok. Maghintay po muna, o tawagan ang AFhomes." },
  robotFailed: { en: "The robot check did not finish. Please try again.", fil: "Hindi natapos ang robot check. Subukan po ulit." },
  robotWait: { en: "Please finish the robot check first.", fil: "Tapusin po muna ang robot check." },
  robotLabel: { en: "Robot check", fil: "Robot check" },
  robotDown: { en: "The robot check is not available right now. Please try again later.", fil: "Hindi magamit ang robot check ngayon. Subukan po ulit mamaya." },
  noInternet: { en: "There is no internet connection. Please check it and try again.", fil: "Walang internet. Pakitingnan po ang koneksyon at subukan ulit." },
  serverError: { en: "Something went wrong on our side. Please try again.", fil: "May problema po sa aming sistema. Subukan po ulit." },
  signedOut: { en: "You were signed out. Please sign in again.", fil: "Na-sign out na kayo. Mag-sign in po ulit." },

  // Card states
  holdTitle: { en: "Your card is on hold", fil: "Naka-hold ang card ninyo" },
  holdText: { en: "You can look at your records, but the card cannot be used right now. Please call us so we can fix it together.", fil: "Makikita ninyo ang mga record ninyo, pero hindi magagamit ang card ngayon. Tawagan po kami para maayos natin." },
  suspendedTitle: { en: "Your card is suspended", fil: "Suspendido ang card ninyo" },
  suspendedText: { en: "You can look at your records, but the card cannot be used right now. Please call us.", fil: "Makikita ninyo ang mga record ninyo, pero hindi magagamit ang card ngayon. Tawagan po kami." },
  expiredTitle: { en: "Your card has expired", fil: "Expired na ang card ninyo" },
  expiredText: { en: "You can look at your records, but the card and its points cannot be used. Please call us if you have questions.", fil: "Makikita ninyo ang mga record ninyo, pero hindi magagamit ang card at ang points nito. Tawagan po kami kung may tanong kayo." },
  stateActive: { en: "Active", fil: "Aktibo" },
  stateHold: { en: "On hold", fil: "Naka-hold" },
  stateSuspended: { en: "Suspended", fil: "Suspendido" },
  stateExpired: { en: "Expired", fil: "Expired" },

  // Home
  morning: { en: "Good morning, {0}", fil: "Magandang umaga, {0}" },
  afternoon: { en: "Good afternoon, {0}", fil: "Magandang hapon, {0}" },
  evening: { en: "Good evening, {0}", fil: "Magandang gabi, {0}" },
  member: { en: "{0} VIP member", fil: "{0} VIP member" },
  memberSince: { en: "{0} VIP member since {1}", fil: "{0} VIP member mula {1}" },
  showCard: { en: "Show my card", fil: "Ipakita ang card ko" },
  youHave: { en: "You have", fil: "Mayroon kayong" },
  onRecord: { en: "On your record", fil: "Nasa record ninyo" },
  weekday: { en: "Weekday points", fil: "Weekday points" },
  weekdayDays: { en: "Sunday to Thursday", fil: "Linggo hanggang Huwebes" },
  weekend: { en: "Weekend points", fil: "Weekend points" },
  weekendDays: { en: "Friday, Saturday and holidays", fil: "Biyernes, Sabado at mga holiday" },
  latestPoints: { en: "Latest points", fil: "Pinakabagong points" },
  latestPurchases: { en: "Latest purchases", fil: "Mga huling nabili" },
  seeHistory: { en: "See my points history", fil: "Tingnan ang kasaysayan ng points" },
  seePurchases: { en: "See all my purchases", fil: "Tingnan ang lahat ng nabili ko" },
  seeYears: { en: "See my points each year", fil: "Tingnan ang points bawat taon" },
  haveQuestion: { en: "Do you have a question?", fil: "May tanong po ba kayo?" },
  officeHelps: { en: "Our staff at the AFhomes office are happy to help you.", fil: "Masaya pong tutulong ang aming staff sa opisina ng AFhomes." },

  // Points
  myPoints: { en: "My points", fil: "Points ko" },
  noPointsYet: { en: "Your first points are not here yet", fil: "Wala pa ang unang points ninyo" },
  firstAbout: { en: "They come about {0}, once your counted spending for that gift year reaches the goal.", fil: "Darating ang mga ito bandang {0}, kapag naabot ng nabilang na gastos ninyo ang kailangan para sa taon na iyon." },
  firstOn: { en: "They come on {0}, once your counted spending for that gift year reaches the goal.", fil: "Darating ang mga ito sa {0}, kapag naabot ng nabilang na gastos ninyo ang kailangan para sa taon na iyon." },
  firstAboutPlain: { en: "They come about {0}.", fil: "Darating ang mga ito bandang {0}." },
  firstOnPlain: { en: "They come on {0}.", fil: "Darating ang mga ito sa {0}." },
  firstUnknown: { en: "You will see them here when they arrive.", fil: "Makikita ninyo rito kapag dumating na ang mga ito." },
  pointsUnavailable: { en: "Please call us about your points", fil: "Tawagan po kami tungkol sa points ninyo" },
  pointsUnavailableText: { en: "We cannot show them here yet. Our staff can check them for you.", fil: "Hindi pa namin maipakita ang mga ito rito. Matitingnan po ito ng aming staff para sa inyo." },
  pointsHelp: { en: "Do you want to ask about your points? Our staff at the AFhomes office can help you.", fil: "May itatanong po ba kayo tungkol sa points ninyo? Matutulungan kayo ng aming staff sa opisina ng AFhomes." },

  // This year's gift
  thisYear: { en: "This year", fil: "Ngayong taon" },
  yearRange: { en: "Year {0}: {1} to {2}", fil: "Ika-{0} taon: {1} hanggang {2}" },
  countedOf: { en: "{0} of {1}", fil: "{0} sa {1}" },
  countedSoFar: { en: "Counted so far", fil: "Nabilang na" },
  beingChecked: { en: "Being checked", fil: "Sinusuri pa" },
  goal: { en: "Goal", fil: "Kailangang gastusin" },
  spendMore: { en: "Spend {0} more by {1} to get {2} points.", fil: "Gumastos pa ng {0} hanggang {1} para makuha ang {2} points." },
  enoughChecking: { en: "You have spent enough. We are checking your bills.", fil: "Sapat na ang nagastos ninyo. Sinusuri na namin ang mga bill." },
  giftHere: { en: "You already received this year's {0} points.", fil: "Natanggap na ninyo ang {0} points para sa taon na ito." },
  goalReached: { en: "You reached this year's goal!", fil: "Naabot na ninyo ang kailangan ngayong taon!" },
  arriveAbout: { en: "{0} points come about {1}.", fil: "Darating ang {0} points bandang {1}." },
  arriveOn: { en: "{0} points come on {1}.", fil: "Darating ang {0} points sa {1}." },
  noYear: { en: "No gift year is running today. Please call us if you have a question.", fil: "Walang tumatakbong taon ng points ngayon. Tawagan po kami kung may tanong kayo." },
  progressLabel: { en: "Counted {0} of {1}. Being checked: {2}.", fil: "Nabilang na ang {0} sa {1}. Sinusuri pa: {2}." },

  // Years
  years: { en: "Points each year", fil: "Points bawat taon" },
  yearsLead: { en: "Each year has its own spending goal. When the counted bills reach it, that year's points come to you.", fil: "May sariling kailangang gastusin ang bawat taon. Kapag naabot ito ng mga nabilang na bill, darating ang points para sa taong iyon." },
  year: { en: "Year {0}", fil: "Ika-{0} taon" },
  period: { en: "{0} to {1}", fil: "{0} hanggang {1}" },
  moreYears: { en: "Show the later years", fil: "Ipakita ang mga susunod na taon" },
  giftReceived: { en: "Received", fil: "Natanggap" },
  giftCurrent: { en: "This year", fil: "Ngayong taon" },
  giftChecking: { en: "Being checked", fil: "Sinusuri pa" },
  giftHold: { en: "Waiting, card on hold", fil: "Naghihintay, naka-hold ang card" },
  giftLater: { en: "Later", fil: "Sa mga susunod" },
  giftMissed: { en: "Not received", fil: "Hindi natanggap" },
  giftMissedText: { en: "The counted bills did not reach the goal. If a bill is missing, please call us.", fil: "Hindi umabot sa kailangan ang mga nabilang na bill. Kung may kulang na bill, tawagan po kami." },
  giftSuspended: { en: "Waiting, card suspended", fil: "Naghihintay, suspendido ang card" },
  giftEnded: { en: "Card expired", fil: "Expired na ang card" },
  arrivedOn: { en: "Arrived on {0}", fil: "Dumating noong {0}" },
  aboutDate: { en: "About {0}", fil: "Bandang {0}" },
  onDate: { en: "On {0}", fil: "Sa {0}" },
  expected: { en: "Expected", fil: "Inaasahan" },
  pointsWord: { en: "points", fil: "points" },
  pointsCount: { en: "{0} points", fil: "{0} points" },
  split: { en: "{0} weekday, {1} weekend", fil: "{0} weekday, {1} weekend" },
  noYears: { en: "There is no list to show yet. Please call us and we will check it for you.", fil: "Wala pang listahang maipapakita. Tawagan po kami at titingnan namin para sa inyo." },

  // History and purchases
  history: { en: "Points history", fil: "Kasaysayan ng points" },
  historyLead: { en: "Every time your points changed, newest first.", fil: "Bawat pagbabago sa points ninyo, pinakabago ang una." },
  noHistory: { en: "Nothing yet. Your first points will show here.", fil: "Wala pa. Dito lalabas ang una ninyong points." },
  noHistoryPlain: { en: "No points recorded.", fil: "Walang naitalang points." },
  eventReceived: { en: "You received points", fil: "Nakatanggap kayo ng points" },
  eventReceivedYear: { en: "You received points for year {0}", fil: "Nakatanggap kayo ng points para sa ika-{0} taon" },
  eventCarried: { en: "Points carried over to this card", fil: "Points na inilipat sa card na ito" },
  eventTransferred: { en: "Points moved in a transfer", fil: "Points na nailipat sa transfer" },
  eventExpired: { en: "Card expired", fil: "Expired na ang card" },
  purchases: { en: "My purchases", fil: "Mga nabili ko" },
  purchasesLead: { en: "Bills recorded with your card. The amount shown is the part that can count toward your yearly goal.", fil: "Mga bill na naitala sa card ninyo. Ang halagang ito ang bahaging puwedeng mabilang para sa taon ninyo." },
  noPurchases: { en: "No purchases yet. Show your card each time you pay.", fil: "Wala pang nabili. Ipakita ang card ninyo tuwing magbabayad." },
  noPurchasesPlain: { en: "No purchases yet.", fil: "Wala pang nabili." },
  counted: { en: "Counted", fil: "Nabilang" },
  notCounted: { en: "Not counted", fil: "Hindi nabilang" },
  refunded: { en: "Refunded: {0}", fil: "Naibalik na bayad: {0}" },
  missingBill: { en: "Is a bill missing? Please keep the receipt and call us.", fil: "May kulang po bang bill? Itago ang resibo at tawagan kami." },

  // Card
  myCard: { en: "My card", fil: "Card ko" },
  cardKind: { en: "VIP Privilege Card", fil: "VIP Privilege Card" },
  // The card no longer works on this date itself, so the words must not read as "including this day".
  expires: { en: "Expires on", fil: "Mag-e-expire sa" },
  expiresOn: { en: "Expires on {0}", fil: "Mag-e-expire sa {0}" },
  expired: { en: "Expired on", fil: "Nag-expire noong" },
  expiredOn: { en: "Expired on {0}", fil: "Nag-expire noong {0}" },
  status: { en: "Status", fil: "Kalagayan" },
  // Not "Activated": after a transfer this is the date the card became this member's.
  activated: { en: "Member since", fil: "Member mula noong" },
  pickedUp: { en: "Card picked up", fil: "Nakuha ang card noong" },
  notRecorded: { en: "Not recorded yet", fil: "Hindi pa naitatala" },
  atCounter: { en: "At the counter", fil: "Sa counter" },
  counter1: { en: "Bring your real VIP card and a valid ID.", fil: "Dalhin ang mismong VIP card ninyo at isang valid ID." },
  counter2: { en: "Show both to our staff before you pay.", fil: "Ipakita ang dalawa sa aming staff bago magbayad." },
  counter3: { en: "Keep your receipt.", fil: "Itago ang resibo ninyo." },
  counterNote: { en: "This screen is only for you to look at. It does not replace your card.", fil: "Para makita lang ninyo ang screen na ito. Hindi ito kapalit ng card ninyo." },
  counterStopped: { en: "Please call us before you use your card.", fil: "Tawagan po muna kami bago gamitin ang card ninyo." },

  // Profile
  myProfile: { en: "My profile", fil: "Profile ko" },
  name: { en: "Name", fil: "Pangalan" },
  myDetails: { en: "My details", fil: "Mga detalye ko" },
  nameChange: { en: "To change your name or birthday, please visit the AFhomes office with your ID.", fil: "Para palitan ang pangalan o kaarawan, pumunta po sa opisina ng AFhomes at dalhin ang ID ninyo." },
  language: { en: "Language", fil: "Wika" },
  textSize: { en: "Text size", fil: "Laki ng letra" },
  sizeNormal: { en: "Normal", fil: "Karaniwan" },
  sizeLarge: { en: "Large", fil: "Malaki" },
  sizeExtra: { en: "Extra large", fil: "Pinakamalaki" },
  appOpened: { en: "App last opened with a code", fil: "Huling binuksan ang app gamit ang code" },
  appOpenedNote: { en: "If this was not you, please call us right away.", fil: "Kung hindi kayo ito, tawagan po kami agad." },
  signOut: { en: "Sign out", fil: "Mag-sign out" },
  signOutNote: { en: "Sign out when you use another person's phone.", fil: "Mag-sign out po kung gumagamit kayo ng telepono ng iba." },

  // Picture
  addPicture: { en: "Add my picture", fil: "Ilagay ang larawan ko" },
  changePicture: { en: "Change my picture", fil: "Palitan ang larawan ko" },
  myPicture: { en: "My picture", fil: "Larawan ko" },
  pictureWhy: { en: "Choose a clear picture of your face. Only you see it in this app.", fil: "Pumili ng malinaw na larawan ng mukha ninyo. Kayo lang ang makakakita nito sa app na ito." },
  choosePicture: { en: "Choose a picture", fil: "Pumili ng larawan" },
  otherPicture: { en: "Choose another picture", fil: "Pumili ng ibang larawan" },
  movePicture: { en: "Move your picture", fil: "Ayusin ang larawan ninyo" },
  movePictureText: { en: "Drag the picture until your face is inside the circle.", fil: "Galawin ang larawan hanggang nasa loob ng bilog ang mukha ninyo." },
  cropLabel: { en: "Your picture. Use the arrow keys to move it.", fil: "Larawan ninyo. Gamitin ang mga arrow key para galawin." },
  smaller: { en: "Smaller", fil: "Paliitin" },
  bigger: { en: "Bigger", fil: "Palakihin" },
  pictureSize: { en: "Picture size", fil: "Laki ng larawan" },
  usePicture: { en: "Use this picture", fil: "Gamitin ang larawang ito" },
  removePicture: { en: "Remove my picture", fil: "Alisin ang larawan ko" },
  notNow: { en: "Not now", fil: "Hindi muna" },
  pictureSaved: { en: "Your picture is saved.", fil: "Na-save na ang larawan ninyo." },
  pictureRemoved: { en: "Your picture was removed.", fil: "Naalis na ang larawan ninyo." },
  pictureType: { en: "Please choose a picture: JPG, PNG or WebP.", fil: "Pumili po ng larawan: JPG, PNG o WebP." },
  pictureBig: { en: "That picture is too large. Please choose a smaller one.", fil: "Masyadong malaki ang larawang iyan. Pumili po ng mas maliit." },
  pictureBroken: { en: "We could not open that picture. Please try another one.", fil: "Hindi namin mabuksan ang larawang iyan. Subukan po ang iba." },

  // Connection and wrong addresses
  noPage: { en: "Page not found", fil: "Hindi makita ang page" },
  noPageText: { en: "This address does not exist. Your card and points are safe.", fil: "Walang ganitong address. Ligtas po ang card at points ninyo." },
  goHome: { en: "Go to Home", fil: "Pumunta sa Home" },
  offline: { en: "No internet connection. What you see here may be old.", fil: "Walang internet. Maaaring luma na ang nakikita ninyo rito." },
  tryAgain: { en: "Try again", fil: "Subukan ulit" },
} satisfies Record<string, Record<PortalLanguage, string>>;

export type PortalTextKey = keyof typeof PORTAL_TEXT;
export type PortalTranslate = (key: PortalTextKey, ...values: (string | number)[]) => string;

/** Puts the values into the `{0}` places of one text. */
export function fillText(text: string, values: readonly (string | number)[]): string {
  return text.replace(/\{(\d)\}/g, (_, place: string) => String(values[Number(place)] ?? ""));
}

export function portalTranslate(language: PortalLanguage): PortalTranslate {
  return (key, ...values) => fillText(PORTAL_TEXT[key][language], values);
}

/** Only the words one browser component needs, so the whole dictionary never goes to the phone. */
export function pickText<K extends PortalTextKey>(language: PortalLanguage, keys: readonly K[]): Record<K, string> {
  return Object.fromEntries(keys.map((key) => [key, PORTAL_TEXT[key][language]])) as Record<K, string>;
}

const LOCALE: Record<PortalLanguage, string> = { en: "en-PH", fil: "fil-PH" };

/** A date-only value in words, for example "January 5, 2027" or "Enero 5, 2027". */
export function portalDate(language: PortalLanguage, date: string, part: "day" | "month" = "day"): string {
  const [year, month, day] = date.split("-").map(Number);
  // Intl orders the Filipino month and year differently between versions, so only the month name comes from it.
  const name = new Intl.DateTimeFormat(LOCALE[language], { month: "long", timeZone: "UTC" }).format(Date.UTC(year, month - 1, 1));
  return part === "month" ? `${name} ${year}` : `${name} ${day}, ${year}`;
}

const NUMBER = new Intl.NumberFormat("en-PH");
export const portalNumber = (value: number) => NUMBER.format(value);
