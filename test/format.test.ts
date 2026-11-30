import { describe, expect, it } from "vitest";
import { formatUsdg, parseUsdg } from "../src/format.js";

describe("USDG units", () => {
  it("parses 0.01 as 10000 units (6 decimals)", () => {
    expect(parseUsdg("0.01")).toBe(10_000n);
    expect(formatUsdg(10_000n, false)).toBe("0.01");
  });
});
