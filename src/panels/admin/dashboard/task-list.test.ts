import { expect, it } from "vitest";
import type { AdminOperation } from "@/modules/identity/permissions";
import { tasksFor } from "./task-list";

const labels = (operations: AdminOperation[], modules = ["membership", "stay-points"]) => tasksFor(new Set(operations), (moduleId) => modules.includes(moduleId)).map((task) => task.label);

it("shows each job its own work", () => {
  expect(labels(["vip.counter.approve"])).toEqual(["New Slip"]);
  expect(labels(["vip.counter.collect"])).toEqual(["Ticket Window", "Collect Payment"]);
  expect(labels(["vip.entrance.supervise", "vip.counter.supervise"])).toEqual(["Close Entrance Day", "Void Or Encode Slips"]);
  expect(labels(["vip.accounting", "vip.reports.view"])).toEqual(["Daily Check", "VIP Reports"]);
});

it("hides work on a page the role cannot open", () => {
  expect(labels(["vip.stay.manage", "vip.counter.approve"], ["membership"])).toEqual(["New Slip"]);
  expect(labels([])).toEqual([]);
});
