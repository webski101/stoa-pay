import { recoverTypedDataAddress } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { describe, expect, it } from "vitest";
import { EIP3009_TYPES, USDG_ADDRESS } from "../src/constants.js";
import { signAuthorization } from "../src/sign.js";
import { validBeforeFor } from "../src/validate.js";
import type { Policy, ValidatedTerms } from "../src/types.js";

const policy: Policy = { maxUsdg: "0.10", dailyMaxUsdg: "1.00", validitySeconds: 600 };

const terms = {
  payTo: "0x198c5C93259BEacd55862B8bEA0474a78441f995",
  asset: USDG_ADDRESS,
  value: 10_000n,
  nonce: "0x682bf3bf094a67e425a64c71c770b67e8c4608cbe7ac1d194fb0b938495eeaf1",
  domain: {
    name: "Global Dollar",
    version: "1",
    chainId: 4663,
    verifyingContract: USDG_ADDRESS,
  },
  headerTemplate: "stoa3009:ed1bd215:29b47e1365e3be9b:126675203:<payer address>",
} as unknown as ValidatedTerms;

describe("signAuthorization", () => {
  it("produces an EIP-712 signature that recovers to the payer", async () => {
    const now = 1_700_000_000;
    const account = privateKeyToAccount(generatePrivateKey());
    const auth = await signAuthorization({ account, terms, policy, now });
    expect(auth.from).toBe(account.address);
    expect(auth.to).toBe(terms.payTo);
    expect(auth.value).toBe(10_000n);
    expect(auth.validAfter).toBe(0n);
    expect(auth.validBefore).toBe(validBeforeFor(policy, now));
    expect(auth.header).toContain(account.address);
    expect(auth.v === 27 || auth.v === 28).toBe(true);

    const recovered = await recoverTypedDataAddress({
      domain: terms.domain,
      types: EIP3009_TYPES,
      primaryType: "TransferWithAuthorization",
      message: {
        from: auth.from,
        to: auth.to,
        value: auth.value,
        validAfter: auth.validAfter,
        validBefore: auth.validBefore,
        nonce: auth.nonce,
      },
      signature: auth.signature,
    });
    expect(recovered).toBe(account.address);
  });

  it("refuses a validity longer than one hour", () => {
    expect(() => validBeforeFor({ ...policy, validitySeconds: 3601 }, 1_700_000_000)).toThrow(/1 hour/);
  });
});
