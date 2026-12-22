import { describe, expect, it } from "vitest";
import { pesos } from "@/shared/lib/money";
import { targetProgress } from "./allowances";

describe("target progress", () => {
  const month = { days: 30, teamTcpCentavos: pesos(1_200_000), collectionsCentavos: pesos(450_000), assumedCreditCentavos: 0 };

  it("measures sales against the target and collections against 40% of it", () => {
    expect(targetProgress(month, pesos(1_000_000), 30)).toEqual({ sales: 120, collections: 112 });
  });

  it("prorates to the paid days, rounds down and skips an empty period", () => {
    expect(targetProgress({ ...month, days: 15, teamTcpCentavos: 49_999_999 }, pesos(1_000_000), 30)).toEqual({ sales: 99, collections: 225 });
    expect(targetProgress({ ...month, days: 0 }, pesos(1_000_000), 30)).toBeNull();
  });
});
