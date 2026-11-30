import { getAddress, parseSignature, type Account, type Hex } from "viem";
import { privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { EIP3009_TYPES } from "./constants.js";
import { buildPayHeader, validBeforeFor } from "./validate.js";
import type { Authorization, Policy, ValidatedTerms } from "./types.js";

export function accountFromKey(key: Hex): PrivateKeyAccount {
  return privateKeyToAccount(key);
}

export async function signAuthorization(opts: {
  account: Account;
  terms: ValidatedTerms;
  policy: Policy;
  now?: number;
}): Promise<Authorization> {
  const from = getAddress(opts.account.address);
  const validAfter = 0n;
  const validBefore = validBeforeFor(opts.policy, opts.now);
  const message = {
    from,
    to: opts.terms.payTo,
    value: opts.terms.value,
    validAfter,
    validBefore,
    nonce: opts.terms.nonce,
  };
  if (!opts.account.signTypedData) {
    throw new Error("Account cannot sign typed data.");
  }
  const signature = await opts.account.signTypedData({
    domain: opts.terms.domain,
    types: EIP3009_TYPES,
    primaryType: "TransferWithAuthorization",
    message,
  });
  const parsed = parseSignature(signature);
  if (parsed.v === undefined) {
    throw new Error("Signature did not include a v value.");
  }
  return {
    ...message,
    signature,
    v: Number(parsed.v),
    r: parsed.r,
    s: parsed.s,
    header: buildPayHeader(opts.terms.headerTemplate, from),
  };
}

export { recoverTypedDataAddress } from "viem";
