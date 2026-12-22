# Funding spread (delta neutral, multi-venue)

## Frozen rules (committed before the out-of-sample test)

Chosen on 32 assets: the ~20 highest-volume crypto perps on Hyperliquid, plus the stock and commodity perps
downloaded so far. Tested unchanged on crypto perps whose data had not been downloaded when these rules were committed.

- Venues: Hyperliquid, Binance USD-M, Lighter. Hourly data, 2026-05-28 to 2026-11-30.
- Signal: for each asset and venue, the median over the last 14 days of the daily average funding rate, annualised.
- Trade: long the venue with the lowest signal, short the venue with the highest, equal dollars.
- Enter when the gap, minus round-trip cost spread over 14 days, exceeds 6% a year. Exit when the gap falls below 2%.
- At most 10 assets, 1/10 of the book each. One decision a day, using data one hour old.
- Cost per side, fee plus slippage: Hyperliquid 5.5 bp (builder stock markets 1.9 bp), Binance 6 bp, Lighter 1.5 bp.

In-sample result: 6.1% a year per $1 of leg notional, Sharpe 3.4, max drawdown 0.75%.

## Results

All returns are a year, per $1 of leg notional (long $1, short $1), after costs. Period: June to November 2026.

| Test | Net return | Sharpe | Max drawdown |
|---|---|---|---|
| In-sample, 32 assets, 3 venues | 6.1% | 3.4 | 0.8% |
| **Out-of-sample, 85 unseen crypto perps, frozen rules** | **8.7%** | 3.1 | 1.0% |
| Same, with slippage measured in live books | 6.8% | 2.3 | 1.1% |
| Same, plus markets above $0.5M a day only | 4.8% | 3.6 | 0.6% |
| All unseen assets, Hyperliquid + Lighter only, realistic costs | 3.9% | 4.0 | 0.4% |
| All assets, Hyperliquid + Lighter only, realistic costs | 6.4% | 5.7 | 0.6% |
| All assets, 3 venues, realistic costs | 7.7% | 5.1 | 0.5% |

Return on cash, Hyperliquid + Lighter, all assets, cash split evenly between the venues:

| Leverage per venue | Return on cash | Max drawdown |
|---|---|---|
| 2x | 6.1% | 0.6% |
| 3x | 9.2% | 0.9% |
| 5x | 15.5% | 1.4% |

These use all assets, including the ones the rules were chosen on. On unseen assets alone, expect about 60% of that.

## Longer history: Hyperliquid vs Binance, July 2023 to November 2026

Same signal, 14 large crypto perps, 5 slots, Hyperliquid and Binance only. Totals per $1 of leg notional, after costs:

| 2023 (Jul to Dec) | 2024 | 2025 | 2026 (to Nov) |
|---|---|---|---|
| 11.4% | 15.6% | 4.0% | 2.4% |

- Positive every year, but **shrinking**: the average funding gap between the two venues fell from 12.6% a year in 2024 to 2.6% in 2026.
- The October 2025 crash cost 0.17% on its worst day. Hyperliquid's price in this test is inferred from its published premium,
  which understates price risk, so the drawdowns are too small and no Sharpe ratio is quoted.
- Real 4-hour closes since September 2024 never differ by more than 0.8% between the venues on these coins, crash included.
- The coins are today's large ones, so failed coins are missing.

## Running it

```bash
node bin/funding-spread.js --scan     # today's ranking; the first run takes a few minutes
node bin/funding-spread.js            # paper bot: marks hourly, decides once a day
node bin/funding-spread.js --once     # one pass, for cron
```

Paper trading only: there is no live order code for this strategy. It fills against the live books of both venues
and applies the 6% entry hurdle with the cost those books charge. State is kept in `state/spread/`.

## Known limits

- The main results cover six months without a market-wide crash. The longer test covers only large coins on two venues.
- The edge has been shrinking since 2024. If the scanner shows few trades for weeks, it may be gone.
- Hourly closes: a liquidation or a price gap inside the hour is not simulated.
- Auto-deleveraging can close the winning leg in a crash and leave the other leg exposed.
- A zero-fee Lighter standard account and Hyperliquid's base fee tier are assumed. Lighter blocks some countries.
- Opportunities rotate. On 22 December 2026 only 4 of 10 slots passed the entry hurdle.
- Capacity is small. Most of the gaps are in markets trading a few million dollars a day.

## Ideas tested and rejected

| Idea | Result |
|---|---|
| Market making, four venue combinations | About −1 to −4 bp per $ traded (two hours of live books, one evening) |
| Fast spread trading between venues | About −4 bp a trade with realistic delays (same sample, 841 to 10,801 trades per setting) |
| Hourly reversal across stocks | About zero when priced on a second venue; the apparent profit was bid-ask bounce |
| Pairs of related stocks | About zero once a stock-split artefact is removed |
| Short a 3x bull ETF and its 3x bear twin | −5% annualised over 27 days |
