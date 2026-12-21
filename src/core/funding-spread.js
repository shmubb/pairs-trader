// Funding spread: hold the same asset long on the venue where funding is lowest and
// short on the venue where it is highest. Delta neutral; the income is the funding gap.
// Rules and evidence: docs/FUNDING_SPREAD.md. Pure functions, shared by scanner and engine.

const H = 3600_000, YEAR_H = 8760;

export const SPREAD_DEFAULTS = {
  days: 14,            // look-back for the signal
  enter: 0.06,         // annual gap needed to open, after costs
  exit: 0.02,          // close when the annual gap falls below this
  slots: 10,           // max assets held at once
  holdCostDays: 14,    // round-trip cost is spread over this many days when ranking
  minCoverage: 0.8,    // share of days that must have data
};

/** Fee + slippage for one fill, in bp. `asset` like "ETH" or "xyz:NVDA". */
export function sideCostBps(venue, asset) {
  if (venue === "hyperliquid") return !asset.includes(":") ? 5.5 : asset === "xyz:GOLD" ? 9.5 : 1.9;
  if (venue === "binance") return 6;
  if (venue === "lighter") return 1.5;
  throw new Error(`no cost model for venue ${venue}`);
}

function median(xs) {
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * Typical annualised funding: median over the last `days` of each day's average hourly rate.
 * The median ignores short spikes, which otherwise lure the strategy into funding that is already gone.
 * rows: [{t: settlement ms, rate}]; periodH: hours between settlements (1 on HL and Lighter, 8/4/1 on Binance).
 */
export function fundingSignal(rows, now, { days = SPREAD_DEFAULTS.days, minCoverage = SPREAD_DEFAULTS.minCoverage, periodH = 1 } = {}) {
  const sum = new Array(days).fill(0), n = new Array(days).fill(0);
  for (const r of rows) {
    const d = Math.floor((now - r.t) / (24 * H));
    if (d < 0 || d >= days || r.t > now) continue;
    sum[d] += r.rate; n[d]++;
  }
  const want = 24 / periodH, daily = [];
  for (let d = 0; d < days; d++) if (n[d] >= want * 0.8) daily.push((sum[d] / n[d]) / periodH * YEAR_H);
  return daily.length >= days * minCoverage ? median(daily) : NaN;
}

/** Best long/short venue pair for each asset. signals: {asset: {venue: annual rate}}. Sorted by gap after costs. */
export function rankSpreads(signals, { holdCostDays = SPREAD_DEFAULTS.holdCostDays, cost = sideCostBps } = {}) {
  const out = [];
  for (const [asset, byVenue] of Object.entries(signals)) {
    const v = Object.entries(byVenue).filter(([, s]) => Number.isFinite(s)).sort((a, b) => a[1] - b[1]);
    if (v.length < 2) continue;
    const [long, lo] = v[0], [short, hi] = v[v.length - 1];
    const drag = ((cost(long, asset) + cost(short, asset)) / 1e4) * (365 / holdCostDays);
    out.push({ asset, long, short, gap: hi - lo, net: hi - lo - drag });
  }
  return out.sort((a, b) => b.net - a.net);
}

/** One daily decision. held: [{asset, long, short}]. Returns {close: [asset], open: [ranked entry]}. */
export function decideSpreads(held, signals, params = {}) {
  const p = { ...SPREAD_DEFAULTS, ...params };
  const close = held.filter((h) => {
    const s = signals[h.asset] || {}, gap = s[h.short] - s[h.long];
    return !Number.isFinite(gap) || gap < p.exit;
  }).map((h) => h.asset);
  const keep = new Set(held.map((h) => h.asset).filter((a) => !close.includes(a)));
  const open = rankSpreads(signals, p).filter((r) => r.net > p.enter && !keep.has(r.asset)).slice(0, Math.max(0, p.slots - keep.size));
  return { close, open };
}

/**
 * Compare one hour's price move on both venues. A split shows up as a huge jump (often an hour
 * apart), a real dislocation as a gap that is large but not absurd.
 */
export function classifyMove(retLong, retShort) {
  const big = (r) => Math.abs(Math.log(1 + r)) > 0.4;
  if (big(retLong) || big(retShort)) return "split-suspect";
  return Math.abs(retLong - retShort) > 0.05 ? "dislocation" : "ok";
}

/** Fill price for `usd` against book levels [[px, sz], ...] (best first); null when the book is too thin. */
export function walkBook(levels, usd) {
  let left = usd, coins = 0;
  for (const [px, sz] of levels) {
    const take = Math.min(left, px * sz);
    coins += take / px; left -= take;
    if (left <= 1e-9) return usd / coins;
  }
  return null;
}
