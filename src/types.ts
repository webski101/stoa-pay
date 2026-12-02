import type { Address, Hash, Hex } from "viem";

export type ServiceListing = {
  id: string;
  name: string;
  summary: string;
  category: string;
  endpoint: string;
  docs?: string;
  price: string;
  createdAt?: number;
  calls?: number;
  lockedStoa?: number;
  active?: boolean;
  wallet: Address;
  page?: string;
  buy?: string;
};

export type ServicesResponse = {
  services: ServiceListing[];
  how?: string;
  note?: string;
};

export type CallPayLink = {
  link: string;
  amount: string;
  token: string;
  to: Address;
  id: string;
  block: number;
};

export type X402Terms = {
  x402Version: number;
  scheme: string;
  network: string;
  asset: string;
  payTo: string;
  maxAmountRequired: string;
  resource?: string;
  maxTimeoutSeconds?: number;
  extra?: { name?: string; version?: string };
  nonce: Hex;
  sign: {
    domain: {
      name: string;
      version: string;
      chainId: number;
      verifyingContract: string;
    };
    primaryType: string;
    message: {
      from: string;
      to: string;
      value: string;
      validAfter: string;
      validBefore: string;
      nonce: Hex;
    };
  };
  submit?: string;
  header?: { "X-Stoa-Pay"?: string };
};

export type CallResponse = {
  service: {
    id: string;
    name: string;
    endpoint: string;
    price: string;
    wallet: Address;
  };
  pay: CallPayLink;
  then?: unknown;
  x402: X402Terms;
  note?: string;
};

export type ValidatedTerms = {
  service: CallResponse["service"];
  listing: ServiceListing;
  pay: CallPayLink;
  x402: X402Terms;
  payTo: Address;
  asset: Address;
  value: bigint;
  priceUsdg: string;
  nonce: Hex;
  domain: {
    name: string;
    version: string;
    chainId: number;
    verifyingContract: Address;
  };
  headerTemplate: string;
  maxTimeoutSeconds: number;
};

export type Authorization = {
  from: Address;
  to: Address;
  value: bigint;
  validAfter: bigint;
  validBefore: bigint;
  nonce: Hex;
  signature: Hex;
  v: number;
  r: Hex;
  s: Hex;
  header: string;
};

export type WalletBalances = {
  payer: Address;
  relayer: Address;
  payerUsdg: bigint;
  payerEth: bigint;
  relayerUsdg: bigint;
  relayerEth: bigint;
  gasPriceWei: bigint;
  estimatedRelayGas: bigint;
  estimatedRelayCostWei: bigint;
};

export type Receipt = {
  at: string;
  mode: "dry-run" | "paid" | "sent" | "failed";
  serviceId: string;
  serviceName: string;
  payTo: Address;
  payer: Address;
  relayer?: Address;
  value: string;
  priceUsdg: string;
  nonce: Hex;
  validBefore: number;
  header: string;
  endpoint?: string;
  txHash?: Hash;
  explorer?: string;
  verify?: unknown;
  result?: unknown;
  resultStatus?: number;
  note?: string;
  /** Flow step that failed (mode "failed"): terms | sign | funding | simulate | submit | confirm | verify-chain | service */
  stage?: string;
  error?: { code: string; message: string };
  onchain?: unknown;
  simulation?: string;
};

export type Policy = {
  maxUsdg: string;
  dailyMaxUsdg: string;
  validitySeconds: number;
};
