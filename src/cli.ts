import { Command } from "commander";
import { loadEnv, payerKey, policyFromEnv, receiptsPath, relayerKey, sendRequested } from "./env.js";
import { FundingRequired, StoaPayError, TermsRejected } from "./errors.js";
import { formatEth, formatUsdg, shortHex } from "./format.js";
import { buyService, discoverServices, inspectTerms } from "./flow.js";
import { readBalances } from "./balances.js";
import { explorerAddress, explorerTx } from "./chain.js";
import { readReceipts } from "./receipts.js";
import { accountFromKey } from "./sign.js";
import { verifyPayment } from "./stoa.js";
import { WETH_ADDRESS } from "./constants.js";

loadEnv();

function printErr(err: unknown): never {
  if (err instanceof TermsRejected || err instanceof FundingRequired || err instanceof StoaPayError) {
    console.error(`${err.name} (${err.code}):\n${err.message}`);
  } else if (err instanceof Error) {
    console.error(err.message);
  } else {
    console.error(err);
  }
  process.exit(1);
}

function printBalances(b: Awaited<ReturnType<typeof readBalances>>) {
  console.log("Payer   ", b.payer, explorerAddress(b.payer));
  console.log("         USDG", formatUsdg(b.payerUsdg, false), " | ETH", formatEth(b.payerEth));
  console.log("Relayer ", b.relayer, explorerAddress(b.relayer));
  console.log("         USDG", formatUsdg(b.relayerUsdg, false), " | ETH", formatEth(b.relayerEth));
  console.log(
    "Gas     ",
    `${b.gasPriceWei} wei  (~${formatEth(b.estimatedRelayCostWei)} for ${b.estimatedRelayGas} gas)`,
  );
}

const program = new Command()
  .name("stoa-pay")
  .description("Gasless, spend-capped payments for Stoa agent services on Robinhood Chain (x402 / EIP-3009).")
  .version("1.0.0");

program
  .command("services")
  .description("List paid agent services from stoadex.com")
  .action(async () => {
    try {
      const { services, note } = await discoverServices();
      if (!services.length) {
        console.log("No services listed right now.");
        return;
      }
      for (const s of services) {
        const state = s.active === false ? "paused" : "active";
        console.log(`${s.id}  ${s.price} USDG  ${s.name}  [${s.category}]  ${state}  ${s.calls ?? 0} paid calls`);
        console.log(`         ${s.endpoint}`);
        console.log(`         seller ${s.wallet}`);
      }
      if (note) console.log(`\n${note}`);
    } catch (err) {
      printErr(err);
    }
  });

program
  .command("terms")
  .description("Fetch and validate a fresh x402 payment request")
  .argument("<serviceId>")
  .option("--max-usdg <amount>", "per-call spend cap")
  .action(async (serviceId: string, opts: { maxUsdg?: string }) => {
    try {
      const policy = policyFromEnv({ maxUsdg: opts.maxUsdg });
      const { listing, terms } = await inspectTerms(serviceId, policy);
      console.log(`Service   ${listing.name} (${listing.id})`);
      console.log(`Seller    ${terms.payTo}`);
      console.log(`Price     ${terms.priceUsdg} USDG  (${terms.value} units)`);
      console.log(`Asset     ${terms.asset}  (canonical USDG)`);
      console.log(`Network   eip155:${terms.domain.chainId}`);
      console.log(`Domain    ${terms.domain.name} v${terms.domain.version}`);
      console.log(`Nonce     ${terms.nonce}`);
      console.log(`Header    ${terms.headerTemplate}`);
      console.log("Terms accepted: payTo, asset, chain, domain, price and spend cap all match.");
    } catch (err) {
      printErr(err);
    }
  });

program
  .command("balances")
  .description("Show USDG and ETH balances for the payer and relayer")
  .action(async () => {
    try {
      const payer = accountFromKey(payerKey());
      const relayer = accountFromKey(relayerKey());
      const b = await readBalances({ payer: payer.address, relayer: relayer.address });
      printBalances(b);
    } catch (err) {
      printErr(err);
    }
  });

program
  .command("buy")
  .description("Sign (and optionally pay for) one call of a listed service. Dry-run by default.")
  .argument("<serviceId>")
  .option("--token <address>", "query the example brief expects (?token=0x…)", WETH_ADDRESS)
  .option("--send", "submit the authorization on-chain and call the service (irreversible)", false)
  .option("--max-usdg <amount>", "per-call spend cap")
  .option("--validity <seconds>", "authorization lifetime, max 3600")
  .option("--json", "print the result as JSON (signatures omitted)", false)
  .action(async (serviceId: string, opts: { token?: string; send?: boolean; maxUsdg?: string; validity?: string; json?: boolean }) => {
    try {
      const policy = policyFromEnv({
        maxUsdg: opts.maxUsdg,
        validitySeconds: opts.validity ? Number(opts.validity) : undefined,
      });
      const send = sendRequested(Boolean(opts.send));
      const payer = accountFromKey(payerKey());
      const relayer = accountFromKey(relayerKey());
      const query: Record<string, string> = {};
      if (opts.token) query.token = opts.token;

      const result = await buyService({
        serviceId,
        payer,
        relayer,
        policy,
        send,
        query,
      });

      if (opts.json) {
        const { auth, ...rest } = result;
        console.log(JSON.stringify({ ...rest, auth: { from: auth.from, to: auth.to, value: auth.value.toString(), validBefore: auth.validBefore.toString(), nonce: auth.nonce, header: auth.header, signed: true } }, (_, v) => typeof v === "bigint" ? v.toString() : v, 2));
        return;
      }

      console.log(`Mode      ${result.mode}`);
      console.log(`Service   ${result.listing.name} (${result.listing.id})`);
      console.log(`Price     ${result.terms.priceUsdg} USDG`);
      console.log(`Pay to    ${result.terms.payTo}`);
      console.log(`Payer     ${result.auth.from}`);
      console.log(`Relayer   ${result.balances.relayer}`);
      console.log(`Nonce     ${result.auth.nonce}`);
      console.log(`Valid     until ${result.auth.validBefore} (unix)`);
      console.log(`Header    ${result.auth.header}`);
      console.log("Signed    yes (raw signature withheld until the nonce is spent)");
      console.log("");
      printBalances(result.balances);

      if (result.mode === "dry-run") {
        console.log("");
        console.log("Dry run: nothing was submitted. Re-run with --send (or SEND=1) to pay.");
        console.log("Payments on-chain cannot be reversed. Read the price and the seller first.");
        if (result.receipt.note) console.log(result.receipt.note);
      } else {
        console.log("");
        console.log(`Tx        ${result.txHash}`);
        console.log(`Explorer  ${result.txHash ? explorerTx(result.txHash) : ""}`);
        console.log(`Verify    ${JSON.stringify(result.verify)}`);
        console.log(`Result    HTTP ${result.resultStatus}`);
        console.log(JSON.stringify(result.result, null, 2).slice(0, 4000));
      }
    } catch (err) {
      printErr(err);
    }
  });

program
  .command("verify")
  .description("Ask Stoa whether a payment header is paid (consume=0 unless --consume)")
  .requiredOption("--service <id>")
  .requiredOption("--pay <header>")
  .option("--consume", "mark the payment used (the service normally does this)", false)
  .action(async (opts: { service: string; pay: string; consume?: boolean }) => {
    try {
      const v = await verifyPayment({ service: opts.service, pay: opts.pay, consume: Boolean(opts.consume) });
      console.log(v.status, JSON.stringify(v.body, null, 2));
    } catch (err) {
      printErr(err);
    }
  });

program
  .command("receipts")
  .description("Print the local JSONL receipts log")
  .action(() => {
    try {
      const file = receiptsPath();
      const rows = readReceipts(file);
      if (!rows.length) {
        console.log(`No receipts yet (${file}).`);
        return;
      }
      for (const r of rows) {
        const tx = r.txHash ? shortHex(r.txHash, 4, 6) : "—";
        console.log(`${r.at}  ${r.mode.padEnd(7)}  ${r.serviceId}  ${r.priceUsdg} USDG  ${tx}  ${r.payer}`);
      }
      console.log(`\n${rows.length} receipt(s) in ${file}`);
    } catch (err) {
      printErr(err);
    }
  });

program.parseAsync().catch(printErr);
