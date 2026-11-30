import { createPublicClient, createWalletClient, defineChain, fallback, http, type Account, type Chain, type Hex, type Transport } from "viem";
import { CHAIN_ID, CHAIN_NAME, DEFAULT_RPC_URLS } from "./constants.js";
import { rpcUrls } from "./env.js";

export const robinhood: Chain = defineChain({
  id: CHAIN_ID,
  name: CHAIN_NAME,
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: {
    default: { http: [...DEFAULT_RPC_URLS] },
  },
  blockExplorers: {
    default: { name: "Blockscout", url: "https://robinhoodchain.blockscout.com" },
  },
});

function transport(): Transport {
  const urls = rpcUrls();
  const transports = urls.map((url) => http(url, { timeout: 20_000 }));
  return transports.length === 1 ? transports[0]! : fallback(transports);
}

export function publicClient() {
  return createPublicClient({ chain: robinhood, transport: transport() });
}

export function walletClient(account: Account) {
  return createWalletClient({ account, chain: robinhood, transport: transport() });
}

export function explorerTx(hash: Hex): string {
  return `https://robinhoodchain.blockscout.com/tx/${hash}`;
}

export function explorerAddress(address: string): string {
  return `https://robinhoodchain.blockscout.com/address/${address}`;
}
