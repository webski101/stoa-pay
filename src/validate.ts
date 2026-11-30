import { getAddress, isAddress, isHex } from "viem";
import {
  CHAIN_ID,
  MAX_VALIDITY_SECONDS,
  NETWORK,
  USDG_ADDRESS,
  USDG_DOMAIN_NAME,
  USDG_DOMAIN_VERSION,
} from "./constants.js";
import { TermsRejected } from "./errors.js";
import { parseUsdg } from "./format.js";
import type { CallResponse, Policy, ServiceListing, ValidatedTerms } from "./types.js";

function sameAddress(a: string, b: string): boolean {
  try {
    return getAddress(a) === getAddress(b);
  } catch {
    return false;
  }
}

export function assertPolicy(policy: Policy): void {
  if (!(policy.validitySeconds > 0) || policy.validitySeconds > MAX_VALIDITY_SECONDS) {
    throw new TermsRejected(
      `Validity must be between 1 and ${MAX_VALIDITY_SECONDS} seconds (docs: validBefore ≤ 1 hour). Got ${policy.validitySeconds}.`,
    );
  }
  parseUsdg(policy.maxUsdg);
  parseUsdg(policy.dailyMaxUsdg);
}

export function validateTerms(opts: {
  call: CallResponse;
  listing: ServiceListing;
  policy: Policy;
  now?: number;
}): ValidatedTerms {
  const { call, listing, policy } = opts;
  assertPolicy(policy);
  const x = call.x402;
  const problems: string[] = [];

  if (listing.id !== call.service.id) {
    problems.push(`Listing id ${listing.id} does not match /call id ${call.service.id}.`);
  }
  if (!sameAddress(listing.wallet, call.service.wallet)) {
    problems.push(`Listing wallet ${listing.wallet} does not match /call wallet ${call.service.wallet}.`);
  }
  if (!sameAddress(x.payTo, listing.wallet) || !sameAddress(x.payTo, call.service.wallet)) {
    problems.push(`x402.payTo ${x.payTo} does not match the listed seller wallet ${listing.wallet}.`);
  }
  if (!sameAddress(call.pay.to, x.payTo)) {
    problems.push(`Pay-link recipient ${call.pay.to} does not match x402.payTo ${x.payTo}.`);
  }
  if (x.network !== NETWORK) {
    problems.push(`Unexpected network ${x.network}; expected ${NETWORK}.`);
  }
  if (Number(x.sign.domain.chainId) !== CHAIN_ID) {
    problems.push(`EIP-712 chainId is ${x.sign.domain.chainId}, expected ${CHAIN_ID}.`);
  }
  if (!sameAddress(x.asset, USDG_ADDRESS)) {
    problems.push(`Asset ${x.asset} is not the canonical USDG ${USDG_ADDRESS}.`);
  }
  if (!sameAddress(x.sign.domain.verifyingContract, USDG_ADDRESS)) {
    problems.push(`verifyingContract ${x.sign.domain.verifyingContract} is not canonical USDG.`);
  }
  if (x.sign.domain.name !== USDG_DOMAIN_NAME) {
    problems.push(`EIP-712 domain name is "${x.sign.domain.name}", expected "${USDG_DOMAIN_NAME}".`);
  }
  if (x.sign.domain.version !== USDG_DOMAIN_VERSION) {
    problems.push(`EIP-712 domain version is "${x.sign.domain.version}", expected "${USDG_DOMAIN_VERSION}".`);
  }
  if (x.sign.primaryType !== "TransferWithAuthorization") {
    problems.push(`primaryType is ${x.sign.primaryType}, expected TransferWithAuthorization.`);
  }
  if (x.scheme && x.scheme !== "exact") {
    problems.push(`Unsupported x402 scheme ${x.scheme}.`);
  }
  if (!isHex(x.nonce) || x.nonce.length !== 66) {
    problems.push(`Nonce must be a 32-byte hex string, got ${x.nonce}.`);
  }
  if (x.nonce.toLowerCase() !== x.sign.message.nonce.toLowerCase()) {
    problems.push("x402.nonce does not match the EIP-712 message nonce.");
  }
  if (!isAddress(x.payTo)) problems.push(`payTo is not an address: ${x.payTo}`);

  let value: bigint;
  try {
    value = BigInt(x.maxAmountRequired);
  } catch {
    problems.push(`maxAmountRequired is not an integer: ${x.maxAmountRequired}`);
    value = 0n;
  }
  if (value <= 0n) problems.push("maxAmountRequired must be > 0.");

  let listed: bigint | undefined;
  try {
    listed = parseUsdg(listing.price);
    if (value !== listed) {
      problems.push(
        `Price mismatch: listing says ${listing.price} USDG (${listed} units) but x402 asks ${value} units.`,
      );
    }
  } catch {
    problems.push(`Cannot parse listing price "${listing.price}".`);
  }

  const cap = parseUsdg(policy.maxUsdg);
  if (value > cap) {
    problems.push(
      `Asked ${value} USDG units, over the per-call cap of ${policy.maxUsdg} USDG. Raise --max-usdg if you intend to pay this.`,
    );
  }

  const timeout = x.maxTimeoutSeconds ?? MAX_VALIDITY_SECONDS;
  if (timeout > MAX_VALIDITY_SECONDS) {
    problems.push(`maxTimeoutSeconds ${timeout} is over the 1 hour limit.`);
  }

  const headerTemplate = x.header?.["X-Stoa-Pay"];
  if (!headerTemplate || !headerTemplate.includes("stoa3009:")) {
    problems.push("x402.header is missing a stoa3009 X-Stoa-Pay template.");
  }

  if (problems.length) {
    throw new TermsRejected(problems.join("\n"), { problems, x402: x });
  }

  const payTo = getAddress(x.payTo);
  const asset = getAddress(x.asset);
  return {
    service: call.service,
    listing,
    pay: call.pay,
    x402: x,
    payTo,
    asset,
    value,
    priceUsdg: listing.price,
    nonce: x.nonce,
    domain: {
      name: x.sign.domain.name,
      version: x.sign.domain.version,
      chainId: Number(x.sign.domain.chainId),
      verifyingContract: getAddress(x.sign.domain.verifyingContract),
    },
    headerTemplate: headerTemplate!,
    maxTimeoutSeconds: timeout,
  };
}

export function buildPayHeader(template: string, payer: string): string {
  if (!isAddress(payer)) throw new TermsRejected(`Payer is not an address: ${payer}`);
  const address = getAddress(payer);
  const filled = template.replace(/<payer address>/gi, address);
  if (filled.includes("<")) {
    throw new TermsRejected(`Header template still has placeholders: ${filled}`);
  }
  return filled;
}

export function validBeforeFor(policy: Policy, now = Math.floor(Date.now() / 1000)): bigint {
  assertPolicy(policy);
  const t = now + policy.validitySeconds;
  if (t - now > MAX_VALIDITY_SECONDS) {
    throw new TermsRejected("validBefore would be more than 1 hour ahead.");
  }
  return BigInt(t);
}
