import { describe, expect, it } from "vitest";
import { spentToday, wouldExceedDailyCap } from "../src/receipts.js";
import type { Receipt } from "../src/types.js";

function rec(partial: Partial<Receipt>): Receipt {
  return {
    at: "2026-11-30T17:00:00.000Z",
    mode: "sent",
    serviceId: "ed1bd215",
    serviceName: "example",
    payTo: "0x198c5C93259BEacd55862B8bEA0474a78441f995",
    payer: "0xaAaAaAaaAaAaAaaAaAAAAAAAAaaaAaAaAaaAaaAa",
    value: "10000",
    priceUsdg: "0.01",
    nonce: "0x682bf3bf094a67e425a64c71c770b67e8c4608cbe7ac1d194fb0b938495eeaf1",
    validBefore: 1,
    header: "stoa3009:ed1bd215:x:1:0xaAaAaAaaAaAaAaaAaAAAAAAAAaaaAaAaAaaAaaAa",
    ...partial,
  };
}

describe("daily spend cap", () => {
  it("sums only sent receipts from today", () => {
    const receipts = [
      rec({ value: "10000" }),
      rec({ mode: "dry-run", value: "10000" }),
      rec({ at: "2026-11-29T17:00:00.000Z", value: "10000" }),
    ];
    expect(spentToday(receipts, new Date("2026-11-30T18:00:00.000Z"))).toBe(10_000n);
  });

  it("blocks a payment that would cross the daily cap", () => {
    const receipts = [rec({ value: "90000" })]; // 0.09 already spent
    expect(
      wouldExceedDailyCap({
        receipts,
        nextValue: 20_000n,
        dailyMaxUsdg: "0.10",
        now: new Date("2026-11-30T18:00:00.000Z"),
      }),
    ).toBe(true);
    expect(
      wouldExceedDailyCap({
        receipts,
        nextValue: 10_000n,
        dailyMaxUsdg: "0.10",
        now: new Date("2026-11-30T18:00:00.000Z"),
      }),
    ).toBe(false);
  });
});
