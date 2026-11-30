import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DEFAULT_MAX_USDG, DEFAULT_DAILY_MAX_USDG, DEFAULT_VALIDITY_SECONDS, USDG_ADDRESS } from "../src/constants.js";
import { TermsRejected } from "../src/errors.js";
import type { CallResponse, ServiceListing } from "../src/types.js";
import { buildPayHeader, validateTerms } from "../src/validate.js";

const fixture = JSON.parse(
  readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures/call-ed1bd215.json"), "utf8"),
) as { listing: ServiceListing; call: CallResponse };

const policy = {
  maxUsdg: DEFAULT_MAX_USDG,
  dailyMaxUsdg: DEFAULT_DAILY_MAX_USDG,
  validitySeconds: DEFAULT_VALIDITY_SECONDS,
};

function clone<T>(x: T): T {
  return structuredClone(x);
}

describe("validateTerms", () => {
  it("accepts a live-shaped /call payload for the official example service", () => {
    const terms = validateTerms({ call: fixture.call, listing: fixture.listing, policy });
    expect(terms.payTo).toBe("0x198c5C93259BEacd55862B8bEA0474a78441f995");
    expect(terms.asset).toBe(USDG_ADDRESS);
    expect(terms.value).toBe(10_000n);
    expect(terms.domain.chainId).toBe(4663);
    expect(terms.domain.name).toBe("Global Dollar");
  });

  it("rejects a payTo that does not match the listing wallet", () => {
    const call = clone(fixture.call);
    call.x402.payTo = "0x000000000000000000000000000000000000dEaD";
    expect(() => validateTerms({ call, listing: fixture.listing, policy })).toThrow(TermsRejected);
  });

  it("rejects a non-canonical asset", () => {
    const call = clone(fixture.call);
    call.x402.asset = "0x0000000000000000000000000000000000000001";
    expect(() => validateTerms({ call, listing: fixture.listing, policy })).toThrow(/canonical USDG/);
  });

  it("rejects the wrong chain id", () => {
    const call = clone(fixture.call);
    call.x402.network = "eip155:1";
    call.x402.sign.domain.chainId = 1;
    expect(() => validateTerms({ call, listing: fixture.listing, policy })).toThrow(/network|chainId/);
  });

  it("rejects a price above the spend cap", () => {
    const call = clone(fixture.call);
    call.x402.maxAmountRequired = "500000"; // 0.50 USDG
    const listing = clone(fixture.listing);
    listing.price = "0.50";
    expect(() => validateTerms({ call, listing, policy })).toThrow(/over the per-call cap/);
  });

  it("rejects a listing price that does not match maxAmountRequired", () => {
    const listing = clone(fixture.listing);
    listing.price = "0.02";
    expect(() => validateTerms({ call: fixture.call, listing, policy })).toThrow(/Price mismatch/);
  });

  it("rejects a wrong EIP-712 domain name", () => {
    const call = clone(fixture.call);
    call.x402.sign.domain.name = "USD Coin";
    expect(() => validateTerms({ call, listing: fixture.listing, policy })).toThrow(/domain name/);
  });

  it("rejects a malformed nonce", () => {
    const call = clone(fixture.call);
    call.x402.nonce = "0x1234" as `0x${string}`;
    expect(() => validateTerms({ call, listing: fixture.listing, policy })).toThrow(/Nonce/);
  });
});

describe("buildPayHeader", () => {
  it("substitutes a checksummed payer into the official template", () => {
    const header = buildPayHeader(
      fixture.call.x402.header!["X-Stoa-Pay"]!,
      "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    );
    expect(header).toBe("stoa3009:ed1bd215:29b47e1365e3be9b:126675203:0xaAaAaAaaAaAaAaaAaAAAAAAAAaaaAaAaAaaAaaAa");
    expect(header).not.toContain("<");
  });
});
