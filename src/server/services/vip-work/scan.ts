import "server-only";
import type { VipActionInput, VipActionResult } from "@/data/contracts/vip-work";
import { looksLikePointsCode } from "@/modules/customer-portal/card-code";
import type { PointsBucket } from "@/modules/redemption/types";
import type { Actor } from "@/server/auth/actor";
import { loadMemberships } from "@/server/repositories/records";
import { resolveCardCode } from "@/server/services/card-scan";
import { conflict } from "@/server/services/common";
import { card, text } from "@/server/services/vip-work/store";

/** The card behind a weekday or weekend points code. A new pair of codes cancels the old one, so an old code finds nothing. */
async function cardOfPoints(code: string, today?: PointsBucket): Promise<string> {
  for (const { id, status, cardId, cardState } of await loadMemberships()) {
    if (status !== "active" || !cardId || cardState?.stopped || !cardState?.pointsQr) continue;
    const kind = (["weekday", "weekend"] as const).find((bucket) => cardState.pointsQr![bucket] === code);
    if (!kind) continue;
    if (today && kind !== today) throw conflict("wrong_day", `This is the ${kind} code. Today uses ${today} points.`);
    return id;
  }
  throw conflict("points_code_old", "This Points QR is old or not valid. Ask for the newest one.");
}

/**
 * Finds the card of a scanned QR: the one in the member's app, or a points code. It only finds the card; the ID check, the
 * approval and the points are still checked when the form is saved. `today` is given where only today's kind of points can be used.
 */
export async function findCard(actor: Actor, input: VipActionInput, today?: PointsBucket): Promise<VipActionResult> {
  const code = text(input, "qr", "the QR");
  const id = looksLikePointsCode(code) ? await cardOfPoints(code, today) : (await resolveCardCode(code)).membership.id;
  await card(actor, id);
  return { message: "Card found.", card: id };
}
