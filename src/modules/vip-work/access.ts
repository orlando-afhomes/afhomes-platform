import type { VipArea } from "@/data/contracts/vip-work";
import type { AdminOperation } from "@/modules/identity/permissions";

/** Holding any one of these opens the area. */
export const VIP_AREA_OPERATIONS: Record<VipArea, readonly [AdminOperation, ...AdminOperation[]]> = {
  stays: ["vip.stay.manage"],
  messages: ["vip.email.send"],
  entrance: ["vip.entrance.record", "vip.entrance.supervise", "vip.counter.collect"],
  counter: ["vip.counter.collect", "vip.counter.approve", "vip.counter.supervise", "vip.accounting"],
  cases: ["vip.case.record", "vip.case.decide"],
  reports: ["vip.reports.view"],
  settings: ["vip.settings.manage"],
};
