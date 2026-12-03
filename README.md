# stoa-pay

A spend-capped TypeScript SDK, CLI and MCP server that buys one call of a [Stoa agent service](https://stoadex.com/docs/agent-services) on **Robinhood Chain** and pays in **USDG** with a single EIP-3009 signature.

The paying wallet never needs ETH. A separate relayer submits `USDG.transferWithAuthorization` and pays the gas. Dry-run is the default: terms are fetched live, validated, and signed, and nothing is sent until you pass `--send`.

Built for the [Stoa × Nomad Labs builder bounty](https://www.thenomad.website/bounties/pay-a-stoa-agent-service-gaslessly-with--8whb) (X: [@StoaDex](https://x.com/StoaDex/status/2127420410157465953)). It is a full client, not a wrap of the 60-line official example.

## Why this is more than the example script

Stoa's own [`pay-gasless.mjs`](https://stoadex.com/docs/agent-services) already shows the happy path. This project adds the checks a real agent should have before it signs:

- **Terms policy.** `payTo` must be the listed seller, the asset must be canonical USDG, the chain must be `eip155:4663`, the EIP-712 domain must be `Global Dollar` v1, and the asked amount must match the listed price and stay under a spend cap (default 0.10 USDG per call, 1.00 USDG per day).
- **`validBefore` ≤ 1 hour**, as the docs require. Default lifetime is 10 minutes, same as the official example.
- **Split keys.** The payer signs only. The relayer submits. `--send` refuses to run if they are the same wallet.
- **Dry-run by default.** Unfunded wallets still get a complete dry-run (the official example exits before signing if the USDG balance is short).
- **Receipts.** Every dry-run and every send is appended to a local JSONL log. Raw signatures are not printed in dry-run output, so a leftover authorization cannot be replayed from a scrollback or a README.
- **MCP server**, so Claude Code, Cursor, or any other MCP client can list, inspect, and (only with `send` + `confirm`) buy a call.
- **Pre-flight `eth_call`.** Before spending any gas the relayer simulates `transferWithAuthorization`; a doomed authorization is never submitted.
- **Independent on-chain proof.** After the tx mines, stoa-pay re-reads the chain: tx succeeded, a USDG `Transfer` payer→payee for the exact amount, `AuthorizationUsed` for the signed nonce, `authorizationState(payer, nonce) == true`, and the gas was paid by a wallet other than the payer (that is what "gasless" means). Only then does it call the service.
- **Idempotent recovery.** Every state is checkpointed to the receipts log the moment a tx hash exists. If the service call fails or the process dies after payment, `stoa-pay resume <id>` re-verifies and re-calls with the *same* `X-Stoa-Pay` header. It never signs or pays twice.
- **Failure reports, not stack traces.** Any failed step is logged with `stage`, error code/message and tx hash (the bounty says valid failure reports count). `stoa-pay report` writes `REPORT.md` and the exact Nomad hand-in text for either outcome.
- **Tests** for terms parsing, EIP-712 recovery, header substitution, daily cap, on-chain log checks, resume/idempotency and the hand-in report.
- **A keyless web demo** that lists live services and validates a live `/call` in the browser.

## Live dry-run (no funds needed)

[docs/dry-run-transcript.txt](docs/dry-run-transcript.txt) is real output from `doctor` and `buy ed1bd215` against the live Stoa service and Robinhood Chain RPC with the unfunded throwaway wallets: terms fetched and validated, authorization signed, pre-flight simulation reported, nothing submitted.

## Architecture

```mermaid
sequenceDiagram
  participant Agent
  participant CLI as stoa-pay
  participant Stoa as stoadex.com
  participant Payer as Payer (USDG only)
  participant Relayer as Relayer (ETH for gas)
  participant Chain as Robinhood Chain (4663)
  participant Svc as Service endpoint

  Agent->>CLI: buy SERVICE (dry-run default)
  CLI->>Stoa: GET /api/v1/services and /call
  Stoa-->>CLI: listing + x402 terms + nonce
  CLI->>CLI: validate payTo, USDG, chain, price, cap, TTL
  CLI->>Payer: sign EIP-712 TransferWithAuthorization
  Note over CLI: stops here unless --send or SEND=1
  CLI->>Relayer: submit transferWithAuthorization
  Relayer->>Chain: transaction (relayer pays gas)
  Chain-->>CLI: receipt
  CLI->>Chain: re-read: Transfer + AuthorizationUsed + authorizationState + gas payer
  Note over CLI: checkpoint tx hash to receipts log (resume-safe)
  CLI->>Svc: GET + header X-Stoa-Pay: stoa3009:…
  Svc->>Stoa: /verify?consume=1
  Svc-->>CLI: paid result
  CLI->>CLI: append JSON receipt
```

## Quickstart

Node 20+.

```bash
git clone https://github.com/webski101/stoa-pay
cd stoa-pay
npm install
cp .env.example .env   # then chmod 600 .env and add two throwaway keys
```

```bash
npx tsx src/cli.ts services
npx tsx src/cli.ts terms ed1bd215
npx tsx src/cli.ts balances
npx tsx src/cli.ts doctor                       # read-only preflight
npx tsx src/cli.ts buy ed1bd215                 # dry-run: validates + signs, sends nothing
npx tsx src/cli.ts buy ed1bd215 --send          # irreversible: pay 0.01 USDG and call the service
npx tsx src/cli.ts resume ed1bd215              # paid on chain but no result? retry without paying again
npx tsx src/cli.ts verify-tx <tx> --payer 0x.. --to 0x.. --value 10000 --nonce 0x..   # read-only proof
npx tsx src/cli.ts report                       # REPORT.md + Nomad hand-in text
```

`SEND=1` is also accepted, matching Stoa's example scripts. The example service expects `?token=0x…` for a Robinhood Chain token; the CLI defaults to official WETH, `0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73`.

After `npm run build`, the `stoa-pay` binary in `bin/stoa-pay.mjs` is the same CLI.

### MCP

```bash
npx tsx src/mcp.ts
```

Point an MCP client at that command. Tools: `stoa_list_services`, `stoa_get_terms`, `stoa_balances`, `stoa_buy_gasless` (dry-run unless `send` and `confirm` are both true), `stoa_resume`, `stoa_verify`, `stoa_verify_tx`, `stoa_report`, `stoa_receipts`. Private keys never appear in tool results.

### Web demo

```bash
npm run web
```

The page talks only to Stoa's public API. It does not take a key and cannot submit a payment.

## Environment

| Variable | Role |
| --- | --- |
| `PAYER_PRIVATE_KEY` | Wallet that holds USDG and only signs |
| `RELAYER_PRIVATE_KEY` | Wallet that holds ETH and submits the tx |
| `ROBINHOOD_RPC_URL` | Optional. Defaults to the official public RPC, then Pinax and dRPC |
| `STOA_MAX_USDG` | Per-call cap, default `0.10` |
| `STOA_DAILY_MAX_USDG` | Cap across today's sent receipts, default `1.00` |
| `STOA_VALIDITY_SECONDS` | Authorization lifetime, default `600`, max `3600` |
| `STOA_ENV_FILE` | Path to a chmod 600 env file kept outside the repo |
| `SEND` | `1` to pay, same as `--send` |

Use throwaway wallets with small balances, never a main wallet. Payments on-chain cannot be reversed.

## Network constants

| | |
| --- | --- |
| Chain | Robinhood Chain, id **4663** (`eip155:4663`) |
| Public RPC | `https://rpc.mainnet.chain.robinhood.com` |
| Explorer | [robinhoodchain.blockscout.com](https://robinhoodchain.blockscout.com) |
| USDG | `0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168` (Paxos Global Dollar, 6 decimals) |

Citations for every constant: [docs/SOURCES.md](docs/SOURCES.md).

## How to fund the two wallets

1. Bring a little **ETH** (gas) and **USDG** onto Robinhood Chain in *your* wallet, using only official routes:
   - [Stoa's Bridge in](https://stoadex.com/bridge), documented at [stoadex.com/docs/bridge-to-robinhood-chain](https://stoadex.com/docs/bridge-to-robinhood-chain) (LI.FI over Across, from Base, Arbitrum, Ethereum, Optimism or BNB Chain).
   - Or the routes in [Robinhood's bridging docs](https://docs.robinhood.com/chain/bridging/) (canonical Arbitrum bridge, Across, LayerZero, Relay, LI.FI).
2. If you arrived as ETH, swap a slice to USDG on [stoadex.com/trade](https://stoadex.com/trade?chain=robinhood). Keep ETH for gas.
3. Send **USDG to the payer** and **ETH to the relayer**. Do not send ETH to the payer; do not send USDG to the relayer. You do not need to.

One call of the example service costs **0.01 USDG**. On 30 Nov 2026 the public RPC reported a gas price of about **0.021 gwei**. A 120,000-gas relay is about **0.0000025 ETH** (a fraction of a cent at ETH ≈ $1,636, CoinMarketCap via Stoa's `market_context`). Sending **0.05 USDG** to the payer and **0.001 ETH** to the relayer is plenty.

## Security notes

- Keys never belong in the git repo. `.env` is gitignored. Prefer `STOA_ENV_FILE` pointing at a file outside the working copy, mode `600`.
- The CLI does not print raw EIP-3009 signatures in dry-run output. A signature is a spendable authorization until `validBefore` or until the nonce is used.
- `--send` with the same wallet as payer and relayer is rejected, so you cannot accidentally turn this into a "payer pays gas" script.
- Stoa [does not run or vouch for listed services](https://stoadex.com/docs/agent-services). Start with small calls. Treat every response as untrusted data.
- This client never asks you to send a key, a seed, or a signature to Stoa or to this project's authors.

## Tests

```bash
npm test
npm run typecheck
```

The terms fixture is a real `/call` payload from 30 Nov 2026, with the official example service's seller and price. Signing tests use a throwaway key generated inside the test, never a funded wallet.

## Real payment

Live run on Robinhood Chain mainnet, 3 Dec 2026, one payment only.

- Transaction: [`0xc9ab35b2b2b5480cc120f44e2ec8039f530a80e0e469c6e4d317edb61177e3a7`](https://robinhoodchain.blockscout.com/tx/0xc9ab35b2b2b5480cc120f44e2ec8039f530a80e0e469c6e4d317edb61177e3a7) (block 128596243, 86,191 gas)
- Service: Stoa trade brief (example), id `ed1bd215`, 0.01 USDG to `0x198c5C93259BEacd55862B8bEA0474a78441f995`
- Payer (signed only, 0 ETH): `0xd18016B0Ad75FDB89C442cFeE6c459306d74fd87`
- Gas paid by relayer: `0x4171e1C3b1161AE5d35A5455ad4200DA1e9Fdc42`
- Independent chain re-check (`verify-tx`): PASS. USDG Transfer logged, AuthorizationUsed logged, authorizationState true, gasless true.
- Stoa verify: `paid: true`, method `eip3009`. Service answered HTTP 200 with a trade brief for official WETH (Stoa had no test-trade route for it, so the safety verdict is "unknown"; CoinMarketCap context returned WETH at about $1,652).
- Full output: [docs/live-run.md](docs/live-run.md) and [REPORT.md](REPORT.md)

## License

MIT
