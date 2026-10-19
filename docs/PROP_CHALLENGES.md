# Passing prop-firm challenges (Hypernova, Propr)

**Goal:** the highest pass rate per challenge bought, on assets listed on Hyperliquid. Optimised for passing only, not for the funded account.

**Two targets:**

- beat the firm's posted pass rates;
- see whether 90%+ is reachable, and over what time.

## Bottom line

| Account | Rules: target / daily / max DD | Posted 90-day pass rate | Manual bracket, ≤ 3 months | Bot, ≤ 12 months | Bot, ≤ 24 months |
|---|---|---|---|---|---|
| Hypernova Precision ($200) | 9% / 3% / 3% | 18.5% | **22%** (14%–32%) | **51%** (later starts: 96%) | **71%** |
| Hypernova Conservative ($500) | 10% / 3% / 6% | 19.4% | **29%** (21%–39%) | **63%** (later starts: 100%) | **97%** |
| Hypernova Standard ($675) | 10% / 4% / 7% | 31.9% | **33%** (25%–43%) | **77%** (later starts: 100%) | **97%** |
| Hypernova Aggressive | 10% / 5% / 8% | — | **39%** (31%–47%) | **85%** (later starts: 100%) | **100%** |
| Propr Turbo 1-Step | 9% / 3% / 3% | — | **22%** (14%–32%) | **51%** (later starts: 96%) | **71%** |
| Propr Pro 1-Step | 12% / 3% / 5% | — | **22%** (15%–30%) | **43%** (later starts: 98%) | **87%** |
| Propr Classic 1-Step | 10% / 3% / 6% | — | **29%** (21%–39%) | **63%** (later starts: 100%) | **97%** |
| Propr Classic 2-Step | 5%+10% / 5% / 8% trailing | — | **18%** (9%–29%) | **39%** (later starts: 91%) | **65%** |

- **Manual bracket ≤ 3 months:** attempts starting Jul 2024 onward. The bracket has no tuned parameters; its settings are fixed rules.
- **Bot columns:** attempts starting Jun 2022 – Jun 2024, including the 2022 bear market. These are the conservative figures.
  - The bot's risk setting was chosen on that same period.
  - "Later starts" (Jul 2024 onward) passed far more often, but the OI signal was partly tuned on 2025–26 data, so treat those as optimistic.
- **Full tables** below give every horizon from 1 to 24 months, with early, later and all-starts figures.

**1. In about a month, nothing gets near 90%. That's a law, not a shortfall.**

- With no edge, no strategy can pass more often than max drawdown ÷ (target + max drawdown):
  - 25% for 3% drawdown accounts;
  - 38% at 6%, 41% at 7% and 44% at 8%.

  This is the optional stopping theorem. A real edge only lifts that ceiling over enough time for the edge to show.
- **The manual bracket gets to that ceiling in about a month.** It beats the firms' posted pass rates where they're published:

  | Hypernova plan | Manual bracket, within 1–3 months | Posted 90-day rate | Verdict |
  |---|---|---|---|
  | Precision | 20–25% | 18.5% | Beats it |
  | Conservative | 27–38% | 19.4% | Beats it |
  | Standard | 31–45% | 31.9% | Beats it in 2022–24 starts; roughly ties it in 2024–26 starts |

**2. 90%+ is reachable, but it takes a bot and time.**

The 5-minute OI-momentum strategy (`docs/OI_MOMENTUM.md`), run in prop mode at 0.10–0.20% risk per trade:

| Accounts | Within 24 months, 2022–24 starts | Within 12 months, starts from Jul 2024 |
|---|---|---|
| 6–8% drawdown (Hypernova Conservative / Standard / Aggressive, Propr Classic) | **97–100%** | 100% |
| Propr Pro (12% target, 5% drawdown) | 87% | 98% |
| 3% drawdown (Hypernova Precision, Propr Turbo) | 71% | 96% |
| Propr Classic 2-Step | 65% | 91% |

- It needs to run continuously: entries must happen within minutes of a signal, so it can't be traded by hand.
- No horizon of a month or less gets close to 90% with either strategy.

## Strategy A — the manual "ceiling bracket" (≈ 10 minutes a day)

### Daily routine

Every day just after **00:00 UTC**, run the planner with the numbers from the prop dashboard:

```bash
node bin/prop-plan.js --challenge hypernova-standard --start 10000 --equity 10000
node bin/prop-plan.js --challenge hypernova-standard --start 10000 --equity 10340 --balance 10000 --open long,0.12,64250,61800,70100
```

It prints exactly one instruction:

- **Open one trade.** One trade, BTC by default, in the direction of BTC's 20-day trend, with a stop-loss and a take-profit. Place both as reduce-only orders immediately.
  - The **take-profit** is where this one trade finishes the challenge.
  - The **stop** loses just under 90% of the daily limit, so no single day can break the rules.
- **Move the stop.** If the open trade is in profit at midnight, the firm's daily reference rises, so the stop must rise too, or a reversal tomorrow could breach the daily limit.
- **Close.** When there is no room left to move the stop, take the profit.
- **Stalled.** When too little room is left above the floor, stop trading that account.

### Why this works

A bet whose take-profit lands on the target and whose stop lands on the floor is the zero-edge optimum: it reaches the ceiling without needing any edge.

- **The direction signal adds almost nothing.** A coin-flip direction passed just as often, and that is expected.
- **What raises the pass rate** is respecting the rules exactly: never breaching the daily limit, never losing to costs through overtrading.
- **Why most traders pass far less often** than the ceiling: they overtrade, pay costs, and hit the daily limit.

### Variants

- **Default bracket.** Passes or stalls within about 1–3 months, and gives the best pass rate over 3+ months.
- **Fast bracket** (`--fast`: stop at 0.75σ of a 1-day move, risk 70% of the daily limit). Most attempts finish inside a month. It is the best manual choice when you want an answer within 30 days, with a slightly lower final pass rate.

## Strategy B — the patient bot (OI momentum in prop mode)

```bash
node bin/momentum.js --prop hypernova-standard --start-balance 10000 --risk 0.001 --sizing half    # paper
node bin/momentum.js --prop hypernova-standard --start-balance 10000 --risk 0.001 --sizing half --mode live --i-understand
```

Prop mode runs the 5-minute OI-momentum strategy with challenge-aware risk:

| Control | What it does |
|---|---|
| Risk per trade | 0.10% (`--risk 0.001 --sizing half`) for the highest pass rate within 2 years; 0.15–0.20% (`--sizing flat`) to finish within about 12 months. A 1σ move over the 8-hour hold costs that much. |
| Size vs room above the floor | Full size while at least half the drawdown room is left, then scaled down toward the floor (`half` sizing). |
| Stop on every trade | 1.5σ of the hold. |
| Stop budget | If every stop filled at once, the loss would stay under half the daily limit. |
| Gross cap | 1.5× equity. |
| Daily pause | Pauses for the day at 90% of the daily limit. |
| Target | Flattens and stops the moment the target is reached. |

It needs a venue where a program can place orders: Hyperliquid itself, or a prop platform with an API. Check that the firm allows self-built bots; reviews say Hypernova does. It also needs a machine running 24/7.

## Full results

- **early:** attempts starting Jun 2022 – Jun 2024; settings were chosen on these.
- **later:** attempts starting Jul 2024 onward, with the same settings.
- **all:** every start date.
- **Bracket ranges** are 95% block-bootstrap intervals over start months.
- **n/a:** too few start dates (the 24-month "later" column would rest on about 4 months of starts).

#### Hypernova Precision ($200)

| Rules | |
|---|---|
| Target | 9% |
| Daily loss limit | 3% |
| Max drawdown | 3% (static) |
| Firm's posted 90-day pass rate | 19% |
| Zero-edge ceiling | 25% |

| Within | Manual setting | Manual (early / later / all) | Bot setting | Bot (early / later / all) |
|---|---|---|---|---|
| 1 month | fast bracket | 24% / 20% [14%–26%] / 22% | risk 0.50%, flat | 13% / 12% / 12% |
| 3 months | bracket | 25% / 22% [14%–32%] / 24% | risk 0.50%, flat | 23% / 51% / 37% |
| 6 months | bracket | 28% / 20% [13%–30%] / 24% | risk 0.20%, half | 30% / 74% / 50% |
| 12 months | bracket | 28% / 20% [11%–31%] / 25% | risk 0.10%, flat | 51% / 96% / 69% |
| 24 months | bracket | 28% / n/a / 25% | risk 0.10%, flat | 71% / n/a / 74% |

#### Hypernova Conservative ($500)

| Rules | |
|---|---|
| Target | 10% |
| Daily loss limit | 3% |
| Max drawdown | 6% (static) |
| Firm's posted 90-day pass rate | 19% |
| Zero-edge ceiling | 38% |

| Within | Manual setting | Manual (early / later / all) | Bot setting | Bot (early / later / all) |
|---|---|---|---|---|
| 1 month | fast bracket | 35% / 27% [19%–35%] / 31% | risk 0.50%, flat | 8% / 11% / 9% |
| 3 months | fast bracket | 38% / 29% [21%–39%] / 34% | risk 0.50%, flat | 15% / 48% / 32% |
| 6 months | fast bracket | 38% / 29% [20%–40%] / 34% | risk 0.20%, flat | 28% / 75% / 50% |
| 12 months | fast bracket | 38% / 30% [20%–44%] / 35% | risk 0.20%, flat | 63% / 100% / 77% |
| 24 months | fast bracket | 38% / n/a / 34% | risk 0.10%, half | 97% / n/a / 98% |

#### Hypernova Standard ($675)

| Rules | |
|---|---|
| Target | 10% |
| Daily loss limit | 4% |
| Max drawdown | 7% (static) |
| Firm's posted 90-day pass rate | 32% |
| Zero-edge ceiling | 41% |

| Within | Manual setting | Manual (early / later / all) | Bot setting | Bot (early / later / all) |
|---|---|---|---|---|
| 1 month | fast bracket | 43% / 31% [22%–39%] / 36% | risk 0.50%, cppi | 18% / 19% / 19% |
| 3 months | fast bracket | 43% / 33% [25%–43%] / 38% | risk 0.50%, flat | 37% / 61% / 49% |
| 6 months | bracket | 45% / 36% [25%–48%] / 41% | risk 0.20%, flat | 50% / 80% / 64% |
| 12 months | bracket | 45% / 37% [23%–52%] / 42% | risk 0.15%, flat | 77% / 100% / 86% |
| 24 months | bracket | 45% / n/a / 41% | risk 0.10%, half | 97% / n/a / 98% |

#### Hypernova Aggressive

| Rules | |
|---|---|
| Target | 10% |
| Daily loss limit | 5% |
| Max drawdown | 8% (static) |
| Firm's posted 90-day pass rate | — |
| Zero-edge ceiling | 44% |

| Within | Manual setting | Manual (early / later / all) | Bot setting | Bot (early / later / all) |
|---|---|---|---|---|
| 1 month | fast bracket | 47% / 37% [28%–45%] / 42% | risk 0.50%, cppi | 28% / 28% / 28% |
| 3 months | fast bracket | 47% / 39% [31%–47%] / 43% | risk 0.50%, flat | 51% / 67% / 59% |
| 6 months | fast bracket | 47% / 38% [29%–47%] / 43% | risk 0.30%, flat | 64% / 84% / 73% |
| 12 months | fast bracket | 47% / 37% [28%–48%] / 43% | risk 0.15%, flat | 85% / 100% / 91% |
| 24 months | fast bracket | 47% / n/a / 45% | risk 0.10%, half | 100% / n/a / 100% |

#### Propr Turbo 1-Step

| Rules | |
|---|---|
| Target | 9% |
| Daily loss limit | 3% |
| Max drawdown | 3% (static) |
| Firm's posted 90-day pass rate | — |
| Zero-edge ceiling | 25% |

| Within | Manual setting | Manual (early / later / all) | Bot setting | Bot (early / later / all) |
|---|---|---|---|---|
| 1 month | fast bracket | 24% / 20% [14%–26%] / 22% | risk 0.50%, flat | 13% / 12% / 12% |
| 3 months | bracket | 25% / 22% [14%–32%] / 24% | risk 0.50%, flat | 23% / 51% / 37% |
| 6 months | bracket | 28% / 20% [13%–30%] / 24% | risk 0.20%, half | 30% / 74% / 50% |
| 12 months | bracket | 28% / 20% [11%–31%] / 25% | risk 0.10%, flat | 51% / 96% / 69% |
| 24 months | bracket | 28% / n/a / 25% | risk 0.10%, flat | 71% / n/a / 74% |

#### Propr Pro 1-Step

| Rules | |
|---|---|
| Target | 12% |
| Daily loss limit | 3% |
| Max drawdown | 5% (static) |
| Firm's posted 90-day pass rate | — |
| Zero-edge ceiling | 29% |

| Within | Manual setting | Manual (early / later / all) | Bot setting | Bot (early / later / all) |
|---|---|---|---|---|
| 1 month | fast bracket | 25% / 20% [13%–27%] / 23% | risk 0.50%, cppi | 4% / 9% / 6% |
| 3 months | fast bracket | 29% / 22% [15%–30%] / 26% | risk 0.50%, cppi | 8% / 28% / 18% |
| 6 months | bracket | 29% / 21% [11%–34%] / 26% | risk 0.20%, flat | 15% / 62% / 37% |
| 12 months | bracket | 30% / 20% [9%–34%] / 26% | risk 0.20%, flat | 43% / 98% / 64% |
| 24 months | bracket | 30% / n/a / 28% | risk 0.10%, half | 87% / n/a / 89% |

#### Propr Classic 1-Step

| Rules | |
|---|---|
| Target | 10% |
| Daily loss limit | 3% |
| Max drawdown | 6% (static) |
| Firm's posted 90-day pass rate | — |
| Zero-edge ceiling | 38% |

| Within | Manual setting | Manual (early / later / all) | Bot setting | Bot (early / later / all) |
|---|---|---|---|---|
| 1 month | fast bracket | 35% / 27% [19%–35%] / 31% | risk 0.50%, flat | 8% / 11% / 9% |
| 3 months | fast bracket | 38% / 29% [21%–39%] / 34% | risk 0.50%, flat | 15% / 48% / 32% |
| 6 months | fast bracket | 38% / 29% [20%–40%] / 34% | risk 0.20%, flat | 28% / 75% / 50% |
| 12 months | fast bracket | 38% / 30% [20%–44%] / 35% | risk 0.20%, flat | 63% / 100% / 77% |
| 24 months | fast bracket | 38% / n/a / 34% | risk 0.10%, half | 97% / n/a / 98% |

#### Propr Classic 2-Step

| Rules | |
|---|---|
| Target | 5% then 10% |
| Daily loss limit | 5% |
| Max drawdown | 8% (trailing) |
| Firm's posted 90-day pass rate | — |
| Zero-edge ceiling | 27% |

| Within | Manual setting | Manual (early / later / all) | Bot setting | Bot (early / later / all) |
|---|---|---|---|---|
| 1 month | fast bracket | 14% / 13% [8%–19%] / 14% | risk 0.50%, flat | 9% / 8% / 8% |
| 3 months | bracket | 16% / 18% [9%–29%] / 17% | risk 0.50%, flat | 17% / 39% / 28% |
| 6 months | bracket | 16% / 14% [6%–24%] / 15% | risk 0.50%, flat | 17% / 59% / 36% |
| 12 months | bracket | 16% / 9% [3%–17%] / 13% | risk 0.15%, flat | 39% / 91% / 59% |
| 24 months | bracket | 16% / n/a / 15% | risk 0.10%, cppi | 65% / n/a / 70% |

## How this was tested

### Simulator (`src/research/challenge.js`)

- **Starts:** an attempt starts every 2 days from June 2022, about 790 per challenge across 2022–2026, on 5-minute candles of 20 liquid coins (Binance perps, the same coins trade on Hyperliquid).
- **Fills and costs:** 6 bp per side, plus funding. Stops fill at the stop price plus 10 bp, or at the open if price gaps through. Take-profits fill at the limit price.
- **Breaches:** checked on the **worst** price inside every 5-minute bar, with all positions at their worst at once.
- **Daily reference:** the closed **balance** at 00:00 UTC, or equity if that is higher, as the firms' rulebooks describe. An open losing position held over midnight keeps counting against the daily limit.
- **Target:** counts after paying to close everything.

### Selection vs later period

Settings were chosen on attempts starting Jun 2022 – Jun 2024 and reported on attempts starting Jul 2024 onward. Overlapping attempts share market paths, so the ranges are a block bootstrap over start months.

### Validation (`test/prop.test.js`)

On a zero-drift random walk, the bracket plan passes at the theoretical ceiling (within sampling error). That confirms the simulator neither invents nor destroys edge.

## What can go wrong

- **The rules are second-hand.** Hypernova's and Propr's rulebooks could not be fetched from this environment, so the numbers above come from review sites (October 2026). Re-check the live rules:
  - daily-limit reference and reset time;
  - static vs trailing drawdown;
  - leverage caps;
  - fees.

  Update `src/core/prop-rules.js` and re-run `bin/prop-challenge.js`.
- **Hypernova fills are simulated.** Its own slippage and fees may differ from the 6 bp assumed.
- **Strategy-switch rule.** Reviews report that Hypernova can deny a payout if you change strategy after passing. A pass-only strategy may therefore not be safe on the funded account. Read the funded-stage terms before relying on it.
- **Banned conduct.** Bought or shared "evaluation EAs", copy trading and cross-account hedging (opposite trades on two challenges) are banned. Everything here is your own strategy on one account.
- **History.** It covers 2022–2026. The bot's edge was found and tuned on this data. Attempts starting in 2022, a bear market, passed far less often than later ones.
- **Expected cost per pass** = fee ÷ pass rate. For example, Hypernova Standard at $675:
  - manual bracket ≈ $675 ÷ 0.35 ≈ $1,900 per pass, within weeks;
  - patient bot ≈ $675 ÷ 0.97 ≈ $700 per pass, but over up to two years.

Not financial advice.
