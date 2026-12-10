import { expect, test } from "vitest";
import { isProtectedEmail, isSampleEmail } from "./sample-marker";

test("selects only the sample domain and keeps both Super Administrators", () => {
  expect(isSampleEmail(" X@SAMPLE.AFHOMES.TEST ")).toBe(true);
  for (const email of ["orlandodelacruz.afhomes@gmail.com", "claudmarsjimenez.afhomes@gmail.com"]) {
    expect(isSampleEmail(email)).toBe(false);
    expect(isProtectedEmail(email)).toBe(true);
  }
  expect(isSampleEmail("x@afhomes.com.ph")).toBe(false);
  expect(isSampleEmail("x@sample.afhomes.test.example")).toBe(false);
});
