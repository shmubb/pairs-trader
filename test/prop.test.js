import { test } from "node:test";
import assert from "node:assert/strict";
import { CHALLENGES, zeroEdgeCeiling, runAttempt, evaluate } from "../src/research/challenge.js";
import { planBracket, tightenStop, BRACKET_DEFAULTS } from "../src/core/prop-bracket.js";
import { bracketBook } from "../src/research/prop-strategies.js";

const BAR = 300_000, DAY = 86_400_000;

/** One-coin 5-minute matrix from a list of closes (opens = previous close; highs/lows = max/min of open, close). */
function matrix(closes, t0 = Date.UTC(2024, 0, 1)) {
  const n = closes.length;
  const m = { ids: ["X"], t: new Float64Array(n), o: { X: new Float64Array(n) }, c: { X: Float64Array.from(closes) }, h: { X: new Float64Array(n) }, l: { X: new Float64Array(n) }, fund: { X: new Float64Array(n) } };
  for (let k = 0; k < n; k++) {
    m.t[k] = t0 + k * BAR;
    const o = k ? closes[k - 1] : closes[0];
    m.o.X[k] = o; m.h.X[k] = Math.max(o, closes[k]); m.l.X[k] = Math.min(o, closes[k]);
  }
  return m;
}

/** Strategy: at the first decision bar, go `frac` × equity long X (optionally with stop/tp), then hold. */
const hold = (frac, extra = {}) => () => {
  let done = false;
  return { isDecision: (k) => !done, decide: (k, ctx) => { done = true; return { targets: { X: frac }, ...extra }; } };
};

test("zero-edge ceilings match maxDD / (target + maxDD)", () => {
  assert.ok(Math.abs(zeroEdgeCeiling(CHALLENGES["hypernova-precision"]) - 0.25) < 1e-12);
  assert.ok(Math.abs(zeroEdgeCeiling(CHALLENGES["hypernova-conservative"]) - 0.375) < 1e-12);
  assert.ok(Math.abs(zeroEdgeCeiling(CHALLENGES["hypernova-standard"]) - 7 / 17) < 1e-12);
});

test("challenge: passes on target, fails on max drawdown and on the daily limit (worst intrabar price)", () => {
  const rule = { phases: [0.10], dailyLoss: 0.04, maxDD: 0.07, ddType: "static" };
  // Steady rise of 0.05% per bar at 1× → +10% after ~191 bars: pass.
  const up = matrix(Array.from({ length: 400 }, (_, i) => 100 * Math.exp(0.0005 * i)));
  const r1 = runAttempt(up, hold(1)(), rule, 0, { costBps: 0 });
  assert.equal(r1.result, "pass");
  // Slow fall over several days at 1× (−1.7%/day). The daily reference is the closed balance, which an
  // open position's unrealised loss never lowers, so a losing position held for days breaches the 4%
  // DAILY limit before the 7% floor…
  const slow = matrix(Array.from({ length: 288 * 5 }, (_, i) => 100 * Math.exp(-0.00006 * i)));
  const r2 = runAttempt(slow, hold(1)(), rule, 0, { costBps: 0 });
  assert.equal(r2.result, "fail"); assert.equal(r2.reason, "daily loss");
  assert.ok(r2.days > 2 && r2.days < 2.6, String(r2.days));
  // …and with the daily limit out of the way, the static floor is what fails it.
  const r2b = runAttempt(slow, hold(1)(), { ...rule, dailyLoss: 0.5 }, 0, { costBps: 0 });
  assert.equal(r2b.result, "fail"); assert.equal(r2b.reason, "max drawdown");
  // A 4.5% drop inside one day at 1×: daily limit.
  const crash = matrix([100, 100, 99, 97, 95.4, 95.4, 96]);
  const r3 = runAttempt(crash, hold(1)(), rule, 0, { costBps: 0 });
  assert.equal(r3.result, "fail"); assert.equal(r3.reason, "daily loss");
});

test("challenge: exchange stop caps the loss; take-profit completes the target", () => {
  const rule = { phases: [0.10], dailyLoss: 0.04, maxDD: 0.07, ddType: "static" };
  const crash = matrix([100, 100, 99, 98, 97, 90, 85]);
  const r = runAttempt(crash, hold(1, { stops: { X: 98.5 } })(), rule, 0, { costBps: 0, stopSlipBps: 0, maxDays: 0.02 });
  assert.equal(r.result, "open", "stopped out at −1.5%, no breach");
  const rally = matrix([100, 100, 104, 108, 112, 100]);
  const r2 = runAttempt(rally, hold(1, { tps: { X: 110.5 } })(), rule, 0, { costBps: 0 });
  assert.equal(r2.result, "pass");
});

test("challenge: trailing drawdown and two phases", () => {
  const rule = { phases: [0.05, 0.10], dailyLoss: 0.5, maxDD: 0.08, ddType: "trailing" };
  // +6% then −9% from the peak: phase 1 passes at +5%, phase 2 restarts flat... hold() trades once,
  // so phase 2 sits in cash and stays open.
  const path = matrix([100, 100, 103, 106, 100, 96]);
  const r = runAttempt(path, hold(1)(), rule, 0, { costBps: 0, maxDays: 0.02 });
  assert.equal(r.phase, 1);
  assert.equal(r.result, "open");
  // Trailing: up 6% then down 8.5% from the high → fails although still above start×0.92.
  const r2 = runAttempt(matrix([100, 100, 104, 106, 99.5, 97]), hold(1)(), { phases: [0.2], dailyLoss: 0.5, maxDD: 0.08, ddType: "trailing" }, 0, { costBps: 0 });
  assert.equal(r2.result, "fail");
});

test("planBracket: stop loses ≤ lossFrac × daily limit, take-profit reaches the target", () => {
  const rule = CHALLENGES["hypernova-standard"];
  const st = { start: 10_000, equity: 10_000, floor: 9_300, dayRef: 10_000 };
  const p = planBracket(rule, st, { px: 60_000, sigDay: 0.025, dir: 1 }, BRACKET_DEFAULTS);
  assert.equal(p.action, "open");
  assert.ok(Math.abs(p.lossAtStop - 0.9 * 0.04 * 10_000) < 1e-6, String(p.lossAtStop));
  assert.ok(Math.abs(p.size * (p.tp - 60_000) - p.gainAtTp) < 1e-6);
  assert.ok(p.gainAtTp >= 1_000, "TP alone completes the 10% target (plus costs)");
  // Near the floor: the stop is limited by the room left, not the daily limit.
  const p2 = planBracket(rule, { ...st, equity: 9_420 }, { px: 60_000, sigDay: 0.025, dir: -1 }, BRACKET_DEFAULTS);
  assert.ok(p2.lossAtStop <= 9_420 - 9_300);
  assert.ok(p2.stop > 60_000 && p2.tp < 60_000, "short: stop above, TP below");
  assert.equal(planBracket(rule, { ...st, equity: 9_310 }, { px: 60_000, sigDay: 0.025, dir: 1 }).action, "stalled");
});

test("tightenStop: raises the stop when the overnight reference rises, closes when no room", () => {
  const rule = CHALLENGES["hypernova-conservative"]; // 3% daily
  // Long 1 coin from 100 with stop 95; price now 110, equity 10010 (unrealised +10), balance 10000.
  const t = tightenStop(rule, { equity: 10_010, balance: 10_000 }, { q: 1, px: 110, stop: 95 });
  // Reference = 10010 → equity at stop must be ≥ 10010 × (1 − 0.027) → stop ≥ 110 − 270.27 < 95: keep.
  assert.equal(t.action, "keep");
  const t2 = tightenStop(rule, { equity: 10_400, balance: 10_000 }, { q: 100, px: 104, stop: 95 });
  // Need equity at stop ≥ 10400 × 0.973 = 10119.2 → stop ≥ 104 − 2.808 = 101.192
  assert.equal(t2.action, "raise");
  assert.ok(Math.abs(t2.stop - 101.192) < 1e-6, String(t2.stop));
});

test("simulator: a zero-edge random walk with the bracket plan passes at ≈ the theoretical ceiling", () => {
  // Gaussian random walk, 5-minute steps, ~1.5% daily vol, no drift, no costs.
  let s = 12345 >>> 0;
  const u = () => ((s = (s * 1664525 + 1013904223) >>> 0) + 0.5) / 2 ** 32;
  const g = () => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u());
  const n = 288 * 1600;
  const closes = new Array(n);
  let p = 100;
  for (let i = 0; i < n; i++) { p *= Math.exp(0.0009 * g() - 0.0009 ** 2 / 2); closes[i] = p; }
  const m = matrix(closes);
  const rule = { phases: [0.10], dailyLoss: 0.04, maxDD: 0.07, ddType: "static" };
  const book = bracketBook(m, () => ({ a: "X", dir: 1 }), { costBps: 0 });
  const ev = evaluate(m, book, rule, { from: m.t[0] + 8 * DAY, everyDays: 4, horizonsDays: [365], costBps: 0, stopSlipBps: 0 });
  const done = ev.results.filter((r) => r.result !== "open" || r.reason === "stalled");
  const passRate = ev.results.filter((r) => r.result === "pass").length / ev.results.length;
  const ceiling = zeroEdgeCeiling(rule); // 0.41
  assert.ok(done.length / ev.results.length > 0.9, "most attempts resolve");
  assert.ok(Math.abs(passRate - ceiling) < 0.1, `pass ${passRate.toFixed(3)} vs ceiling ${ceiling.toFixed(3)}`);
});
