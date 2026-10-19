// Prop-firm challenge simulator.
//
// Replays a strategy on 5-minute bars under a firm's rules and reports whether
// each attempt PASSES (equity reaches the profit target), FAILS (equity touches
// the max-drawdown floor or the daily loss limit), or is still running at a
// horizon. Attempts start every day, so pass rates come from hundreds of
// overlapping real-market paths, not from a single backtest.
//
// Conservative by construction:
//  - breaches are checked against the WORST price inside every 5-minute bar
//    (each position at its adverse extreme at the same time);
//  - the daily loss reference at 00:00 UTC is the HIGHER of balance and equity;
//  - the target only counts at a bar close, after paying to close everything;
//  - costs are charged on every fill, funding at every settlement, and stop
//    orders fill at the stop price minus extra slippage.

const MIN = 60_000, BAR = 5 * MIN, H = 3600_000, DAY = 24 * H;

import { CHALLENGES, zeroEdgeCeiling } from "../core/prop-rules.js";
export { CHALLENGES, zeroEdgeCeiling };

/**
 * One attempt.
 *  m5: 5-minute matrix {ids, t, c, h, l, fund}
 *  strategy.decide(k, ctx) → null | { targets: {asset: notional/equity (signed)}, stops?: {asset: price} }
 *     called at each decision bar (strategy.isDecision(k)); ctx = {equity, balance, start, floor, dayRef, rule, phase, daysIn}
 *  returns {result: "pass"|"fail"|"open", days, reason, maxDD}
 */
export function runAttempt(m5, strategy, rule, k0, opts = {}) {
  const { costBps = 6, stopSlipBps = 10, maxDays = 365, band = 0.25, passAt = "bar", dailyRef = "max" } = opts;
  const c = costBps / 1e4, ss = stopSlipBps / 1e4;
  const kEnd = Math.min(m5.t.length - 1, k0 + Math.round(maxDays * 288));
  let phase = 0, startBal = 1;
  let cash = 1;
  const pos = new Map(); // a -> {q, entry, stop}
  let hwm = 1, dayRef = 1, dayHalt = false;
  let worstFromStart = 0;
  const eqAt = (k, which) => {
    let e = cash;
    for (const [a, p] of pos) {
      const px = which === "worst" ? (p.q > 0 ? m5.l[a][k] : m5.h[a][k]) : m5.c[a][k];
      e += p.q * (px > 0 ? px : p.last);
    }
    return e;
  };
  const balance = () => { let b = cash; for (const p of pos.values()) b += p.q * p.entry; return b; };
  const trade = (a, dq, px, extra = 0) => {
    if (!dq) return;
    cash -= dq * px + Math.abs(dq) * px * (c + extra);
    const p = pos.get(a) || { q: 0, entry: px, last: px, stop: null };
    const nq = p.q + dq;
    if (p.q === 0 || Math.sign(p.q) === Math.sign(dq)) p.entry = (p.entry * Math.abs(p.q) + px * Math.abs(dq)) / Math.abs(nq);
    else if (Math.sign(nq) !== Math.sign(p.q) && nq !== 0) p.entry = px;
    // realised P&L on the reduced part moves from "entry" into cash implicitly via balance()
    p.q = Math.abs(nq) < 1e-15 ? 0 : nq;
    if (p.q === 0) pos.delete(a); else pos.set(a, p);
  };
  const flatten = (k) => { for (const [a, p] of [...pos]) trade(a, -p.q, m5.c[a][k] > 0 ? m5.c[a][k] : p.last); };

  for (let k = k0; k <= kEnd; k++) {
    const t = m5.t[k];
    // 00:00 UTC: new daily reference
    if (t % DAY === 0) {
      const e = eqAt(k - 1, "close");
      // "max": higher of balance and equity (strictest); "balance": closed balance only (rulebook wording)
      dayRef = dailyRef === "balance" ? balance() : Math.max(e, balance());
      dayHalt = false;
    }
    // funding settled in this bar
    for (const [a, p] of pos) { const f = m5.fund[a]?.[k]; if (f) cash -= p.q * (m5.c[a][k] || p.last) * f; }
    // exchange stop orders (checked before take-profits: worst case when both are inside one bar)
    for (const [a, p] of [...pos]) {
      if (p.stop == null) continue;
      const hit = p.q > 0 ? m5.l[a][k] <= p.stop : m5.h[a][k] >= p.stop;
      if (hit) {
        const o = m5.o?.[a]?.[k];
        const px = p.q > 0 ? Math.min(p.stop, o > 0 ? o : p.stop) : Math.max(p.stop, o > 0 ? o : p.stop); // gap through the stop fills at the open
        trade(a, -p.q, px, ss);
      }
    }
    // take-profit limit orders (fill at the limit price, maker-like: no slippage)
    for (const [a, p] of [...pos]) {
      if (p.tp == null) continue;
      const hit = p.q > 0 ? m5.h[a][k] >= p.tp : m5.l[a][k] <= p.tp;
      if (hit) trade(a, -p.q, p.tp, -c / 2); // maker fee ≈ half the taker cost
    }
    // breach checks on the worst intrabar equity
    const floor = rule.ddType === "trailing" ? hwm * (1 - rule.maxDD) : startBal * (1 - rule.maxDD);
    const worst = eqAt(k, "worst");
    worstFromStart = Math.max(worstFromStart, 1 - worst / startBal);
    if (worst <= floor) return { result: "fail", reason: "max drawdown", days: (t - m5.t[k0]) / DAY, phase };
    if (worst <= dayRef * (1 - rule.dailyLoss)) {
      if (opts.debug) opts.debug({ t, worst, dayRef, eqPrev: eqAt(k - 1, "close"), pos: [...pos].map(([a, p]) => ({ a, q: p.q, entry: p.entry, stop: p.stop, c: m5.c[a][k], l: m5.l[a][k], h: m5.h[a][k], val: p.q * m5.c[a][k] })) });
      return { result: "fail", reason: "daily loss", days: (t - m5.t[k0]) / DAY, phase };
    }
    for (const [a, p] of pos) if (m5.c[a][k] > 0) p.last = m5.c[a][k];
    const eq = eqAt(k, "close");
    hwm = Math.max(hwm, eq);
    // target: counts after paying to close everything
    let closeCost = 0; for (const [a, p] of pos) closeCost += Math.abs(p.q) * p.last * c;
    const atCheck = passAt === "bar" || strategy.isDecision(k);
    if (atCheck && eq - closeCost >= startBal * (1 + rule.phases[phase])) {
      flatten(k);
      phase++;
      if (phase >= rule.phases.length) return { result: "pass", days: (t + BAR - m5.t[k0]) / DAY, phase };
      // next phase: fresh account at the starting balance
      cash = 1; startBal = 1; hwm = 1; dayRef = 1; pos.clear();
      continue;
    }
    if (dayHalt) continue;
    // strategy-side daily guard (optional)
    if (strategy.dailyStop && eq <= dayRef * (1 - rule.dailyLoss * strategy.dailyStop)) { flatten(k); dayHalt = true; continue; }
    if (!strategy.isDecision(k)) continue;
    const ctx = { equity: eq, balance: balance(), start: startBal, floor, dayRef, rule, phase, daysIn: (t - m5.t[k0]) / DAY, positions: pos };
    const d = strategy.decide(k, ctx);
    if (strategy.dead && pos.size === 0) return { result: "open", reason: "stalled", days: (t - m5.t[k0]) / DAY, phase };
    if (!d) continue;
    const tg = d.targets || {};
    for (const a of new Set([...pos.keys(), ...Object.keys(tg)])) {
      const px = m5.c[a][k];
      if (!(px > 0)) continue;
      const cur = pos.get(a)?.q || 0;
      const want = ((tg[a] || 0) * eq) / px;
      if (cur && want && Math.sign(cur) === Math.sign(want) && Math.abs(want - cur) < band * Math.abs(want)) { const p = pos.get(a); if (d.stops?.[a] != null) p.stop = d.stops[a]; if (d.tps?.[a] != null) p.tp = d.tps[a]; continue; }
      trade(a, want - cur, px);
      if (pos.has(a)) { const p = pos.get(a); p.stop = d.stops?.[a] ?? p.stop ?? null; p.tp = d.tps?.[a] ?? p.tp ?? null; }
    }
  }
  return { result: "open", days: (m5.t[kEnd] - m5.t[k0]) / DAY, phase };
}

/**
 * Attempts starting at 00:00 UTC every `everyDays` days in [from, to). Pass/fail/open
 * shares at each horizon count only attempts whose full horizon fits in the data.
 */
export function evaluate(m5, makeStrategy, rule, { from, to = Infinity, everyDays = 1, horizonsDays = [30, 90, 180, 365], ...opts } = {}) {
  const starts = [];
  const tEnd = m5.t[m5.t.length - 1];
  for (let k = 0; k < m5.t.length; k++) {
    const t = m5.t[k];
    if (t < from || t >= to) continue;
    if (t % (everyDays * DAY) !== 0) continue;
    starts.push(k);
  }
  const maxH = Math.max(...horizonsDays);
  const res = starts.map((k0) => ({ t0: m5.t[k0], ...runAttempt(m5, makeStrategy(), rule, k0, { ...opts, maxDays: Math.min(maxH, (tEnd - m5.t[k0]) / DAY) }) }));
  const byH = {};
  for (const Hd of horizonsDays) {
    const eligible = res.filter((r) => r.t0 + Hd * DAY <= tEnd);
    const n = eligible.length;
    const pass = eligible.filter((r) => r.result === "pass" && r.days <= Hd).length;
    const fail = eligible.filter((r) => r.result === "fail" && r.days <= Hd).length;
    byH[Hd] = { n, pass: n ? pass / n : NaN, fail: n ? fail / n : NaN, open: n ? (n - pass - fail) / n : NaN };
  }
  const passed = res.filter((r) => r.result === "pass").map((r) => r.days).sort((a, b) => a - b);
  const fails = res.filter((r) => r.result === "fail");
  return {
    attempts: res.length, byH,
    medianDaysToPass: passed.length ? passed[Math.floor(passed.length / 2)] : NaN,
    failReasons: { maxDD: fails.filter((r) => r.reason === "max drawdown").length, daily: fails.filter((r) => r.reason === "daily loss").length },
    results: res,
  };
}

export { MIN, BAR, H, DAY };

/**
 * Pass/fail shares at each horizon for attempts starting in [from, to), with a 95% interval
 * from a block bootstrap over start MONTHS: attempts that start close together share the
 * same market path, so they are resampled together rather than counted as independent.
 */
export function summarize(results, tEnd, { from = -Infinity, to = Infinity, horizonsDays = [30, 90, 180, 365], boot = 400, seed = 7 } = {}) {
  let s = seed >>> 0;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const out = {};
  for (const Hd of horizonsDays) {
    const el = results.filter((r) => r.t0 >= from && r.t0 < to && r.t0 + Hd * DAY <= tEnd);
    const passOf = (r) => (r.result === "pass" && r.days <= Hd ? 1 : 0);
    const failOf = (r) => (r.result === "fail" && r.days <= Hd ? 1 : 0);
    const n = el.length;
    if (!n) { out[Hd] = { n: 0 }; continue; }
    const months = new Map();
    for (const r of el) { const key = new Date(r.t0).toISOString().slice(0, 7); (months.get(key) || months.set(key, []).get(key)).push(r); }
    const blocks = [...months.values()];
    const rates = [];
    for (let b = 0; b < boot; b++) {
      let p = 0, m = 0;
      for (let i = 0; i < blocks.length; i++) { const blk = blocks[Math.floor(rnd() * blocks.length)]; for (const r of blk) { p += passOf(r); m++; } }
      rates.push(p / m);
    }
    rates.sort((a, b) => a - b);
    out[Hd] = {
      n, months: blocks.length,
      pass: el.reduce((q, r) => q + passOf(r), 0) / n,
      fail: el.reduce((q, r) => q + failOf(r), 0) / n,
      lo: rates[Math.floor(boot * 0.025)], hi: rates[Math.floor(boot * 0.975)],
    };
    out[Hd].open = 1 - out[Hd].pass - out[Hd].fail;
  }
  return out;
}
