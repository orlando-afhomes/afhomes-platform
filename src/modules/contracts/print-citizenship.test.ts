import { expect, it } from "vitest";
import { grantCitizenship } from "./print-data";

it("refuses the Grant only when the customer is clearly not Filipino", () => {
  const answer = (citizenship: string | null, citizenshipCodes?: string[]) => grantCitizenship({ citizenship, citizenshipCodes })?.block ?? null;
  expect(answer("Filipino", ["PH"])).toBeNull();
  expect(answer("filipino")).toBeNull();
  expect(answer("Philippines")).toBeNull();
  expect(answer(null)).toBe(false);
  expect(answer(" ", [])).toBe(false);
  expect(answer("Filipino; American", ["PH", "US"])).toBe(false);
  expect(answer("Filipino / American")).toBe(false);
  expect(answer("American", ["US"])).toBe(true);
  expect(answer("Japanese")).toBe(true);
});
