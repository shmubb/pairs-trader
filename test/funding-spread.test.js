import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fundingSignal, rankSpreads, decideSpreads, walkBook, classifyMove } from "../src/core/funding-spread.js";
import { matchMarkets } from "../src/data/funding-venues.js";
import { SpreadEngine } from "../src/exec/spread-engine.js";

const H = 3600_000, DAY = 24 * H;

test("signal: typical day, not the average — one spike day does not move it", () => {
  const now = 100 * DAY, rows = [];
  for (let h = 0; h < 14 * 24; h++) rows.push({ t: now - h * H, rate: h < 24 ? 0.005 : 0.00001 });
  assert.ok(Math.abs(fundingSignal(rows, now) - 0.0876) < 1e-9);
  assert.ok(Number.isNaN(fundingSignal(rows.slice(0, 100), now)), "too little history");
  const eight = []; for (let i = 0; i < 42; i++) eight.push({ t: now - i * 8 * H, rate: 0.0001 });
  assert.ok(Math.abs(fundingSignal(eight, now, { periodH: 8 }) - 0.0001 * 3 * 365) < 1e-9);
});

test("decision: long the cheap venue, short the dear one, keep until the gap is gone", () => {
  const sig = { A: { hyperliquid: 0.05, lighter: 0.4 }, B: { hyperliquid: 0.1, lighter: 0.11 }, C: { hyperliquid: 0.5, lighter: 0.1 }, D: { hyperliquid: 0.2 } };
  const r = rankSpreads(sig); assert.equal(r.length, 3); assert.deepEqual([r[0].asset, r[0].long, r[0].short], ["C", "lighter", "hyperliquid"]);
  const d = decideSpreads([{ asset: "B", long: "hyperliquid", short: "lighter" }], sig, { slots: 2 });
  assert.deepEqual(d.close, ["B"]); assert.deepEqual(d.open.map((x) => x.asset), ["C", "A"]);
  assert.deepEqual(decideSpreads([{ asset: "A", long: "hyperliquid", short: "lighter" }], sig, { slots: 1 }), { close: [], open: [] });
});

test("walkBook pays through the levels and refuses a thin book; contracts must agree on price", () => {
  assert.ok(Math.abs(walkBook([[100, 1], [110, 10]], 210) - 105) < 1e-9);
  assert.equal(walkBook([[100, 1]], 500), null);
  assert.deepEqual(Object.keys(matchMarkets({ a: { X: { px: 100 }, Y: { px: 1 } }, b: { X: { px: 101 }, Y: { px: 5 } } })), ["X"]);
  assert.equal(classifyMove(-0.87, -0.01), "split-suspect");
  assert.equal(classifyMove(0.1, 0.02), "dislocation");
});

function world() {
  const w = { now: 1000 * DAY + H, px: { hyperliquid: 100, lighter: 100 }, rate: { hyperliquid: 0.00001, lighter: 0.00006 } };
  const venue = (name) => ({
    name, markets: async () => ({ ETH: { px: w.px[name], dayUsd: 1e8 } }),
    funding: async (_a, since) => { const o = []; for (let t = Math.ceil(since / H) * H; t <= w.now; t += H) o.push({ t, rate: w.rate[name] }); return o; },
    book: async () => ({ bids: [[w.px[name] * 0.9999, 1e6]], asks: [[w.px[name] * 1.0001, 1e6]] }),
  });
  return { w, venues: [venue("hyperliquid"), venue("lighter")] };
}
const make = async (over = {}) => {
  const { w, venues } = world();
  const e = new SpreadEngine({ venues, dir: await mkdtemp(join(tmpdir(), "sp-")), now: () => w.now, log: () => {}, cfg: { capital: 10_000, leverage: 2, strategy: { slots: 1 }, ...over } });
  await e.load(); return { w, e };
};

test("engine: price moves cancel, the funding gap is the profit, and the books balance", async () => {
  const { w, e } = await make();
  await e.tick();
  assert.equal(e.state.held.length, 1); assert.equal(e.state.held[0].long, "hyperliquid");
  const usd = e.state.held[0].usd; assert.equal(usd, 10_000);
  const start = e.total();
  for (let h = 0; h < 48; h++) { w.now += H; w.px.hyperliquid *= 1.002; w.px.lighter *= 1.002; await e.tick(); }
  assert.ok(Math.abs(e.state.stats.price) < 1e-6, "delta neutral");
  const f = e.state.stats.funding; assert.ok(f > usd * 0.00005 * 48 && f < usd * 0.00005 * 48 * 1.12, `funding ${f}`);
  assert.ok(Math.abs(e.total() - start - f) < 1e-6);
  const s = e.state.stats; assert.ok(Math.abs(10_000 + s.funding + s.price - s.fees - s.slippage - e.total()) < 1e-6);
});

test("engine: closes when the gap disappears, and moves collateral when one venue runs low", async () => {
  const { w, e } = await make();
  await e.tick();
  for (let h = 0; h < 30; h++) { w.now += H; w.px.hyperliquid *= 1.012; w.px.lighter *= 1.012; await e.tick(); }
  assert.ok(e.state.stats.transfers >= 1);
  w.rate.lighter = 0.00001;
  for (let d = 0; d < 14; d++) { w.now += DAY; await e.tick(); }
  assert.equal(e.state.held.length, 0); assert.equal(e.state.stats.exits, 1);
});

test("engine: a stock split that lands an hour apart on the two venues costs nothing", async () => {
  const { w, e } = await make();
  await e.tick(); const before = e.total();
  w.px.hyperliquid /= 8; w.now += H; await e.tick();
  w.px.lighter /= 8; w.now += H; await e.tick();
  assert.ok(Math.abs(e.state.stats.price) < 1e-6, `price P&L ${e.state.stats.price}`);
  assert.ok(e.total() > before - 1 && Math.abs(e.state.held[0].qtyLong - 800) < 1e-6);
});

test("engine: refuses an entry whose real book cost eats the gap", async () => {
  const { w, e } = await make();
  const book = e.venues.lighter.book;
  e.venues.lighter.book = async (a) => { const b = await book(a); return { ...b, bids: [[w.px.lighter * 0.95, 1e6]] }; };
  await e.tick();
  assert.equal(e.state.held.length, 0); assert.equal(e.state.stats.fees, 0);
});
