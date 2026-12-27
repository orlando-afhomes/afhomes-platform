import { route } from "@/server/api/route";
import { CardScanBody } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { scanCard } from "@/server/services/card-scan";

/** Finds the card behind a scanned QR code. It changes nothing; the code travels in the body so it never lands in an address or a log. */
export const POST = route({ write: false, template: "POST /memberships/scan" }, async ({ actor, request }) => (
  { body: await scanCard(actor, parse(CardScanBody, await request.json().catch(() => null)).code) }
));
