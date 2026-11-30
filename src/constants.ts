/**
 * Official Robinhood Chain / USDG / Stoa constants.
 * Citations: docs/SOURCES.md
 */

export const CHAIN_ID = 4663;
export const NETWORK = "eip155:4663" as const;
export const CHAIN_NAME = "Robinhood Chain";

/** Official public RPC (rate-limited). See docs.robinhood.com/chain/connecting/ */
export const DEFAULT_RPC_URLS = [
  "https://rpc.mainnet.chain.robinhood.com",
  "https://robinhood.rpc.pinax.network",
  "https://robinhood-mainnet.drpc.org",
] as const;

/** Official explorer: docs.robinhood.com/chain/connecting/ */
export const EXPLORER_URL = "https://robinhoodchain.blockscout.com";

/**
 * Canonical USDG (Global Dollar) on Robinhood Chain.
 * docs.robinhood.com/chain/contracts/ and docs.paxos.com/guides/stablecoin/usdg/mainnet
 */
export const USDG_ADDRESS = "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168" as const;
export const USDG_DECIMALS = 6;
export const USDG_SYMBOL = "USDG";
export const USDG_DOMAIN_NAME = "Global Dollar";
export const USDG_DOMAIN_VERSION = "1";

/** Official WETH on Robinhood Chain, useful as the example brief's `token` query. */
export const WETH_ADDRESS = "0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73" as const;

/** $STOA on Robinhood Chain, from stoadex.com/open */
export const STOA_TOKEN_ADDRESS = "0x13E6993417616De724F2b337D65063f229e96718" as const;

export const STOA_API_URL = "https://stoadex.com";
export const STOA_DOCS_URL = "https://stoadex.com/docs/agent-services";

/** Docs: validBefore must be at most one hour ahead. */
export const MAX_VALIDITY_SECONDS = 3600;
/** Official example uses 10 minutes. */
export const DEFAULT_VALIDITY_SECONDS = 600;

/** Default per-call spend cap, in USDG. Raise with --max-usdg / STOA_MAX_USDG. */
export const DEFAULT_MAX_USDG = "0.10";
/** Default 24h spend cap across receipts, in USDG. */
export const DEFAULT_DAILY_MAX_USDG = "1.00";

export const EIP3009_TYPES = {
  TransferWithAuthorization: [
    { name: "from", type: "address" },
    { name: "to", type: "address" },
    { name: "value", type: "uint256" },
    { name: "validAfter", type: "uint256" },
    { name: "validBefore", type: "uint256" },
    { name: "nonce", type: "bytes32" },
  ],
} as const;
