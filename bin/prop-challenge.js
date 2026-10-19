#!/usr/bin/env node
// Prop-firm challenge research (docs/PROP_CHALLENGES.md).
//
//   node --max-old-space-size=6000 bin/prop-challenge.js --rules hypernova-standard,hypernova-aggressive [--family bot|manual|all]
//
// For each challenge (src/research/challenge.js CHALLENGES) and each strategy setting,
// starts an attempt every 2 days from June 2022 and replays it on 5-minute bars under
// the firm's rules. Then, for every horizon (30/90/180/365/730 days):
//   - picks the setting with the best pass rate on attempts that START in the selection
//     period (Jun 2022 – Jun 2024),
//   - reports that setting's pass rate on attempts that start AFTER it (Jul 2024 →),
//     with a 95% interval from a block bootstrap over start months.
// Writes research/prop/final-<rule>.json.
//
// Needs 5-minute candles + OI for 20 coins (see docs/OI_MOMENTUM.md); the first run
// builds data/cache/m5-prop.v8 so later runs start in seconds.

import { serialize, deserialize } from "node:v8";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { parseArgs } from "../src/util/args.js";
import { loadBars } from "../src/research/intraday.js";
import { CHALLENGES, evaluate, summarize, zeroEdgeCeiling } from "../src/research/challenge.js";
import { oi5Book, oi5Triggers, dailyOiSignals, bracketBook, pickers } from "../src/research/prop-strategies.js";

const args = parseArgs(process.argv.slice(2), { family: "all", every: 2 });
const IDS = "BTC,ETH,SOL,BNB,XRP,DOGE,ADA,AVAX,LINK,DOT,LTC,BCH,NEAR,ATOM,OP,ARB,AAVE,UNI,ETC,FIL".split(",");
const CACHE = "data/cache/m5-prop.v8";

let m5, trig, sig;
if (existsSync(CACHE)) {
  const d = deserialize(readFileSync(CACHE));
  m5 = d.m5; trig = new Map(d.trig); sig = new Map(d.sig);
} else {
  m5 = await loadBars(IDS, { from: "2022-01-01", interval: "5m" });
  trig = await oi5Triggers(m5);
  sig = await dailyOiSignals(IDS, {});
  delete m5._elig;
  const keep = { ids: m5.ids, bph: m5.bph, barH: m5.barH, t: m5.t, o: m5.o, c: m5.c, h: m5.h, l: m5.l, qv: m5.qv, fund: m5.fund, sig: m5.sig, adv: m5.adv, oi: m5.oi };
  writeFileSync(CACHE, serialize({ m5: keep, trig: [...trig], sig: [...sig] }));
}
const tEnd = m5.t[m5.t.length - 1];

const settings = {};
if (args.family !== "bot") {
  settings["manual: bracket, BTC trend"] = () => bracketBook(m5, pickers.trend(m5, "BTC", 20));
  settings["manual: fast bracket, BTC trend"] = () => bracketBook(m5, pickers.trend(m5, "BTC", 20), { stopSig: 0.75, holdDays: 1, lossFrac: 0.7 });
  settings["manual: bracket, coin flip (control)"] = () => bracketBook(m5, pickers.random(m5, "BTC"));
}
if (args.family !== "manual") {
  for (const r of [0.001, 0.0015, 0.002, 0.003, 0.005]) for (const sizing of ["flat", "half", "cppi"])
    settings[`bot: OI momentum, risk ${(r * 100).toFixed(2)}%, ${sizing}`] = () => oi5Book(m5, trig, { riskPerTrade: r, maxGross: 1.5, stopSig: 1.5, stopBudget: 0.5, sizing });
}

const HORIZONS = [30, 90, 180, 365, 730];
const SEL = [Date.parse("2022-06-01"), Date.parse("2024-07-01")], TEST = [Date.parse("2024-07-01"), Infinity];
mkdirSync("research/prop", { recursive: true });
const pc = (x) => (Number.isFinite(x) ? (x * 100).toFixed(0) + "%" : "—");

for (const rule of String(args.rules).split(",")) {
  const R = CHALLENGES[rule];
  const runs = {};
  for (const [name, mk] of Object.entries(settings)) {
    const ev = evaluate(m5, mk(), R, { from: SEL[0], everyDays: args.every, horizonsDays: HORIZONS });
    const strip = ev.results.map(({ t0, result, days, reason }) => ({ t0, result, days, reason }));
    runs[name] = { all: summarize(strip, tEnd, { from: SEL[0], horizonsDays: HORIZONS }), sel: summarize(strip, tEnd, { from: SEL[0], to: SEL[1], horizonsDays: HORIZONS }), test: summarize(strip, tEnd, { from: TEST[0], horizonsDays: HORIZONS }), results: strip };
    process.stdout.write(`${rule} ${name}: ` + HORIZONS.map((h) => `${h}d ${pc(runs[name].all[h].pass)}`).join(" ") + "\n");
  }
  // Keep results for settings not re-run this time (e.g. --family manual after a full run).
  const prevPath = `research/prop/final-${rule}.json`;
  if (existsSync(prevPath)) {
    const prev = JSON.parse(readFileSync(prevPath, "utf8"));
    for (const [n, r] of Object.entries(prev.runs || {})) if (!runs[n] && settings[n] === undefined && (args.family === "all" ? false : !n.startsWith(args.family))) runs[n] = r;
  }
  // Selection: best on the selection period, per horizon and per family; then its test-period result.
  const pick = {};
  for (const fam of ["manual", "bot"]) {
    pick[fam] = {};
    for (const h of HORIZONS) {
      const cands = Object.entries(runs).filter(([n]) => n.startsWith(fam) && !n.includes("control") && runs[n].sel[h]?.n);
      if (!cands.length) continue;
      const [name, r] = cands.sort((a, b) => b[1].sel[h].pass - a[1].sel[h].pass)[0];
      pick[fam][h] = { name, sel: r.sel[h], test: r.test[h], all: r.all[h] };
    }
  }
  const out = { rule, spec: R, ceiling: zeroEdgeCeiling(R), tEnd, horizons: HORIZONS, pick, runs: Object.fromEntries(Object.entries(runs).map(([n, r]) => [n, { all: r.all, sel: r.sel, test: r.test }])) };
  writeFileSync(`research/prop/final-${rule}.json`, JSON.stringify(out));
  console.log(`\n${R.firm} ${R.name}: target ${R.phases.map((x) => pc(x)).join("+")}, daily ${pc(R.dailyLoss)}, max DD ${pc(R.maxDD)} ${R.ddType}; zero-edge ceiling ${pc(out.ceiling)}; posted 90-day rate ${pc(R.posted)}`);
  for (const fam of ["manual", "bot"]) for (const h of HORIZONS) {
    const p = pick[fam][h];
    if (!p) continue;
    console.log(`  ${fam.padEnd(6)} ≤${String(h).padStart(3)}d  ${p.name.padEnd(42)} selection ${pc(p.sel.pass)} (n ${p.sel.n}) | test ${pc(p.test.pass)} [${pc(p.test.lo)}–${pc(p.test.hi)}] fail ${pc(p.test.fail)} (n ${p.test.n ?? 0})`);
  }
}
