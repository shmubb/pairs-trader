#!/usr/bin/env node
// Daily plan for passing a prop-firm challenge by hand (docs/PROP_CHALLENGES.md).
// Run once a day just after 00:00 UTC with the numbers from your prop dashboard:
//
//   node bin/prop-plan.js --challenge hypernova-standard --start 10000 --equity 10000
//   node bin/prop-plan.js --challenge hypernova-standard --start 10000 --equity 10000 --fast   # aim to finish within ~a month
//   node bin/prop-plan.js --challenge hypernova-standard --start 10000 --equity 10340 --balance 10000 \
//        --open long,0.12,64250,61800,70100          # side,size,entry,stop,take-profit of the open trade
//
// It prints exactly what to do: open one trade (market order + stop-loss + take-profit),
// move the stop on the open trade, close it, or stop trading the account.
// Prices and volatility come from Hyperliquid's public API (BTC by default, --coin to change).
// Challenges: hypernova-precision | -conservative | -standard | -aggressive, propr-turbo | -pro | -classic | -classic-2step

import { parseArgs } from "../src/util/args.js";
import { CHALLENGES, zeroEdgeCeiling } from "../src/research/challenge.js";
import { planBracket, tightenStop, BRACKET_DEFAULTS } from "../src/core/prop-bracket.js";
import { HyperliquidInfo } from "../src/data/hyperliquid.js";

const args = parseArgs(process.argv.slice(2), { coin: "BTC", phase: 0 });
// --fast: tighter stop and a 1-day hold, so more attempts finish within a month (stop at 70% of the daily limit for slippage room).
const P = args.fast ? { ...BRACKET_DEFAULTS, stopSig: 0.75, holdDays: 1, lossFrac: 0.7 } : BRACKET_DEFAULTS;
const rule = CHALLENGES[args.challenge];
if (!rule || !args.start || !args.equity) {
  console.log("usage: node bin/prop-plan.js --challenge <name> --start <starting balance> --equity <equity now> [--balance <closed balance>] [--hwm <highest equity, trailing-drawdown accounts>] [--phase 0|1] [--open side,size,entry,stop,tp]");
  console.log("challenges: " + Object.keys(CHALLENGES).join(", "));
  process.exit(1);
}
const start = +args.start, equity = +args.equity, balance = +(args.balance ?? args.equity), phase = +args.phase;
const floor = rule.ddType === "trailing" ? +(args.hwm ?? Math.max(start, equity)) * (1 - rule.maxDD) : start * (1 - rule.maxDD);
const target = start * (1 + rule.phases[phase]);
const usd = (x) => "$" + x.toLocaleString("en-US", { maximumFractionDigits: 2 });
const fmt = (x) => (x >= 100 ? x.toFixed(1) : x >= 1 ? x.toFixed(3) : x.toPrecision(4));

console.log(`\n${rule.firm} ${rule.name} — phase ${phase + 1}/${rule.phases.length}`);
console.log(`target ${usd(target)} | floor ${usd(floor)} (${rule.ddType}) | daily limit ${(rule.dailyLoss * 100).toFixed(0)}% | best possible pass rate with no edge ≈ ${(zeroEdgeCeiling(rule) * 100).toFixed(0)}%`);
if (equity >= target) { console.log("\n✅ Target reached: close everything and claim the pass."); process.exit(0); }

const info = new HyperliquidInfo();
let px, sigDay, trendDir;
try {
  const now = Date.now();
  const k5 = await info.candles(args.coin, "5m", now - 7.2 * 864e5, now);
  const d1 = await info.candles(args.coin, "1d", now - 30 * 864e5, now);
  px = k5[k5.length - 1].c;
  let ss = 0, n = 0;
  for (let i = 1; i < k5.length; i++) { const r = Math.log(k5[i].c / k5[i - 1].c); ss += r * r; n++; }
  sigDay = Math.sqrt((ss / n) * 288);
  const closes = d1.filter((r) => r.t + 864e5 <= now).map((r) => r.c);
  trendDir = Math.sign(closes[closes.length - 1] / closes[Math.max(0, closes.length - 21)] - 1) || 1;
} catch (e) {
  console.error(`could not reach Hyperliquid's API (${e.message}).`);
  process.exit(1);
}
console.log(`${args.coin} ${fmt(px)} | daily vol ${(sigDay * 100).toFixed(2)}% | 20-day trend ${trendDir > 0 ? "UP → long" : "DOWN → short"}`);

if (args.open) {
  const [side, size, entry, stop, tp] = String(args.open).split(",");
  const q = (side.startsWith("s") ? -1 : 1) * +size;
  const t = tightenStop(rule, { equity, balance }, { q, px, stop: +stop }, P);
  console.log(`\nOpen trade: ${side} ${size} ${args.coin} from ${entry}, stop ${stop}, take-profit ${tp}.`);
  if (t.action === "close") console.log(`👉 CLOSE it at market now: a stop-out tomorrow would break the daily limit measured from tonight's reference.`);
  else if (t.action === "raise") console.log(`👉 MOVE the stop to ${fmt(t.stop)} (keeps tomorrow's worst case inside the daily limit). Leave the take-profit at ${tp}.`);
  else console.log(`👉 Nothing to do. Leave the stop and take-profit in place.`);
  console.log(`   (Close it anyway if it has been open more than ${P.holdDays * 4} days.)`);
  process.exit(0);
}

const dayRef = +(args["day-ref"] ?? Math.max(balance, equity));
const plan = planBracket(rule, { start, equity, floor, dayRef, phase }, { px, sigDay, dir: trendDir }, P);
if (plan.action === "stalled") {
  console.log(`\n⛔ Too close to the floor (${usd(equity - floor)} of room). The plan stops here: this attempt is stalled. Leave it or start a new challenge.`);
  process.exit(0);
}
if (plan.action !== "open") { console.log("\nNo trade today."); process.exit(0); }
console.log(`\n👉 OPEN ONE TRADE now:`);
console.log(`   ${plan.dir > 0 ? "BUY (long)" : "SELL (short)"} ${fmt(plan.size)} ${args.coin} at market  (≈ ${usd(plan.notional)} notional, ${(plan.notionalFrac).toFixed(2)}× equity)`);
console.log(`   stop-loss    ${fmt(plan.stop)}   → lose ≈ ${usd(plan.lossAtStop)} if hit (inside the daily limit)`);
console.log(`   take-profit  ${fmt(plan.tp)}   → gain ≈ ${usd(plan.gainAtTp)} = reaches the target`);
console.log(`   Place both as exchange orders (reduce-only) right after the entry fills. Check again tomorrow at 00:00 UTC.`);
