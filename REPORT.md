# stoa-pay run report

## Result: real USDG payment delivered

- Service: Stoa trade brief (example) (ed1bd215), 0.01 USDG
- Tx: 0xc9ab35b2b2b5480cc120f44e2ec8039f530a80e0e469c6e4d317edb61177e3a7
- Explorer: https://robinhoodchain.blockscout.com/tx/0xc9ab35b2b2b5480cc120f44e2ec8039f530a80e0e469c6e4d317edb61177e3a7
- Payer (signs only): 0xd18016B0Ad75FDB89C442cFeE6c459306d74fd87
- Relayer (paid gas): 0x4171e1C3b1161AE5d35A5455ad4200DA1e9Fdc42
- Payee: 0x198c5C93259BEacd55862B8bEA0474a78441f995
- Nonce: 0xdd856b6e211c3e50f200bf70b221b072457064f1bd564fc55f5975b27488176a
- Independent chain re-check: PASS (Transfer + AuthorizationUsed + authorizationState, gasless=true, block 128596243, gas 86191)
- Service HTTP status: 200

### Service result

```json
{
  "token": "0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73",
  "safety": {
    "chain": "robinhood",
    "token": "0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73",
    "symbol": "WETH",
    "test": {
      "amountIn": "1000000000000000",
      "gas": "ETH",
      "buyOk": false,
      "sellOk": false,
      "buyTaxPct": null,
      "sellTaxPct": null,
      "roundTripPct": null,
      "why": "Stoa has no route to this token right now"
    },
    "creatorPct": null,
    "top10Pct": null,
    "verdict": "unknown",
    "notes": [
      "Stoa has no route to this token right now, so it could not be test-traded."
    ],
    "checkedAt": 1796260616,
    "privateSwap": {
      "app": "Gloam",
      "url": "https://www.gloam.trade/app/vault?tab=swap#from=USDG&to=ETH&amount=100&chain=robinhood&p=GGBxoioRYIoYBbJ0MzrR",
      "note": "Gloam is a separate app that swaps from a private balance; Stoa does not route it. The user reviews and confirms there."
    }
  },
  "market": {
    "market": {
      "totalMarketCapUsd": 2035551300000,
      "marketCapChange24hPct": -0.7722,
      "btcDominancePct": 58.46,
      "ethDominancePct": 9.942,
      "btcUsd": 59166.3,
      "ethUsd": 1655.81,
      "usdgUsd": 1.00018,
      "fearAndGreed": {
        "value": 11,
        "label": "Extreme fear",
        "updated": "2026-12-03T00:23:10.028Z"
      }
    },
    "tokens": [
      {
        "input": "0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73",
        "address": "0x0bd7d308f8e1639fab988df18a8011f41eacad73",
        "symbol": "WETH",
        "name": "WETH",
        "listedOnCmc": true,
        "priceUsd": 1652.29,
        "marketCapUsd": 59409253,
        "liquidityUsd": 17090105,
        "high24hUsd": 1682.38,
        "low24hUsd": 1646.34,
        "last24h": {
          "volumeUsd": 107566480,
          "trades": 169224,
          "buyers": 87042,
          "sellers": 82182,
          "priceChangePct": -0.6
        },
        "pools": 15,
        "cmcRiskLabel": "safe",
        "website": "https://weth.io/",
        "x": null,
        "source": "CoinMarketCap DEX data"
      }
    ],
    "note": "Context only, not advice. Prices here are CoinMarketCap's; the price a swap gets is the one quote returns. A low market cap or thin liquidity means a large trade moves the price a lot.",
    "source": "Data from CoinMarketCap (coinmarketcap.com)",
    "access": "CoinMarketCap Pro API"
  },
  "note": "A brief, not advice. Safety: Stoa's simulated buy and sell plus holders. Market: CoinMarketCap."
}
```
