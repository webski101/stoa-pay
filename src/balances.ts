import { getAddress, type Address } from "viem";
import { USDG_ABI } from "./abi.js";
import { USDG_ADDRESS } from "./constants.js";
import { publicClient } from "./chain.js";
import type { WalletBalances } from "./types.js";

const DEFAULT_RELAY_GAS = 120_000n;

export async function readBalances(opts: {
  payer: Address;
  relayer: Address;
  estimatedRelayGas?: bigint;
}): Promise<WalletBalances> {
  const pub = publicClient();
  const payer = getAddress(opts.payer);
  const relayer = getAddress(opts.relayer);
  const [payerUsdg, payerEth, relayerUsdg, relayerEth, gasPriceWei] = await Promise.all([
    pub.readContract({ address: USDG_ADDRESS, abi: USDG_ABI, functionName: "balanceOf", args: [payer] }),
    pub.getBalance({ address: payer }),
    pub.readContract({ address: USDG_ADDRESS, abi: USDG_ABI, functionName: "balanceOf", args: [relayer] }),
    pub.getBalance({ address: relayer }),
    pub.getGasPrice(),
  ]);
  const estimatedRelayGas = opts.estimatedRelayGas ?? DEFAULT_RELAY_GAS;
  return {
    payer,
    relayer,
    payerUsdg,
    payerEth,
    relayerUsdg,
    relayerEth,
    gasPriceWei,
    estimatedRelayGas,
    estimatedRelayCostWei: gasPriceWei * estimatedRelayGas,
  };
}

export { DEFAULT_RELAY_GAS };
