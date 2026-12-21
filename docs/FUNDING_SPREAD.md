# Funding spread (delta neutral, multi-venue)

## Frozen rules (committed before the out-of-sample test)

Chosen on 32 assets: the ~20 highest-volume crypto perps on Hyperliquid, plus the stock and commodity perps
downloaded so far. To be tested unchanged on every other crypto perp listed on both Hyperliquid and Binance.

- Venues: Hyperliquid, Binance USD-M, Lighter. Hourly data, 2026-05-28 to 2026-11-30.
- Signal: for each asset and venue, the median over the last 14 days of the daily average funding rate, annualised.
- Trade: long the venue with the lowest signal, short the venue with the highest, equal dollars.
- Enter when the gap, minus round-trip cost spread over 14 days, exceeds 6% a year. Exit when the gap falls below 2%.
- At most 10 assets, 1/10 of the book each. One decision a day, using data one hour old.
- Cost per side, fee plus slippage: Hyperliquid 5.5 bp (builder stock markets 1.9 bp), Binance 6 bp, Lighter 1.5 bp.

In-sample result: 6.1% a year per $1 of leg notional, Sharpe 3.4, max drawdown 0.75%.
