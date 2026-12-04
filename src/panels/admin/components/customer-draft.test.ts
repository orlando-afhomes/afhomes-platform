import { describe, expect, it } from "vitest";
import { toDraft, toInput } from "./customer-draft";

describe("extra cardholder prefix", () => {
  const holder = { firstName: "Darcy", lastName: "Tabafunda", dateOfBirth: "1990-01-01" };

  it("is saved with the holder and loaded back", () => {
    const draft = { ...toDraft(), secEnabled: true, secPrefix: "Dr.", secFirstName: holder.firstName, secLastName: holder.lastName, secDateOfBirth: holder.dateOfBirth };
    const saved = toInput(draft).supplementaryHolder;
    expect(saved?.prefix).toBe("Dr.");
    expect(toDraft({ supplementaryHolder: saved } as never).secPrefix).toBe("Dr.");
  });

  it("alone does not start an extra cardholder", () => {
    expect(toInput({ ...toDraft(), secEnabled: true, secPrefix: "Dr." }).supplementaryHolder ?? null).toBeNull();
  });
});
