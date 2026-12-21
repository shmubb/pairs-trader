// Paper engine for the funding-spread strategy (docs/FUNDING_SPREAD.md).
//
// Entries and exits fill against the live order book on both venues, walking the depth for
// the full size. Funding uses the rates each venue actually settled. Capital is split
// evenly between venues and tracked separately, because profit on one venue cannot support
// margin on the other until it is moved.

import { mkdir, readFile, writeFile, appendFile, rename } from "node:fs/promises";
import { join } from "node:path";
import { decideSpreads, fundingSignal, classifyMove, sideCostBps, walkBook, SPREAD_DEFAULTS } from "../core/funding-spread.js";
import { matchMarkets } from "../data/funding-venues.js";

const H = 3600_000, DAY = 24 * H;
const FEE_BPS = { hyperliquid: (a) => (!a.includes(":") ? 4.5 : a === "xyz:GOLD" ? 9 : 0.9), lighter: () => 0 };

export const ENGINE_DEFAULTS = {
  capital: 10_000,       // $ across both venues
  leverage: 3,           // per venue: notional on a venue ≤ leverage × capital there
  minDayUsd: 500_000,    // skip markets trading less than this per day on either venue
  maxCostMultiple: 3,    // skip an entry whose real book cost exceeds this × the cost model
  marginAlert: 0.5,      // move collateral when a venue's equity falls below this share of its start
  strategy: SPREAD_DEFAULTS,
};

export class SpreadEngine {
  constructor({ venues, cfg = {}, dir = "state/spread", now = () => Date.now(), log = console.log }) {
    this.venues = Object.fromEntries(venues.map((v) => [v.name, v]));
    this.cfg = { ...ENGINE_DEFAULTS, ...cfg, strategy: { ...SPREAD_DEFAULTS, ...cfg.strategy } };
    Object.assign(this, { dir, now, log });
    const share = this.cfg.capital / venues.length;
    this.state = { equity: Object.fromEntries(venues.map((v) => [v.name, share])), held: [], lastDecision: null, stats: { funding: 0, price: 0, fees: 0, slippage: 0, entries: 0, exits: 0, transfers: 0 }, started: null };
    this.cache = {}; // venue|asset → funding rows
  }

  async load() {
    await mkdir(this.dir, { recursive: true });
    for (const [k, f] of [["state", "state.json"], ["cache", "funding.json"]]) {
      try { this[k] = JSON.parse(await readFile(join(this.dir, f), "utf8")); } catch (e) { if (e.code !== "ENOENT") throw e; }
    }
    this.state.started ??= this.now();
  }

  async save() {
    for (const [k, f] of [["state", "state.json"], ["cache", "funding.json"]]) {
      const p = join(this.dir, f);
      await writeFile(p + ".tmp", JSON.stringify(this[k], null, k === "state" ? 1 : 0));
      await rename(p + ".tmp", p);
    }
  }

  async journal(e) { await appendFile(join(this.dir, "journal.jsonl"), JSON.stringify({ t: this.now(), ...e }) + "\n"); }

  total() { return Object.values(this.state.equity).reduce((a, b) => a + b, 0); }

  /** {asset: {venue: {px, dayUsd}}} for contracts that exist, trade and agree on price. */
  async universe() {
    const hl = await this.venues.hyperliquid.markets(), by = { hyperliquid: hl };
    for (const [n, v] of Object.entries(this.venues)) if (n !== "hyperliquid") by[n] = await v.markets(Object.keys(hl));
    return matchMarkets(by);
  }

  async fundingRows(venue, asset) {
    const key = `${venue}|${asset}`, now = this.now(), since = now - (this.cfg.strategy.days + 1) * DAY;
    const have = (this.cache[key] || []).filter((r) => r.t >= since);
    const from = have.length ? have[have.length - 1].t + 1 : since;
    if (now - from > H * 0.98 || !have.length) {
      const seen = new Set(have.map((r) => r.t));
      for (const r of await this.venues[venue].funding(asset, from)) if (!seen.has(r.t) && r.t >= from) have.push({ t: r.t, rate: r.rate });
      have.sort((a, b) => a.t - b.t);
    }
    return (this.cache[key] = have);
  }

  async signals(uni, assets = Object.keys(uni)) {
    const out = {};
    for (const a of assets) {
      if (!uni[a]) continue;
      out[a] = {};
      for (const v of Object.keys(uni[a])) {
        try { out[a][v] = fundingSignal(await this.fundingRows(v, a), this.now(), this.cfg.strategy); }
        catch (e) { this.log(`${v} ${a}: no funding data (${e.message})`); }
      }
    }
    return out;
  }

  /** Mark positions and book funding settled since the last visit. */
  async mark(uni) {
    const st = this.state;
    for (const h of st.held) {
      const m = uni[h.asset], px = {}, ret = {};
      for (const [side, v] of [["long", h.long], ["short", h.short]]) { px[side] = m?.[v]?.px; ret[side] = px[side] / h.px[side] - 1; }
      if (!(px.long > 0 && px.short > 0)) { h.stale = true; continue; }
      if (classifyMove(ret.long, ret.short) === "split-suspect") {
        const a = 1 + ret.long, b = 1 + ret.short;
        if (Math.abs(a / b - 1) > 0.05) { // one venue has adjusted and the other has not: wait
          if (!h.waitSplit) { h.waitSplit = true; this.log(`${h.asset}: ${(ret.long * 100).toFixed(0)}% / ${(ret.short * 100).toFixed(0)}% — possible split, waiting for both venues`); await this.journal({ type: "split-wait", asset: h.asset, ret }); }
          continue;
        }
        const factor = Math.sqrt(a * b);
        h.qtyLong /= factor; h.qtyShort /= factor; h.px.long *= factor; h.px.short *= factor;
        this.log(`${h.asset}: split handled, size × ${(1 / factor).toFixed(3)}`); await this.journal({ type: "split", asset: h.asset, factor });
      }
      h.stale = h.waitSplit = false;
      const pl = h.qtyLong * (px.long - h.px.long), ps = -h.qtyShort * (px.short - h.px.short);
      st.equity[h.long] += pl; st.equity[h.short] += ps; st.stats.price += pl + ps; h.price = (h.price || 0) + pl + ps;
      h.px = px;
      for (const [v, q, p, sgn] of [[h.long, h.qtyLong, px.long, -1], [h.short, h.qtyShort, px.short, 1]]) {
        const rows = (await this.fundingRows(v, h.asset)).filter((r) => r.t > h.fundedTo[v]);
        if (!rows.length) continue;
        const cash = sgn * q * p * rows.reduce((s, r) => s + r.rate, 0);
        st.equity[v] += cash; st.stats.funding += cash; h.funding = (h.funding || 0) + cash;
        h.fundedTo[v] = rows[rows.length - 1].t;
      }
    }
  }

  /** Fill both legs against live books. buy/sell are venue names. Returns null when a book is too thin. */
  async quoteLegs(asset, buy, sell, usdBuy, usdSell) {
    const [b, s] = await Promise.all([this.venues[buy].book(asset), this.venues[sell].book(asset)]);
    const pb = walkBook(b.asks, usdBuy), ps = walkBook(s.bids, usdSell);
    if (!pb || !ps) return null;
    const mb = (b.bids[0][0] + b.asks[0][0]) / 2, ms = (s.bids[0][0] + s.asks[0][0]) / 2;
    return { pb, ps, mb, ms, slipBps: ((pb / mb - 1) + (1 - ps / ms)) * 1e4, feeBps: FEE_BPS[buy](asset) + FEE_BPS[sell](asset) };
  }

  charge(venue, usd, asset, slip) {
    const fee = (usd * FEE_BPS[venue](asset)) / 1e4;
    this.state.equity[venue] -= fee + slip; this.state.stats.fees += fee; this.state.stats.slippage += slip;
    return fee + slip;
  }

  async open(e, uni) {
    const usd = (this.total() / 2) * this.cfg.leverage / this.cfg.strategy.slots;
    const q = await this.quoteLegs(e.asset, e.long, e.short, usd, usd);
    const model = sideCostBps(e.long, e.asset) + sideCostBps(e.short, e.asset);
    if (!q || q.slipBps + q.feeBps > model * this.cfg.maxCostMultiple) {
      this.log(`${e.asset}: skipped, ${q ? `entry would cost ${(q.slipBps + q.feeBps).toFixed(1)}bp (model ${model.toFixed(1)})` : "book too thin"}`);
      return false;
    }
    const now = this.now();
    // Equal COINS on both legs: that is what makes the position delta neutral.
    const coins = usd / ((q.mb + q.ms) / 2);
    const h = { asset: e.asset, long: e.long, short: e.short, qtyLong: coins, qtyShort: coins, px: { long: q.mb, short: q.ms }, t: now, gap: e.gap, usd, fundedTo: { [e.long]: now, [e.short]: now }, funding: 0, price: 0, cost: 0 };
    h.cost += this.charge(e.long, usd, e.asset, coins * (q.pb - q.mb)) + this.charge(e.short, usd, e.asset, coins * (q.ms - q.ps));
    this.state.held.push(h); this.state.stats.entries++;
    this.log(`OPEN  ${e.asset}: long ${e.long}, short ${e.short}, $${usd.toFixed(0)} per leg, gap ${(e.gap * 100).toFixed(1)}%/yr, cost ${(q.slipBps + q.feeBps).toFixed(1)}bp`);
    await this.journal({ type: "open", ...h });
    return true;
  }

  async close(h, reason) {
    const q = await this.quoteLegs(h.asset, h.short, h.long, h.qtyShort * h.px.short, h.qtyLong * h.px.long);
    if (!q) { this.log(`${h.asset}: cannot close yet, book too thin`); return false; }
    h.cost += this.charge(h.short, h.qtyShort * q.mb, h.asset, h.qtyShort * (q.pb - q.mb)) + this.charge(h.long, h.qtyLong * q.ms, h.asset, h.qtyLong * (q.ms - q.ps));
    const last = h.qtyLong * (q.ms - h.px.long) - h.qtyShort * (q.mb - h.px.short);
    this.state.equity[h.long] += h.qtyLong * (q.ms - h.px.long); this.state.equity[h.short] -= h.qtyShort * (q.mb - h.px.short);
    this.state.stats.price += last; h.price += last;
    this.state.held = this.state.held.filter((x) => x !== h); this.state.stats.exits++;
    const pnl = h.funding + h.price - h.cost;
    this.log(`CLOSE ${h.asset} (${reason}): $${pnl.toFixed(2)} = funding ${h.funding.toFixed(2)} + price ${h.price.toFixed(2)} − cost ${h.cost.toFixed(2)}`);
    await this.journal({ type: "close", reason, pnl, ...h });
    return true;
  }

  /** Winning on one venue and losing on the other drains collateral on the losing side. */
  async rebalanceCollateral() {
    const eq = this.state.equity, names = Object.keys(eq), even = this.total() / names.length;
    if (Math.min(...Object.values(eq)) >= even * this.cfg.marginAlert) return;
    this.log(`MOVE COLLATERAL: ${names.map((n) => `${n} $${eq[n].toFixed(0)}`).join(", ")} → $${even.toFixed(0)} each`);
    for (const n of names) eq[n] = even;
    this.state.stats.transfers++;
    await this.journal({ type: "transfer", to: even });
  }

  /** One pass. Marks every time; decides once a day (or when `force`). */
  async tick({ force = false, dryRun = false } = {}) {
    const uni = await this.universe();
    await this.mark(uni);
    const day = Math.floor(this.now() / DAY);
    let plan = null;
    if (force || this.state.lastDecision !== day) {
      const liquid = Object.fromEntries(Object.entries(uni).filter(([, v]) => Object.values(v).every((m) => m.dayUsd >= this.cfg.minDayUsd)));
      const need = new Set([...Object.keys(liquid), ...this.state.held.map((h) => h.asset)]);
      const sig = await this.signals(uni, [...need]);
      plan = decideSpreads(this.state.held, sig, { ...this.cfg.strategy, slots: 1e9 });
      plan.open = plan.open.filter((e) => liquid[e.asset]);
      if (!dryRun) {
        for (const a of plan.close) { const h = this.state.held.find((x) => x.asset === a); if (!h.waitSplit) await this.close(h, "funding gap closed"); }
        for (const e of plan.open) { if (this.state.held.length >= this.cfg.strategy.slots) break; await this.open(e, uni); }
        this.state.lastDecision = day;
      }
      plan.signals = sig;
    }
    if (!dryRun) { await this.rebalanceCollateral(); await this.save(); }
    return { plan, equity: this.total() };
  }

  summary() {
    const s = this.state, days = (this.now() - s.started) / DAY, pnl = this.total() - this.cfg.capital;
    return `equity $${this.total().toFixed(2)} (${Object.entries(s.equity).map(([v, e]) => `${v} $${e.toFixed(0)}`).join(", ")}) after ${days.toFixed(1)} days | P&L $${pnl.toFixed(2)} = funding ${s.stats.funding.toFixed(2)} + price ${s.stats.price.toFixed(2)} − fees ${s.stats.fees.toFixed(2)} − slippage ${s.stats.slippage.toFixed(2)} | ${s.held.length} open`;
  }
}
