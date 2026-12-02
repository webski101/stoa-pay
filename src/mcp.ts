#!/usr/bin/env node
/**
 * MCP server wrapping stoa-pay.
 * Any MCP client can list services, inspect x402 terms, check balances,
 * and (with an explicit confirm) buy one call gaslessly.
 *
 * Keys are read from the environment / STOA_ENV_FILE on the machine running
 * this server. They are never returned in tool results.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { loadEnv, payerKey, policyFromEnv, receiptsPath, relayerKey } from "./env.js";
import { formatEth, formatUsdg } from "./format.js";
import { buyService, discoverServices, inspectTerms, resumeService } from "./flow.js";
import { verifyOnChain } from "./onchain.js";
import { buildReport } from "./report.js";
import { readBalances } from "./balances.js";
import { explorerAddress, explorerTx } from "./chain.js";
import { readReceipts } from "./receipts.js";
import { accountFromKey } from "./sign.js";
import { verifyPayment } from "./stoa.js";
import { WETH_ADDRESS } from "./constants.js";

loadEnv();

function json(data: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data, (_, v) => (typeof v === "bigint" ? v.toString() : v), 2) }],
  };
}

function fail(message: string) {
  return { content: [{ type: "text" as const, text: message }], isError: true as const };
}

const server = new McpServer({
  name: "stoa-pay",
  version: "1.0.0",
});

server.tool(
  "stoa_list_services",
  "List paid HTTP services in Stoa's directory on Robinhood Chain. Read-only.",
  {},
  async () => {
    try {
      return json(await discoverServices());
    } catch (err) {
      return fail(err instanceof Error ? err.message : String(err));
    }
  },
);

server.tool(
  "stoa_get_terms",
  "Fetch a fresh x402 payment request for one service and validate it (payTo, USDG asset, chain 4663, price, spend cap, 1-hour expiry). Does not sign or send.",
  { service: z.string().describe("Service id from stoa_list_services") },
  async ({ service }) => {
    try {
      const { listing, terms } = await inspectTerms(service, policyFromEnv());
      return json({
        listing,
        terms: {
          payTo: terms.payTo,
          asset: terms.asset,
          value: terms.value.toString(),
          priceUsdg: terms.priceUsdg,
          nonce: terms.nonce,
          domain: terms.domain,
          headerTemplate: terms.headerTemplate,
        },
        accepted: true,
      });
    } catch (err) {
      return fail(err instanceof Error ? err.message : String(err));
    }
  },
);

server.tool(
  "stoa_balances",
  "USDG and ETH balances of the configured payer (USDG only) and relayer (ETH for gas) on Robinhood Chain.",
  {},
  async () => {
    try {
      const payer = accountFromKey(payerKey());
      const relayer = accountFromKey(relayerKey());
      const b = await readBalances({ payer: payer.address, relayer: relayer.address });
      return json({
        payer: { address: b.payer, explorer: explorerAddress(b.payer), usdg: formatUsdg(b.payerUsdg), eth: formatEth(b.payerEth) },
        relayer: { address: b.relayer, explorer: explorerAddress(b.relayer), usdg: formatUsdg(b.relayerUsdg), eth: formatEth(b.relayerEth) },
        gas: { wei: b.gasPriceWei.toString(), estimatedRelay: formatEth(b.estimatedRelayCostWei) },
      });
    } catch (err) {
      return fail(err instanceof Error ? err.message : String(err));
    }
  },
);

server.tool(
  "stoa_buy_gasless",
  "Buy one call of a Stoa agent service with a gasless USDG EIP-3009 signature. Dry-run by default: signs and validates, submits nothing. Set send=true AND confirm=true to pay on-chain (irreversible).",
  {
    service: z.string().describe("Service id"),
    token: z.string().optional().describe("Optional 0x token address for the example brief query"),
    send: z.boolean().optional().describe("If true, submit on-chain. Requires confirm=true. Default false."),
    confirm: z.boolean().optional().describe("Must be true together with send=true to actually pay."),
    maxUsdg: z.string().optional().describe("Per-call spend cap, default 0.10"),
  },
  async ({ service, token, send, confirm, maxUsdg }) => {
    try {
      const reallySend = Boolean(send) && Boolean(confirm);
      if (send && !confirm) {
        return fail("Refusing to send: set confirm=true as well. Payments cannot be reversed.");
      }
      const policy = policyFromEnv({ maxUsdg });
      const result = await buyService({
        serviceId: service,
        payer: accountFromKey(payerKey()),
        relayer: accountFromKey(relayerKey()),
        policy,
        send: reallySend,
        query: token ? { token } : { token: WETH_ADDRESS },
      });
      return json({
        mode: result.mode,
        service: { id: result.listing.id, name: result.listing.name, price: result.terms.priceUsdg },
        payTo: result.terms.payTo,
        payer: result.auth.from,
        relayer: result.balances.relayer,
        header: result.auth.header,
        nonce: result.auth.nonce,
        signed: true,
        txHash: result.txHash,
        explorer: result.txHash ? explorerTx(result.txHash) : undefined,
        verify: result.verify,
        resultStatus: result.resultStatus,
        result: result.result,
        fundingNote: result.receipt.note,
        balances: {
          payerUsdg: formatUsdg(result.balances.payerUsdg),
          relayerEth: formatEth(result.balances.relayerEth),
          estimatedGas: formatEth(result.balances.estimatedRelayCostWei),
        },
      });
    } catch (err) {
      return fail(err instanceof Error ? err.message : String(err));
    }
  },
);

server.tool(
  "stoa_verify",
  "Ask Stoa whether an X-Stoa-Pay header is paid. Default consume=false so this does not spend the call.",
  {
    service: z.string(),
    pay: z.string().describe("X-Stoa-Pay header value"),
    consume: z.boolean().optional(),
  },
  async ({ service, pay, consume }) => {
    try {
      const v = await verifyPayment({ service, pay, consume: Boolean(consume) });
      return json(v);
    } catch (err) {
      return fail(err instanceof Error ? err.message : String(err));
    }
  },
);

server.tool(
  "stoa_receipts",
  "List local JSONL payment receipts written by stoa-pay (tx hashes and amounts, no private keys).",
  {},
  async () => {
    try {
      return json({ file: receiptsPath(), receipts: readReceipts(receiptsPath()) });
    } catch (err) {
      return fail(err instanceof Error ? err.message : String(err));
    }
  },
);

server.tool(
  "stoa_resume",
  "A payment is already on chain but the service never answered. Re-verifies the tx and re-calls the service with the SAME header. Never signs or pays again.",
  { service: z.string() },
  async ({ service }) => {
    try {
      const r = await resumeService({ serviceId: service, query: { token: WETH_ADDRESS } });
      return json(r);
    } catch (err) {
      return fail(err instanceof Error ? err.message : String(err));
    }
  },
);

server.tool(
  "stoa_verify_tx",
  "Read-only: prove on chain that a tx is a gasless USDG EIP-3009 payment (Transfer + AuthorizationUsed + authorizationState, gas paid by a different wallet).",
  { tx: z.string(), payer: z.string(), to: z.string(), value: z.string().describe("USDG base units, 6 decimals"), nonce: z.string() },
  async ({ tx, payer, to, value, nonce }) => {
    try {
      return json(await verifyOnChain(tx as `0x${string}`, { payer: payer as `0x${string}`, payTo: to as `0x${string}`, value: BigInt(value), nonce: nonce as `0x${string}` }));
    } catch (err) {
      return fail(err instanceof Error ? err.message : String(err));
    }
  },
);

server.tool(
  "stoa_report",
  "Build the hand-in report (success or honest failure report with step, error and tx hash) from the local receipts log.",
  {},
  async () => {
    try {
      return json(buildReport(readReceipts(receiptsPath())));
    } catch (err) {
      return fail(err instanceof Error ? err.message : String(err));
    }
  },
);

const transport = new StdioServerTransport();
await server.connect(transport);
