import { buildIssuedNumberReservations, type IssuedNumberReservation } from "@/modules/identity/issued-reservations";
import { dbWrite, listAll } from "@/server/db";

const LOCAL_PROJECT = "demo-afhomes";
const APPLY = process.argv.includes("--apply");
const CONFIRM = process.argv.find((argument) => argument.startsWith("--confirm="))?.slice("--confirm=".length);
const PROJECT = process.env.FIREBASE_PROJECT_ID;

function assertTarget() {
  if (PROJECT !== LOCAL_PROJECT || !/^(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(process.env.DATA_CONNECT_EMULATOR_HOST ?? "")) {
    throw new Error("Local reservation backfill requires the demo-afhomes Data Connect emulator on this computer.");
  }
  if (APPLY && CONFIRM !== PROJECT) throw new Error(`Applying reservations requires --confirm=${PROJECT}.`);
}

assertTarget();

/** The retired IGP history table may already be gone after its approved migration; every row was reserved first. */
async function legacyIgpSeriesNumbers(): Promise<string[]> {
  try {
    const batches = await listAll<{ rows: Array<{ seriesNumber?: unknown }> | null }>("igpHistoryBatches", "rows");
    return batches.flatMap((batch) => batch.rows ?? []).map((row) => row.seriesNumber)
      .filter((number): number is string => typeof number === "string");
  } catch (error) {
    if (/Cannot query field "igpHistoryBatches"/.test(error instanceof Error ? error.message : String(error))) return [];
    throw error;
  }
}

const [contracts, numberRows, members, saved, igpSales, legacyIgp] = await Promise.all([
  listAll<{ vipNumber: string | null }>("contracts", "vipNumber"),
  listAll<{ aaNumber: string }>("accreditationNumbers", "aaNumber"),
  listAll<{ aaNumber: string | null }>("members", "aaNumber"),
  listAll<IssuedNumberReservation>("issuedNumberReservations", "numberType number month sequence"),
  listAll<{ seriesNumber: string }>("igpSales", "seriesNumber"),
  legacyIgpSeriesNumbers(),
]);

const reservations = buildIssuedNumberReservations(
  [...numberRows.map((row) => row.aaNumber), ...members.map((member) => member.aaNumber).filter((number): number is string => Boolean(number))],
  contracts.map((contract) => contract.vipNumber).filter((number): number is string => Boolean(number)),
  [...igpSales.map((sale) => sale.seriesNumber), ...legacyIgp],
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

const verified = await listAll<IssuedNumberReservation>(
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
