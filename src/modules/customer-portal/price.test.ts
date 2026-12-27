import { describe, expect, it } from "vitest";
import { priceBill } from "./price";

const bill = (totalCentavos: number, excludedCentavos = 0, saleCentavos = 0) => ({ totalCentavos, excludedCentavos, saleCentavos });

describe("priceBill", () => {
  it("takes the discount off the whole bill when nothing is left out", () => {
    expect(priceBill(bill(100_000), 15)).toEqual({ discountCentavos: 15_000, payCentavos: 85_000, countsCentavos: 100_000 });
  });

  it("gives no discount on taxes and tips, which do not count, nor on sale items, which do", () => {
    expect(priceBill(bill(100_000, 20_000), 15)).toEqual({ discountCentavos: 12_000, payCentavos: 88_000, countsCentavos: 80_000 });
    expect(priceBill(bill(100_000, 0, 30_000), 15)).toEqual({ discountCentavos: 10_500, payCentavos: 89_500, countsCentavos: 100_000 });
    expect(priceBill(bill(100_000, 20_000, 30_000), 15)).toEqual({ discountCentavos: 7_500, payCentavos: 92_500, countsCentavos: 80_000 });
  });

  it("rounds the discount to a whole centavo, half up, and never loses one", () => {
    expect(priceBill(bill(3), 15).discountCentavos).toBe(0);
    expect(priceBill(bill(10), 15).discountCentavos).toBe(2);
    expect(priceBill(bill(9_999), 15).discountCentavos).toBe(1_500);
    expect(priceBill(bill(12_345), 12.5).discountCentavos).toBe(1_543);
    for (const total of [1, 7, 99, 12_345, 999_999_999]) {
      const { discountCentavos, payCentavos } = priceBill(bill(total), 15);
      expect(discountCentavos + payCentavos).toBe(total);
      expect(Number.isSafeInteger(discountCentavos)).toBe(true);
    }
  });

  it("keeps the percent between 0 and 100", () => {
    expect(priceBill(bill(50_000), 0)).toEqual({ discountCentavos: 0, payCentavos: 50_000, countsCentavos: 50_000 });
    expect(priceBill(bill(50_000), 100)).toEqual({ discountCentavos: 50_000, payCentavos: 0, countsCentavos: 50_000 });
    expect(priceBill(bill(50_000), -5)).toEqual(priceBill(bill(50_000), 0));
    expect(priceBill(bill(50_000), 250)).toEqual(priceBill(bill(50_000), 100));
  });

  it("never takes off more than the bill when the other parts are larger than the bill", () => {
    expect(priceBill(bill(50_000, 60_000), 15)).toEqual({ discountCentavos: 0, payCentavos: 50_000, countsCentavos: 0 });
    expect(priceBill(bill(50_000, 10_000, 90_000), 15)).toEqual({ discountCentavos: 0, payCentavos: 50_000, countsCentavos: 40_000 });
  });

  it("reads an amount that cannot be money as nothing", () => {
    for (const wrong of [0, -100, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1]) {
      expect(priceBill(bill(wrong), 15)).toEqual({ discountCentavos: 0, payCentavos: 0, countsCentavos: 0 });
      expect(priceBill(bill(10_000, wrong, wrong), 15)).toEqual(priceBill(bill(10_000), 15));
    }
  });
});
