import type { Account, Hash } from "viem";
import { explorerTx } from "./chain.js";
import { FundingRequired, StoaPayError, TermsRejected } from "./errors.js";
import { formatEth, formatUsdg } from "./format.js";
import { readBalances } from "./balances.js";
import { appendReceipt, pendingPayment, readReceipts, wouldExceedDailyCap } from "./receipts.js";
import { receiptsPath } from "./env.js";
import { callServiceWithRetry, getCall, getService, listServices, verifyPayment } from "./stoa.js";
import { signAuthorization } from "./sign.js";
import { simulateAuthorization, submitAuthorization, waitForTx } from "./relay.js";
import { assertProof, verifyOnChain, type OnChainProof } from "./onchain.js";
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
  onchain?: OnChainProof;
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

  const sim = await simulateAuthorization({ relayer: input.relayer, terms, auth });
  receipt.simulation = sim.ok ? "eth_call transferWithAuthorization: ok" : `eth_call transferWithAuthorization: ${sim.message}`;

  if (!input.send) {
    if (fundingNotes.length) receipt.note = `${receipt.note} Funding still needed: ${fundingNotes.join(" ")}`;
    appendReceipt(file, receipt);
    return { mode: "dry-run", listing, terms, auth, balances, receipt };
  }

  if (fundingNotes.length) {
    appendReceipt(file, { ...receipt, mode: "failed", stage: "funding", error: { code: "FUNDING_REQUIRED", message: fundingNotes.join(" ") }, note: "Nothing was submitted; no tx exists." });
    throw new FundingRequired(fundingNotes.join("\n"), { balances, neededUsdg: terms.value.toString() });
  }

  if (!sim.ok) {
    // The contract itself would reject this authorization. Do not spend gas on a doomed tx.
    appendReceipt(file, { ...receipt, mode: "failed", stage: "simulate", error: { code: "SIMULATION_REVERTS", message: sim.message }, note: "Pre-flight eth_call reverted; nothing was submitted." });
    throw new StoaPayError("SIMULATION_REVERTS", `Pre-flight eth_call reverted: ${sim.message}`, sim);
  }

  return finishPayment({ ...input, listing, terms, auth, balances, receipt, file });
}

type Ctx = BuyInput & {
  listing: ServiceListing;
  terms: ValidatedTerms;
  auth: Authorization;
  balances: WalletBalances;
  receipt: Receipt;
  file: string;
};

async function finishPayment(c: Ctx): Promise<BuyResult> {
  const { listing, terms, auth, balances, receipt, file } = c;
  let hash: Hash | undefined;
  let stage = "submit";
  const fail = (err: unknown): never => {
    const e = err as { code?: string; message?: string };
    appendReceipt(file, {
      ...receipt,
      mode: hash ? "paid" : "failed",
      txHash: hash,
      explorer: hash ? explorerTx(hash) : undefined,
      stage,
      error: { code: e.code ?? "ERROR", message: String(e.message ?? err).slice(0, 500) },
      note: hash
        ? `Payment is on-chain (${hash}) but step "${stage}" failed. Run \`stoa-pay resume ${listing.id}\` to retry the service call without paying again.`
        : `Step "${stage}" failed before any transaction was mined.`,
    });
    throw err;
  };

  try {
    hash = await submitAuthorization({ relayer: c.relayer, terms, auth });
    // Checkpoint immediately: if the process dies now, `resume` still finds the tx.
    appendReceipt(file, { ...receipt, mode: "paid", txHash: hash, explorer: explorerTx(hash), note: "Submitted; awaiting confirmation." });
    stage = "confirm";
    await waitForTx(hash);
    stage = "verify-chain";
    const proof = await verifyOnChain(hash, { payer: auth.from, payTo: terms.payTo, value: terms.value, nonce: terms.nonce, asset: terms.asset });
    receipt.onchain = proof;
    assertProof(proof);
  } catch (err) {
    return fail(err);
  }
  return deliver({ ...c, hash });
}

async function deliver(c: Ctx & { hash: Hash }): Promise<BuyResult> {
  const { listing, terms, auth, balances, receipt, file, hash } = c;
  let verifyBody: Record<string, unknown> | undefined;
  try {
    const v = await verifyPayment({ service: listing.id, pay: auth.header, consume: false });
    verifyBody = v.body;
  } catch (err) {
    verifyBody = { warning: "verify (consume=0) failed before the service call", error: String(err) };
  }

  let called: { status: number; body: unknown };
  try {
    called = await callServiceWithRetry({ endpoint: listing.endpoint, header: auth.header, query: c.query ?? {} });
  } catch (err) {
    const e = err as { code?: string; message?: string };
    appendReceipt(file, {
      ...receipt, mode: "paid", txHash: hash, explorer: explorerTx(hash), verify: verifyBody, stage: "service",
      error: { code: e.code ?? "ERROR", message: String(e.message ?? err).slice(0, 500) },
      note: `Paid on-chain but the service call errored. Run \`stoa-pay resume ${listing.id}\`.`,
    });
    throw err;
  }

  const delivered = called.status >= 200 && called.status < 300;
  appendReceipt(file, {
    ...receipt,
    mode: delivered ? "sent" : "paid",
    txHash: hash,
    explorer: explorerTx(hash),
    verify: verifyBody,
    resultStatus: called.status,
    result: called.body,
    stage: delivered ? undefined : "service",
    error: delivered ? undefined : { code: `HTTP_${called.status}`, message: "Service did not return a 2xx result after payment." },
    note: delivered
      ? "Submitted transferWithAuthorization, confirmed and independently re-verified it on chain, then called the service with X-Stoa-Pay."
      : `Paid on-chain (${hash}) but the service returned HTTP ${called.status}.`,
  });

  if (!delivered) {
    throw new StoaPayError("SERVICE_" + called.status, `Paid on-chain (${hash}) but the service returned HTTP ${called.status}. Retry with \`stoa-pay resume ${listing.id}\` (never pays twice).`, { hash, body: called.body, verify: verifyBody });
  }
  return {
    mode: "sent", listing, terms, auth, balances,
    receipt: { ...receipt, mode: "sent", txHash: hash },
    txHash: hash, verify: verifyBody, onchain: receipt.onchain as OnChainProof | undefined,
    resultStatus: called.status, result: called.body,
  };
}

/**
 * Idempotent recovery: an on-chain payment exists whose service call never delivered.
 * Re-reads the chain, then re-calls the service with the SAME X-Stoa-Pay header. Never signs or pays again.
 */
export async function resumeService(opts: { serviceId: string; query?: Record<string, string>; receiptsFile?: string }) {
  const file = opts.receiptsFile ?? receiptsPath();
  const pend = pendingPayment(readReceipts(file), opts.serviceId);
  if (!pend || !pend.txHash) {
    throw new StoaPayError("NOTHING_TO_RESUME", `No paid-but-undelivered payment for service ${opts.serviceId} in ${file}.`);
  }
  const listing = await getService(opts.serviceId);
  const proof = await verifyOnChain(pend.txHash, { payer: pend.payer, payTo: pend.payTo, value: BigInt(pend.value), nonce: pend.nonce });
  assertProof(proof);
  const called = await callServiceWithRetry({ endpoint: listing.endpoint, header: pend.header, query: opts.query ?? {} });
  const delivered = called.status >= 200 && called.status < 300;
  appendReceipt(file, {
    ...pend, at: new Date().toISOString(), mode: delivered ? "sent" : "paid", onchain: proof,
    resultStatus: called.status, result: called.body, stage: delivered ? undefined : "service",
    error: delivered ? undefined : { code: `HTTP_${called.status}`, message: "Service still did not deliver." },
    note: delivered ? "Resumed: on-chain payment re-verified, service called with the original header. No second payment." : "Resume attempted; service still not delivering.",
  });
  return { txHash: pend.txHash, proof, status: called.status, result: called.body, delivered };
}
