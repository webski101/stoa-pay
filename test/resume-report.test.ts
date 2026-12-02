import { describe, expect, it } from "vitest";
import { pendingPayment, spentToday } from "../src/receipts.js";
import { buildReport } from "../src/report.js";
import type { Receipt } from "../src/types.js";

const base: Receipt = {
  at: "2026-12-03T10:00:00.000Z", mode: "dry-run", serviceId: "ed1bd215", serviceName: "Stoa trade brief (example)",
  payTo: "0x198c5C93259BEacd55862B8bEA0474a78441f995", payer: "0xd18016B0Ad75FDB89C442cFeE6c459306d74fd87",
  value: "10000", priceUsdg: "0.01", nonce: ("0x" + "11".repeat(32)) as `0x${string}`, validBefore: Math.floor(Date.now() / 1000) + 600,
  header: "stoa3009:ed1bd215:x:1:0xd18016B0Ad75FDB89C442cFeE6c459306d74fd87",
};
const tx = ("0x" + "22".repeat(32)) as `0x${string}`;

describe("resume / idempotency", () => {
  it("finds a paid-but-undelivered payment", () => {
    expect(pendingPayment([base, { ...base, mode: "paid", txHash: tx }], "ed1bd215")?.txHash).toBe(tx);
  });
  it("returns nothing once delivered or for other services", () => {
    expect(pendingPayment([{ ...base, mode: "paid", txHash: tx }, { ...base, mode: "sent", txHash: tx }], "ed1bd215")).toBeUndefined();
    expect(pendingPayment([{ ...base, mode: "paid", txHash: tx }], "other")).toBeUndefined();
  });
  it("does not count failures without a tx toward the daily cap, but counts paid ones", () => {
    const now = new Date("2026-12-03T12:00:00Z");
    expect(spentToday([{ ...base, mode: "failed" }], now)).toBe(0n);
    expect(spentToday([{ ...base, mode: "paid", txHash: tx }, { ...base, mode: "failed", txHash: tx }], now)).toBe(20_000n);
  });
});

describe("hand-in report", () => {
  it("says none for dry-runs only", () => {
    expect(buildReport([base]).kind).toBe("none");
  });
  it("builds a success hand-in with the real tx", () => {
    const r = buildReport([base, { ...base, mode: "sent", txHash: tx, resultStatus: 200, result: { ok: true } }]);
    expect(r.kind).toBe("success");
    expect(r.handIn).toContain(tx);
    expect(r.markdown).toContain("real USDG payment delivered");
  });
  it("builds an honest failure report with stage, error and tx", () => {
    const r = buildReport([{ ...base, mode: "paid", txHash: tx, stage: "service", error: { code: "HTTP_502", message: "bad gateway" } }]);
    expect(r.kind).toBe("failure");
    expect(r.handIn).toContain("HTTP_502");
    expect(r.handIn).toContain(tx);
  });
});
