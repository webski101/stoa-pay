import type { Account, Hash } from "viem";
import { explorerTx } from "./chain.js";
import { FundingRequired, StoaPayError, TermsRejected } from "./errors.js";
import { formatEth, formatUsdg } from "./format.js";
import { readBalances } from "./balances.js";
import { appendReceipt, readReceipts, wouldExceedDailyCap } from "./receipts.js";
import { receiptsPath } from "./env.js";
import { callServiceWithRetry, getCall, getService, listServices, verifyPayment } from "./stoa.js";
import { signAuthorization } from "./sign.js";
import { submitAuthorization, waitForTx } from "./relay.js";
import { validateTerms } from "./validate.js";
import type { Authorization, Policy, Receipt, ServiceListing, ValidatedTerms, WalletBalances } from "./types.js";

export type BuyInput = {
  serviceId: string;
  payer: Account;
  relayer: Account;
  policy: Policy;
  send: boolean;
  query?: Record<string, string>;
  receiptsFile?: string;
};

export type BuyResult = {
  mode: "dry-run" | "sent";
  listing: ServiceListing;
  terms: ValidatedTerms;
  auth: Authorization;
  balances: WalletBalances;
  receipt: Receipt;
  txHash?: Hash;
  verify?: Record<string, unknown>;
  resultStatus?: number;
  result?: unknown;
};

export async function discoverServices() {
  return listServices();
}

export async function inspectTerms(serviceId: string, policy: Policy) {
  const listing = await getService(serviceId);
  const call = await getCall(serviceId);
  const terms = validateTerms({ call, listing, policy });
  return { listing, call, terms };
}

export async function buyService(input: BuyInput): Promise<BuyResult> {
  if (input.send && input.payer.address.toLowerCase() === input.relayer.address.toLowerCase()) {
    throw new TermsRejected(
      "Payer and relayer are the same wallet. For a gasless payment the payer must sign only; use a separate relayer that holds ETH.",
    );
  }

  const { listing, terms } = await inspectTerms(input.serviceId, input.policy);
  const auth = await signAuthorization({ account: input.payer, terms, policy: input.policy });
  const balances = await readBalances({ payer: input.payer.address, relayer: input.relayer.address });

  const file = input.receiptsFile ?? receiptsPath();
  const existing = readReceipts(file);
  if (wouldExceedDailyCap({ receipts: existing, nextValue: terms.value, dailyMaxUsdg: input.policy.dailyMaxUsdg })) {
    throw new TermsRejected(
      `This payment would exceed the daily cap of ${input.policy.dailyMaxUsdg} USDG (STOA_DAILY_MAX_USDG).`,
    );
  }

  const fundingNotes: string[] = [];
  if (balances.payerUsdg < terms.value) {
    fundingNotes.push(
      `Payer ${balances.payer} holds ${formatUsdg(balances.payerUsdg)}, need ${formatUsdg(terms.value)}.`,
    );
  }
  if (balances.relayerEth < balances.estimatedRelayCostWei) {
    fundingNotes.push(
      `Relayer ${balances.relayer} holds ${formatEth(balances.relayerEth)}, need about ${formatEth(balances.estimatedRelayCostWei)} for gas.`,
    );
  }

  const receipt: Receipt = {
    at: new Date().toISOString(),
    mode: "dry-run",
    serviceId: listing.id,
    serviceName: listing.name,
    payTo: terms.payTo,
    payer: auth.from,
    relayer: input.relayer.address,
    value: terms.value.toString(),
    priceUsdg: terms.priceUsdg,
    nonce: terms.nonce,
    validBefore: Number(auth.validBefore),
    header: auth.header,
    endpoint: listing.endpoint,
    note: "Dry run: authorization signed and terms validated. Nothing was submitted.",
  };

  if (!input.send) {
    if (fundingNotes.length) receipt.note = `${receipt.note} Funding still needed: ${fundingNotes.join(" ")}`;
    appendReceipt(file, receipt);
    return { mode: "dry-run", listing, terms, auth, balances, receipt };
  }

  if (fundingNotes.length) {
    throw new FundingRequired(fundingNotes.join("\n"), { balances, neededUsdg: terms.value.toString() });
  }

  const hash = await submitAuthorization({ relayer: input.relayer, terms, auth });
  await waitForTx(hash);

  let verifyBody: Record<string, unknown> | undefined;
  try {
    const v = await verifyPayment({ service: listing.id, pay: auth.header, consume: false });
    verifyBody = v.body;
  } catch (err) {
    verifyBody = { warning: "verify (consume=0) failed before the service call", error: String(err) };
  }

  const query = input.query ?? {};
  const called = await callServiceWithRetry({
    endpoint: listing.endpoint,
    header: auth.header,
    query,
  });

  const sent: Receipt = {
    ...receipt,
    mode: "sent",
    txHash: hash,
    explorer: explorerTx(hash),
    verify: verifyBody,
    resultStatus: called.status,
    result: called.body,
    note: "Submitted transferWithAuthorization, waited for the receipt, then called the service with X-Stoa-Pay.",
  };
  appendReceipt(file, sent);

  if (called.status === 402) {
    throw new StoaPayError(
      "SERVICE_402",
      `Paid on-chain (${hash}) but the service still returned 402. The payment may need a moment, or verify failed.`,
      { hash, body: called.body, verify: verifyBody },
    );
  }

  return {
    mode: "sent",
    listing,
    terms,
    auth,
    balances,
    receipt: sent,
    txHash: hash,
    verify: verifyBody,
    resultStatus: called.status,
    result: called.body,
  };
}
