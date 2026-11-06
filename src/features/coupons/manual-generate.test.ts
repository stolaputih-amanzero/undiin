import { describe, expect, it } from "vitest";
import {
  buildManualCoupons,
  ManualGenerateError,
  manualGenerateSchema,
} from "./manual-generate";

function parse(input: unknown) {
  return manualGenerateSchema.parse(input);
}

describe("manual coupon generation", () => {
  it("generates by quantity with padding, prefix and suffix", () => {
    const rows = buildManualCoupons(
      parse({
        mode: "range",
        startNumber: 1,
        quantity: 3,
        padLength: 4,
        prefix: "a-",
        suffix: "/x",
        blockMode: "none",
      }),
    );
    expect(rows.map((row) => row.couponNumber)).toEqual([
      "a-0001/x",
      "a-0002/x",
      "a-0003/x",
    ]);
    expect(rows[0]?.normalizedNumber).toBe("A-0001/X");
  });

  it("generates an inclusive range with step and size-based blocks", () => {
    const rows = buildManualCoupons(
      parse({
        mode: "range",
        startNumber: 10,
        endNumber: 20,
        step: 5,
        blockMode: "size",
        blockSize: 2,
      }),
    );
    expect(rows.map((row) => [row.couponNumber, row.blockKey])).toEqual([
      ["10", "B01"],
      ["15", "B01"],
      ["20", "B02"],
    ]);
  });

  it("requires an end number or quantity and a valid range", () => {
    expect(() =>
      parse({ mode: "range", startNumber: 1, blockMode: "none" }),
    ).toThrow();
    expect(() =>
      parse({ mode: "range", startNumber: 5, endNumber: 1, blockMode: "none" }),
    ).toThrow();
  });

  it("parses pasted lists with optional names and rejects duplicates", () => {
    const rows = buildManualCoupons(
      parse({
        mode: "list",
        text: "0007\n0008, Budi\n\n0009;Siti",
        blockMode: "fixed",
        blockKey: "a",
      }),
    );
    expect(rows).toEqual([
      {
        couponNumber: "0007",
        normalizedNumber: "0007",
        blockKey: "A",
        holderName: null,
      },
      {
        couponNumber: "0008",
        normalizedNumber: "0008",
        blockKey: "A",
        holderName: "Budi",
      },
      {
        couponNumber: "0009",
        normalizedNumber: "0009",
        blockKey: "A",
        holderName: "Siti",
      },
    ]);
    expect(() =>
      buildManualCoupons(
        parse({ mode: "list", text: "01\n01", blockMode: "none" }),
      ),
    ).toThrow(ManualGenerateError);
  });

  it("enforces the per-request maximum", () => {
    expect(() =>
      buildManualCoupons(
        parse({
          mode: "range",
          startNumber: 0,
          endNumber: 200_000,
          blockMode: "none",
        }),
      ),
    ).toThrow(ManualGenerateError);
  });
});
