import { buildIssuedNumberReservations } from "@/modules/identity/issued-number-reservations";
import { dbWrite, listAll } from "@/server/db";

const STAGING_PROJECT = "afhomes-staging";
const LOCAL_PROJECT = "demo-afhomes";
const STAGING = process.argv.includes("--staging");
const APPLY = process.argv.includes("--apply");
const CONFIRM = process.argv.find((argument) => argument.startsWith("--confirm="))?.slice("--confirm=".length);
const PROJECT = process.env.FIREBASE_PROJECT_ID;

function assertTarget() {
  if (STAGING) {
    if (PROJECT !== STAGING_PROJECT || process.env.STAGING_PROJECT_ID !== STAGING_PROJECT) {
      throw new Error("Staging reservation backfill requires the approved staging project.");
    }
    if (process.env.DATA_CONNECT_LOCATION !== "asia-east1" || process.env.DATA_CONNECT_SERVICE_ID !== "afhomes") {
      throw new Error("Staging reservation backfill requires the approved SQL Connect service.");
    }
    if (process.env.DATA_CONNECT_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST) {
      throw new Error("Staging reservation backfill cannot use an emulator.");
    }
  } else if (PROJECT !== LOCAL_PROJECT || !/^(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(process.env.DATA_CONNECT_EMULATOR_HOST ?? "")) {
    throw new Error("Local reservation backfill requires the demo-afhomes Data Connect emulator on this computer.");
  }
  if (APPLY && CONFIRM !== PROJECT) throw new Error(`Applying reservations requires --confirm=${PROJECT}.`);
}

assertTarget();

const [contracts, numberRows, members, saved] = await Promise.all([
  listAll<{ vipNumber: string | null }>("contracts", "vipNumber"),
  listAll<{ aaNumber: string }>("accreditationNumbers", "aaNumber"),
  listAll<{ aaNumber: string | null }>("members", "aaNumber"),
  listAll<{ numberType: "AA" | "VIP"; number: string; month: string; sequence: number }>(
    "issuedNumberReservations", "numberType number month sequence",
  ),
]);

const reservations = buildIssuedNumberReservations(
  [...numberRows.map((row) => row.aaNumber), ...members.map((member) => member.aaNumber).filter((number): number is string => Boolean(number))],
  contracts.map((contract) => contract.vipNumber).filter((number): number is string => Boolean(number)),
);
const existingByNumber = new Map(saved.map((reservation) => [`${reservation.numberType}:${reservation.number}`, reservation]));
for (const existing of saved) {
  const sameSlot = saved.find((reservation) => reservation.numberType === existing.numberType
    && reservation.month === existing.month && reservation.sequence === existing.sequence && reservation.number !== existing.number);
  if (sameSlot) throw new Error("Existing reservations contain a duplicate sequence slot.");
}
const missing = reservations.filter((reservation) => {
  const existing = existingByNumber.get(`${reservation.numberType}:${reservation.number}`);
  if (existing && (existing.month !== reservation.month || existing.sequence !== reservation.sequence)) {
    throw new Error("An existing number reservation conflicts with its issued number.");
  }
  return !existing;
});

if (!APPLY) {
  console.log(JSON.stringify({ mode: "dry-run", project: PROJECT, issuedNumbers: reservations.length, alreadyReserved: reservations.length - missing.length, additions: missing.length }));
  process.exit(0);
}

for (const reservation of missing) {
  await dbWrite(
    "mutation($d: IssuedNumberReservation_Data!) { issuedNumberReservation_insert(data: $d) }",
    { d: reservation },
  );
}

const verified = await listAll<{ numberType: "AA" | "VIP"; number: string; month: string; sequence: number }>(
  "issuedNumberReservations", "numberType number month sequence",
);
const verifiedByNumber = new Map(verified.map((reservation) => [`${reservation.numberType}:${reservation.number}`, reservation]));
for (const reservation of reservations) {
  const savedReservation = verifiedByNumber.get(`${reservation.numberType}:${reservation.number}`);
  if (!savedReservation || savedReservation.month !== reservation.month || savedReservation.sequence !== reservation.sequence) {
    throw new Error("Reservation verification failed after writing.");
  }
}
console.log(JSON.stringify({ mode: "applied", project: PROJECT, issuedNumbers: reservations.length, additions: missing.length, reservationsAfter: verified.length }));
