import { describe, expect, it } from "vitest";
import { listOptions, newEntryValue, seedReferenceEntries } from "./lists";

describe("newEntryValue", () => {
  it("stores a government ID type by its name, as records show it, and other lists by a short key", () => {
    expect(newEntryValue("gov-id-type", "Pag-IBIG ID")).toBe("Pag-IBIG ID");
    expect(newEntryValue("program-category", "Event Guest")).toBe("event_guest");
    expect(newEntryValue("bank", "BDO Unibank")).toBe("bdo_unibank");
    for (const entry of seedReferenceEntries()) if (entry.list === "gov-id-type") expect(newEntryValue(entry.list, entry.label)).toBe(entry.value);
  });
});

describe("seedReferenceEntries", () => {
  it("lists PhilHealth, Pag-IBIG and TIN before Other", () => {
    const types = listOptions(seedReferenceEntries(), "gov-id-type").map(({ value }) => value);
    expect(types.slice(-4)).toEqual(["PhilHealth ID", "Pag-IBIG ID", "TIN ID", "Other"]);
    expect(new Set(types).size).toBe(types.length);
  });
});
