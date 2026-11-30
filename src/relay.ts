import type { Account, Hash } from "viem";
import { USDG_ABI } from "./abi.js";
import { publicClient, walletClient } from "./chain.js";
import type { Authorization, ValidatedTerms } from "./types.js";
import { StoaPayError } from "./errors.js";

export async function nonceAlreadyUsed(payer: `0x${string}`, nonce: `0x${string}`): Promise<boolean> {
  const pub = publicClient();
  try {
    return await pub.readContract({
      address: USDG_ADDRESS_SAFE(),
      abi: USDG_ABI,
      functionName: "authorizationState",
      args: [payer, nonce],
    });
  } catch {
    return false;
  }
}

function USDG_ADDRESS_SAFE(): `0x${string}` {
  return "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168";
}

export async function submitAuthorization(opts: {
  relayer: Account;
  terms: ValidatedTerms;
  auth: Authorization;
}): Promise<Hash> {
  if (await nonceAlreadyUsed(opts.auth.from, opts.auth.nonce)) {
    throw new StoaPayError("NONCE_USED", "This EIP-3009 nonce was already used on-chain.");
  }
  const wallet = walletClient(opts.relayer);
  return wallet.writeContract({
    address: opts.terms.asset,
    abi: USDG_ABI,
    functionName: "transferWithAuthorization",
    args: [
      opts.auth.from,
      opts.auth.to,
      opts.auth.value,
      opts.auth.validAfter,
      opts.auth.validBefore,
      opts.auth.nonce,
      opts.auth.v,
      opts.auth.r,
      opts.auth.s,
    ],
  });
}

export async function waitForTx(hash: Hash) {
  const pub = publicClient();
  const receipt = await pub.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") {
    throw new StoaPayError("TX_REVERTED", `Transaction reverted: ${hash}`, { receipt });
  }
  return receipt;
}
