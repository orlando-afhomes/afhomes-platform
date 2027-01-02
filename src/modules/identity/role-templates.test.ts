import { expect, it } from "vitest";
import { VIP_AREA_OPERATIONS } from "@/modules/vip-work/access";
import { normalizeAccessGrants } from "./permissions";
import { ROLE_TEMPLATES } from "./role-templates";

const grantsOf = (name: string) => ROLE_TEMPLATES.find((item) => item.name === name)!.grants;

it("only uses permissions that exist", () => {
  for (const { name, grants } of ROLE_TEMPLATES) expect(normalizeAccessGrants(grants), name).toEqual([...grants]);
});

it("keeps approving, collecting and checking with different people", () => {
  const separate = ["op:vip.counter.approve", "op:vip.counter.collect", "op:vip.accounting"];
  for (const { name, grants } of ROLE_TEMPLATES) expect(separate.filter((grant) => grants.includes(grant)).length, name).toBeLessThanOrEqual(1);
});

it("opens the pages of each job, as the VIP guide lists them", () => {
  const opens = (name: string) => Object.entries(VIP_AREA_OPERATIONS).filter(([, operations]) => operations.some((operation) => grantsOf(name).includes(`op:${operation}`))).map(([area]) => area).sort();
  expect(opens("VIP Officer")).toEqual(["counter"]);
  expect(opens("VIP Cashier")).toEqual(["counter", "entrance"]);
  expect(opens("VIP Supervisor")).toEqual(["counter", "entrance"]);
  expect(opens("VIP Accounting")).toEqual(["counter", "reports"]);
  for (const name of ["VIP Officer", "VIP Cashier", "VIP Supervisor"]) expect(grantsOf(name)).toContain("op:sales.viewAll");
});
