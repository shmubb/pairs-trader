// Manual-friendly strategy books for prop challenges. Every decision happens once a
// day at 00:00 UTC; orders are plain market orders with an attached stop. All signals
// are precomputed causally from data available at that daily close.

import { loadHourly } from "./intraday.js";
import { loadMatrix } from "./portfolio.js";
import { carryTrend, prepare } from "../core/xs-strategies.js";
import { BAR, DAY, H } from "./challenge.js";
import { planBracket, tightenStop, BRACKET_DEFAULTS } from "../core/prop-bracket.js";
import { propSizing } from "../core/prop-rules.js";

/** Daily OI-momentum triggers: at each 00:00 UTC close, coins whose 1-day or 3-day move ≥ zMin σ with OI up ≥ oiMin. */
export async function dailyOiSignals(ids, { zMin = 2.5, oiMin = 0.03, lookbacksH = [24, 72], holdH = 72, from = "2021-11-01" } = {}) {
  const m = await loadHourly(ids, { from });
  const out = new Map(); // close time (ms) → [{a, sigHold, z, dOi, L}]
  for (let k = 200; k < m.t.length; k++) {
    const close = m.t[k] + H;
    if (close % DAY !== 0) continue;
    const list = [];
    for (const a of m.ids) {
      const sig = m.sig[a][k], c1 = m.c[a][k], o1 = m.oi[a][k];
      if (!(sig > 0 && c1 > 0 && o1 > 0)) continue;
      for (const L of lookbacksH) {
        const c0 = m.c[a][k - L], o0 = m.oi[a][k - L];
        if (!(c0 > 0 && o0 > 0)) continue;
        const z = Math.log(c1 / c0) / (sig * Math.sqrt(L)), dOi = o1 / o0 - 1;
        if (z >= zMin && dOi >= oiMin) { list.push({ a, sigHold: sig * Math.sqrt(holdH), z, dOi, L }); break; }
      }
    }
    out.set(close, list);
  }
  return out;
}

/** Daily carry + trend target weights (fraction of equity, vol-targeted) keyed by close time. */
export async function dailyBookWeights(ids, params = {}) {
  const m = await loadMatrix(ids, { barH: 24, from: "2020-01-01" });
  prepare(m, {});
  const book = carryTrend({ minAdv: 0, ...params });
  const out = new Map();
  for (let j = 120; j < m.t.length; j++) out.set(m.t[j] + DAY, book({ k: j, m, ids: m.ids }));
  return out;
}

const isDaily = (m5) => (k) => (m5.t[k] + BAR) % DAY === 0;

/**
 * OI-momentum book: each trigger opens a long sized so a 1σ move over the hold costs
 * riskPerTrade × scale of equity, with an exchange stop stopSig σ below entry (and an
 * optional take-profit tpSig σ above); exit after holdH.
 * Clustering control: at most maxPos positions (strongest z first), and the total loss
 * if every stop fills at once stays ≤ stopBudget × the daily loss limit.
 */
export function oiBook(m5, signals, { riskPerTrade = 0.005, holdH = 72, stopSig = 1.5, tpSig = null, maxGross = 2, scale = 1, sizing = "flat", maxPos = 3, stopBudget = 0.8 } = {}) {
  return () => {
    const open = new Map(); // a → {until, frac, stop, tp}
    return {
      isDecision: isDaily(m5),
      decide(k, ctx) {
        const close = m5.t[k] + BAR;
        for (const [a, o] of [...open]) if (close >= o.until || !ctx.positions.has(a)) open.delete(a);
        const g = sizingFactor(sizing, ctx);
        const sigs = [...(signals.get(close) || [])].sort((x, y) => y.z - x.z);
        for (const s of sigs) {
          if (open.has(s.a)) { open.get(s.a).until = close + holdH * H; continue; }
          if (open.size >= maxPos) break;
          const px = m5.c[s.a][k];
          if (!(px > 0)) continue;
          open.set(s.a, { until: close + holdH * H, frac: (riskPerTrade * scale * g) / s.sigHold, stop: stopSig ? px * Math.exp(-stopSig * s.sigHold) : null, tp: tpSig ? px * Math.exp(tpSig * s.sigHold) : null });
        }
        // Loss if every stop fills from today's price; scale new sizes down to fit the budget.
        const budget = stopBudget * ctx.rule.dailyLoss; // as a fraction of equity
        let atRisk = 0;
        for (const [a, o] of open) { const px = m5.c[a][k]; atRisk += o.frac * (o.stop ? Math.max(0, 1 - o.stop / px) : 0.1); }
        const shrink = atRisk > budget ? budget / atRisk : 1;
        let gross = 0; const targets = {}, stops = {}, tps = {};
        for (const [a, o] of open) { const f = Math.min(o.frac * shrink, Math.max(0, maxGross - gross)); targets[a] = f; gross += f; if (o.stop) stops[a] = o.stop; if (o.tp) tps[a] = o.tp; }
        return { targets, stops, tps };
      },
    };
  };
}

/** Carry + trend book from precomputed daily weights, × scale, rebalanced every `everyDays` days. */
export function weightBook(m5, weights, { scale = 1, everyDays = 1, sizing = "flat" } = {}) {
  return () => ({
    isDecision: (k) => (m5.t[k] + BAR) % (everyDays * DAY) === 0,
    decide(k, ctx) {
      const w = weights.get(m5.t[k] + BAR);
      if (!w) return null;
      const g = sizingFactor(sizing, ctx);
      const targets = {};
      for (const a in w) if (m5.c[a]) targets[a] = w[a] * scale * g;
      return { targets };
    },
  });
}

/** Combine books (each decides on its own schedule; targets summed per coin). */
export function combine(m5, makers) {
  return () => {
    const parts = makers.map((mk) => mk());
    const last = parts.map(() => ({}));
    const lastStops = parts.map(() => ({}));
    const lastTps = parts.map(() => ({}));
    return {
      isDecision: (k) => parts.some((p) => p.isDecision(k)),
      decide(k, ctx) {
        let any = false;
        parts.forEach((p, i) => { if (p.isDecision(k)) { const d = p.decide(k, ctx); if (d) { last[i] = d.targets || {}; lastStops[i] = d.stops || {}; lastTps[i] = d.tps || {}; any = true; } } });
        if (!any) return null;
        const targets = {}, stops = {}, tps = {};
        last.forEach((t) => { for (const a in t) targets[a] = (targets[a] || 0) + t[a]; });
        lastStops.forEach((s) => Object.assign(stops, s));
        lastTps.forEach((s) => Object.assign(tps, s));
        return { targets, stops, tps };
      },
    };
  };
}

/** Zero-edge control: each day go long or short one random coin for `holdH`, same sizing and stops. */
export function randomBook(m5, { riskPerTrade = 0.005, holdH = 72, stopSig = 1.5, seed = 1, perDay = 0.25 } = {}) {
  let s = seed >>> 0;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  return () => {
    const open = new Map();
    return {
      isDecision: isDaily(m5),
      decide(k, ctx) {
        const close = m5.t[k] + BAR;
        for (const [a, o] of [...open]) if (close >= o.until || !ctx.positions.has(a)) open.delete(a);
        if (rnd() < perDay) {
          const a = m5.ids[Math.floor(rnd() * m5.ids.length)];
          // σ over the hold from the last 7 days of 5-minute returns
          let ss = 0, n = 0;
          for (let i = k - 2016; i < k; i++) { const c0 = m5.c[a][i], c1 = m5.c[a][i + 1]; if (c0 > 0 && c1 > 0) { const r = Math.log(c1 / c0); ss += r * r; n++; } }
          const sigHold = Math.sqrt((ss / Math.max(n, 1)) * holdH * 12);
          const px = m5.c[a][k], dir = rnd() < 0.5 ? 1 : -1;
          if (px > 0 && sigHold > 0 && !open.has(a)) open.set(a, { until: close + holdH * H, frac: dir * riskPerTrade / sigHold, stop: px * Math.exp(-dir * stopSig * sigHold) });
        }
        const targets = {}, stops = {};
        for (const [a, o] of open) { targets[a] = o.frac; stops[a] = o.stop; }
        return { targets, stops };
      },
    };
  };
}

/** Rule-aware size multiplier (see propSizing in src/core/prop-rules.js). */
export function sizingFactor(mode, ctx) {
  return propSizing(mode, { equity: ctx.equity, floor: ctx.floor, start: ctx.start, rule: ctx.rule });
}

/**
 * Bot version of OI momentum (src/core/oi-momentum.js), evaluated every 5 minutes.
 * triggers: Map(k → [{a, sigHold, z}]) precomputed on the 5-minute matrix.
 */
export function oi5Book(m5, triggers, { riskPerTrade = 0.0025, holdH = 8, maxGross = 1, scale = 1, sizing = "flat", stopSig = null, maxPos = 99, stopBudget = null } = {}) {
  const holdBars = holdH * 12;
  return () => {
    const open = new Map(); // a → {until (k), frac, stop}
    let nextExit = Infinity;
    return {
      isDecision: (k) => triggers.has(k) || k >= nextExit,
      decide(k, ctx) {
        for (const [a, o] of [...open]) if (k >= o.until || !ctx.positions.has(a)) open.delete(a);
        const g = sizingFactor(sizing, ctx);
        for (const s of triggers.get(k) || []) {
          if (open.has(s.a)) { open.get(s.a).until = k + holdBars; continue; }
          if (open.size >= maxPos) continue;
          const px = m5.c[s.a][k];
          open.set(s.a, { until: k + holdBars, frac: (riskPerTrade * scale * g) / s.sigHold, stop: stopSig ? px * Math.exp(-stopSig * s.sigHold) : null });
        }
        nextExit = Math.min(Infinity, ...[...open.values()].map((o) => o.until));
        let shrink = 1;
        if (stopBudget) {
          let atRisk = 0;
          for (const [a, o] of open) atRisk += o.frac * (o.stop ? Math.max(0, 1 - o.stop / m5.c[a][k]) : 0.1);
          const budget = stopBudget * ctx.rule.dailyLoss;
          if (atRisk > budget) shrink = budget / atRisk;
        }
        let gross = 0; const targets = {}, stops = {};
        for (const [a, o] of open) { const f = Math.min(o.frac * shrink, Math.max(0, maxGross - gross)); targets[a] = f; gross += f; if (o.stop) stops[a] = o.stop; }
        return { targets, stops };
      },
    };
  };
}

/** Precompute 5-minute OI-momentum triggers (top coins by 30-day volume) with the core trigger. */
export async function oi5Triggers(m5, params = {}) {
  const { oimTrigger, OIM_DEFAULTS } = await import("../core/oi-momentum.js");
  const { eligible } = await import("./intraday.js");
  const p = { ...OIM_DEFAULTS, ...params };
  const holdBars = p.holdH * 12;
  const out = new Map();
  for (let k = 2100; k < m5.t.length; k++) {
    const list = [];
    for (const a of eligible(m5, k, { topN: p.topN, minAdv: p.minAdv })) {
      const t = oimTrigger(m5, a, k, p);
      if (t && t.dir > 0) list.push({ a, sigHold: m5.sig[a][k] * Math.sqrt(holdBars), z: t.z });
    }
    if (list.length) out.set(k, list);
  }
  return out;
}

/**
 * Bracket book — the "pass-only" structure, built for manual trading.
 * At the daily check, if flat: take ONE trade in the direction of the signal, with
 * an exchange stop and take-profit placed at entry:
 *   loss at stop  L = min(lossFrac × daily limit, room above the floor − buffer)   (of equity)
 *   gain at TP    G = (distance to target + costs) / steps, at most gMax
 *   stop distance = stopSig × σ(daily) × √(holdDays) of the coin's price → notional = L / stopDist
 *   TP distance   = stopDist × G / L
 * One bet whose TP finishes the challenge and whose stop sits just inside the limits hits the
 * zero-edge ceiling (maxDD / (target + maxDD)) when it has no edge; a directional edge lifts it.
 * pick(k, close) → {a, dir} | null : the signal; daily vol from 5-minute bars.
 */
export function bracketBook(m5, pick, { tighten = true, ...opts } = {}) {
  const P = { ...BRACKET_DEFAULTS, ...opts };
  return () => {
    let trade = null; // {a, until}
    const self = {};
    return Object.assign(self, {
      isDecision: isDaily(m5),
      decide(k, ctx) {
        const close = m5.t[k] + BAR;
        if (trade && ctx.positions.has(trade.a) && close < trade.until) {
          if (!tighten) return null; // let the bracket work
          const p = ctx.positions.get(trade.a), px = m5.c[trade.a][k];
          const t = tightenStop(ctx.rule, ctx, { q: p.q, px, stop: p.stop }, P);
          if (t.action === "close") return { targets: {} }; // no room: take the profit
          return { targets: { [trade.a]: (p.q * px) / ctx.equity }, stops: { [trade.a]: t.action === "raise" ? t.stop : p.stop }, tps: { [trade.a]: p.tp } };
        }
        trade = null;
        const s = pick(k, close);
        if (!s) return { targets: {} };
        const plan = planBracket(ctx.rule, ctx, { px: m5.c[s.a][k], sigDay: sigDay5m(m5, s.a, k), dir: s.dir }, P);
        if (plan.action === "stalled") { self.dead = true; return { targets: {} }; } // no room left above the floor
        if (plan.action !== "open") return { targets: {} };
        trade = { a: s.a, until: close + plan.holdUntilDays * DAY };
        return { targets: { [s.a]: s.dir * plan.notionalFrac }, stops: { [s.a]: plan.stop }, tps: { [s.a]: plan.tp } };
      },
    });
  };
}

/** Daily vol of a coin from the last 7 days of 5-minute returns (NaN if too few bars). */
export function sigDay5m(m5, a, k) {
  let ss = 0, n = 0;
  for (let i = k - 2016; i < k; i++) { const c0 = m5.c[a][i], c1 = m5.c[a][i + 1]; if (c0 > 0 && c1 > 0) { const r = Math.log(c1 / c0); ss += r * r; n++; } }
  return n > 1000 ? Math.sqrt((ss / n) * 288) : NaN;
}

/** Signal pickers for bracketBook. */
export const pickers = {
  /** strongest daily OI-backed up-move of the day (long), else nothing */
  oi: (signals) => (k, close) => { const l = signals.get(close); if (!l || !l.length) return null; const s = [...l].sort((x, y) => y.z - x.z)[0]; return { a: s.a, dir: 1 }; },
  /** trend on one coin: sign of its 20-day return */
  trend: (m5, a = "BTC", days = 20) => (k) => { const c1 = m5.c[a][k], c0 = m5.c[a][k - days * 288]; return c1 > 0 && c0 > 0 ? { a, dir: Math.sign(c1 / c0 - 1) || 1 } : null; },
  /** coin-flip control */
  random: (m5, a = "BTC", seed = 3) => { let s = seed >>> 0; return () => ({ a, dir: ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32) < 0.5 ? 1 : -1 }); },
  /** first non-null of several pickers */
  chain: (...ps) => (k, close) => { for (const p of ps) { const r = p(k, close); if (r) return r; } return null; },
};
