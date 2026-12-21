# Research scripts, December 2026

Working scripts behind `docs/FUNDING_SPREAD.md`, kept as they were run. They read and write `hl/` and `bn/` in the current directory (not committed).

- Data: `survey.py` (market list), `dl*.py` (Hyperliquid, Lighter, Binance history), `rec_*.py` (live book and trade recorders).
- Funding spread: `strat.py` holds the frozen rules; `tri2.py`, `rob.py`, `gl.py` are the earlier version, robustness and glitch checks.
- `seen-before-freeze.txt`: assets whose data was available when the rules were frozen. Everything else is out of sample.
- Ideas that failed: `arb.py` (cross-venue spread trading), `xmm.py` (market making), `rev.py` (stock reversal), `slow.py` (related pairs), `lev.py` (bull plus bear ETF).
