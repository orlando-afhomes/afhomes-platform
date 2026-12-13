import { describe, expect, it } from "vitest";
import { buildIssuedNumberReservations, parseAaNumberReservation, parseIgpNumberReservation, parseVipNumberReservation } from "./issued-reservations";

describe("issued number reservation parsing", () => {
  it("reserves a legacy VIP number from its embedded month and sequence", () => {
    expect(parseVipNumberReservation("26110800001B1T04S")).toEqual({
      numberType: "VIP",
      number: "26110800001B1T04S",
      month: "2611",
      sequence: 1,
    });
  });

  it("reserves an AA number from its embedded month and sequence", () => {
    expect(parseAaNumberReservation("AAO26120042")).toEqual({
      numberType: "AA",
      number: "AAO26120042",
      month: "2612",
      sequence: 42,
    });
  });

  it("reserves an IGP Series Number from its embedded month and sequence", () => {
    expect(parseIgpNumberReservation("A26110800014T24S")).toEqual({
      numberType: "IGP",
      number: "A26110800014T24S",
      month: "2611",
      sequence: 1,
    });
  });

  it("rejects values that do not follow an issued number format", () => {
    expect(parseVipNumberReservation("not-a-vip-number")).toBeNull();
    expect(parseAaNumberReservation("AAI2612")).toBeNull();
    expect(parseIgpNumberReservation("A2611080001T24S")).toBeNull();
  });

  it("combines the issued numbers and removes duplicate source references", () => {
    expect(buildIssuedNumberReservations(["AAI26120001", "AAI26120001"], ["26120100001B1T04S"], ["A26110800014T24S"]))
      .toHaveLength(3);
  });

  it("keeps each number type's monthly sequence separate", () => {
    expect(buildIssuedNumberReservations(["AAI26110001"], [], ["A26110800014T24S"]))
      .toHaveLength(2);
  });

  it("stops when two different numbers claim the same sequence slot", () => {
    expect(() => buildIssuedNumberReservations(["AAI26120001", "AAO26120001"], []))
      .toThrow("Issued numbers share a reserved sequence slot.");
  });

  it("stops when a source number cannot be parsed", () => {
    expect(() => buildIssuedNumberReservations(["not-an-aa-number"], []))
      .toThrow("An issued number has an unsupported format.");
  });
});
