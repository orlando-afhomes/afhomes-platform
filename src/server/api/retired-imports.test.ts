import { existsSync } from "node:fs";
import { expect, it } from "vitest";

it.each([
  "customers/import",
  "customers/imports",
  "history-import",
  "history-import/[id]/sign-off",
  "history-import/[id]/reject",
  "igp/history-import",
])("does not register the retired /api/v1/%s route", (route) => {
  expect(existsSync(`src/app/api/v1/${route}/route.ts`)).toBe(false);
});
