#!/usr/bin/env node
// Funding spread between Hyperliquid and Lighter (docs/FUNDING_SPREAD.md). Paper trading only.
//
//   node bin/funding-spread.js --scan              # rank today's opportunities, change nothing
//   node bin/funding-spread.js                     # paper bot: marks hourly, decides once a day
//   node bin/funding-spread.js --once              # one pass and exit (for cron)
//   options: --capital 10000 --leverage 3 --slots 10 --dir state/spread
//
// Behind an HTTP proxy, set NODE_USE_ENV_PROXY=1.

import { parseArgs } from "../src/util/args.js";
import { HyperliquidVenue, LighterVenue } from "../src/data/funding-venues.js";
import { SpreadEngine } from "../src/exec/spread-engine.js";
import { rankSpreads } from "../src/core/funding-spread.js";

const args = parseArgs(process.argv.slice(2), { capital: 10_000, leverage: 3, slots: 10, dir: "state/spread" });
const engine = new SpreadEngine({
  venues: [new HyperliquidVenue(), new LighterVenue()], dir: args.dir,
  cfg: { capital: args.capital, leverage: args.leverage, strategy: { slots: args.slots } },
  log: (m) => console.log(`${new Date().toISOString().slice(0, 19)} ${m}`),
});
await engine.load();
const pc = (x) => (Number.isFinite(x) ? (x * 100).toFixed(1).padStart(7) + "%" : "      —");

if (args.scan) {
  console.log("reading 14 days of funding for every shared market; the first run takes several minutes…");
  const { plan } = await engine.tick({ force: true, dryRun: true });
  await engine.save(); // keeps the funding cache
  console.log(`\n${"asset".padEnd(14)}${"long on".padEnd(13)}${"short on".padEnd(13)}   gap/yr  after cost`);
  for (const r of rankSpreads(plan.signals).slice(0, 25)) console.log(`${r.asset.padEnd(14)}${r.long.padEnd(13)}${r.short.padEnd(13)}${pc(r.gap)}${pc(r.net)}${r.net > engine.cfg.strategy.enter ? "  ← trade" : ""}`);
  process.exit(0);
}

const pass = async () => { await engine.tick(); console.log(engine.summary()); };
if (args.once) { await pass(); process.exit(0); }
for (;;) {
  try { await pass(); } catch (e) { console.error(`pass failed, retrying next hour: ${e.message}`); }
  const next = Math.ceil((Date.now() + 1000) / 3600_000) * 3600_000 + 120_000; // two minutes after the hour, once funding has settled
  await new Promise((r) => setTimeout(r, next - Date.now()));
}
