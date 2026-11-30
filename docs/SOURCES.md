# Official sources

Every network and token constant in this repository comes from a public official page, opened 30 November 2026. Nothing here is inferred from a screenshot or a third-party chain list.

## Robinhood Chain

| Fact | Value | Source |
| --- | --- | --- |
| Chain ID | 4663 | [Connecting to Robinhood Chain](https://docs.robinhood.com/chain/connecting/), [Robinhood support](https://robinhood.com/us/en/support/articles/robinhood-chain-mainnet/) |
| Public RPC | `https://rpc.mainnet.chain.robinhood.com` | same pages; also [Stoa's swap guide](https://stoadex.com/docs/swap-robinhood-chain) |
| Explorer | `https://robinhoodchain.blockscout.com` | same pages |
| Gas token | ETH | same pages |
| Canonical USDG | `0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168` | [Robinhood token contracts](https://docs.robinhood.com/chain/contracts/), [Paxos USDG mainnet](https://docs.paxos.com/guides/stablecoin/usdg/mainnet) |
| Canonical WETH | `0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73` | [Robinhood token contracts](https://docs.robinhood.com/chain/contracts/) |
| Bridging | Canonical Arbitrum bridge, Across, LayerZero, Relay, LI.FI | [Robinhood bridging](https://docs.robinhood.com/chain/bridging/), [Stoa bridge-in guide](https://stoadex.com/docs/bridge-to-robinhood-chain) |

On-chain checks from the public RPC on 30 Nov 2026: `eth_chainId` = `0x1237` (4663); USDG `name()` = `Global Dollar`, `symbol()` = `USDG`, `decimals()` = 6. That matches the EIP-712 domain Stoa returns in `/call` (`Global Dollar`, version `1`, chain 4663, the same contract).

## Stoa agent services

| Fact | Source |
| --- | --- |
| Protocol (list, `/call`, pay, `X-Stoa-Pay`, `/verify`, x402 / EIP-3009) | [stoadex.com/docs/agent-services](https://stoadex.com/docs/agent-services) |
| Directory API | `GET https://stoadex.com/api/v1/services` |
| MCP tools `agent_services`, `buy_agent_service` | `https://stoadex.com/mcp` |
| Official examples `pay-gasless.mjs` and `buy-a-call.mjs` | Linked from those docs; read from the signed Twigpine mirror of [github.com/StoaDex/Stoa](https://github.com/StoaDex/Stoa) at [explorer.twigpine.com/…/stoa](https://explorer.twigpine.com/repos/z6Mkogs4MbcB3pBnpQygxpgWtt6LTJSCbmpiBhRBHgHvnMRt/stoa) (commit `11d0828903fd4c120b99d9baed90d0505b79d252`, pushed 27 Nov 2026) |
| Example service implementation | `web/app/api/v1/services/example/brief/route.ts` in the same repository |
| $STOA token | `0x13E6993417616De724F2b337D65063f229e96718` from [stoadex.com/open](https://stoadex.com/open) |
| Bridge / swap UI | [stoadex.com/bridge](https://stoadex.com/bridge), [stoadex.com/trade](https://stoadex.com/trade) |

This project is a buyer-side client. It does not fork Stoa's contracts. It talks to the public HTTP API and submits `USDG.transferWithAuthorization` on Robinhood Chain, exactly as the docs describe.
