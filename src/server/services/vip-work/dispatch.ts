import "server-only";
import type { VipActionInput, VipActionResult, VipArea, VipView } from "@/data/contracts/vip-work";
import { hasOperationPermission } from "@/modules/identity/permissions";
import type { Actor } from "@/server/auth/actor";
import { requireModuleAction, requireOperation } from "@/server/auth/authorize";
import { VIP_AREA_OPERATIONS } from "@/modules/vip-work/access";
import * as cases from "@/server/services/vip-work/cases";
import * as counter from "@/server/services/vip-work/counter";
import * as entrance from "@/server/services/vip-work/entrance";
import * as messages from "@/server/services/vip-work/messages";
import * as reports from "@/server/services/vip-work/reports";
import * as settings from "@/server/services/vip-work/settings";
import * as stays from "@/server/services/vip-work/stays";

const AREAS: Record<VipArea, { view: (actor: Actor) => Promise<VipView>; act: (actor: Actor, input: VipActionInput) => Promise<VipActionResult> }> = {
  stays, messages, entrance, counter, cases, reports, settings,
};

/** Each area opens to anyone holding one of its operations; every action checks its own. */
function requireArea(actor: Actor, area: VipArea): void {
  requireModuleAction(actor, area === "stays" ? "stay-points" : "membership", "view");
  const operations = VIP_AREA_OPERATIONS[area];
  if (!operations.some((operation) => hasOperationPermission(actor.identity, operation))) requireOperation(actor, operations[0]);
}

export async function viewArea(actor: Actor, area: VipArea): Promise<VipView> {
  requireArea(actor, area);
  return AREAS[area].view(actor);
}

export async function actArea(actor: Actor, area: VipArea, input: VipActionInput): Promise<VipActionResult> {
  requireArea(actor, area);
  return AREAS[area].act(actor, input);
}
