import { describe, expect, it } from "vitest";
import type { Repositories } from "@/data/contracts/repositories";
import { loadActionableIds } from "./actionable-rows";

describe("account notifications", () => {
  it("counts only accounts the Staff page can show, so a new seller login leaves no dot there", async () => {
    const repositories = {
      accounts: { list: async () => [{ id: "seller", roleIds: ["ost"] }, { id: "office", roleIds: ["finance"] }, { id: "selling-employee", roleIds: ["sm"] }, { id: "no-role", roleIds: [] }] },
      staff: { list: async () => [{ id: "s1", accountId: "selling-employee" }] },
    } as unknown as Repositories;

    await expect(loadActionableIds("account", ["seller", "office", "selling-employee", "no-role"], repositories, new AbortController().signal))
      .resolves.toEqual(["office", "selling-employee", "no-role"]);
  });
});
