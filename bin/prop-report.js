#!/usr/bin/env node
// Summarise research/prop/final-*.json (from bin/prop-challenge.js) as markdown tables.
//   node bin/prop-report.js > research/prop/summary.md

import { readdirSync, readFileSync } from "node:fs";

const pc = (x) => (Number.isFinite(x) ? `${Math.round(x * 100)}%` : "—");
const files = readdirSync("research/prop").filter((f) => f.startsWith("final-") && f.endsWith(".json")).sort();
const order = ["hypernova-precision", "hypernova-conservative", "hypernova-standard", "hypernova-aggressive", "propr-turbo", "propr-pro", "propr-classic", "propr-classic-2step"];
const data = files.map((f) => JSON.parse(readFileSync(`research/prop/${f}`, "utf8"))).sort((a, b) => order.indexOf(a.rule) - order.indexOf(b.rule));
const H = [30, 90, 180, 365, 730];
const hLabel = { 30: "1 month", 90: "3 months", 180: "6 months", 365: "12 months", 730: "24 months" };

console.log("Pass rates from bin/prop-challenge.js.\n");
console.log("- **early:** attempts starting Jun 2022 – Jun 2024; settings were chosen on these.");
console.log("- **later:** attempts starting Jul 2024 onward, with the same settings.");
console.log("- **all:** every start date.");
console.log("- **Bracket ranges** are 95% block-bootstrap intervals over start months.");
console.log("- **n/a:** too few start dates (the 24-month \"later\" column would rest on about 4 months of starts).\n");
for (const d of data) {
  const r = d.spec;
  console.log(`### ${r.firm} ${r.name}\n`);
  console.log(`| Rules | |`);
  console.log(`|---|---|`);
  console.log(`| Target | ${r.phases.map(pc).join(" then ")} |`);
  console.log(`| Daily loss limit | ${pc(r.dailyLoss)} |`);
  console.log(`| Max drawdown | ${pc(r.maxDD)} (${r.ddType}) |`);
  console.log(`| Firm's posted 90-day pass rate | ${pc(r.posted)} |`);
  console.log(`| Zero-edge ceiling | ${pc(d.ceiling)} |\n`);
  console.log("| Within | Manual setting | Manual (early / later / all) | Bot setting | Bot (early / later / all) |");
  console.log("|---|---|---|---|---|");
  for (const h of H) {
    const m = d.pick.manual?.[h], b = d.pick.bot?.[h];
    const later = (p, ci) => (p.test.n >= 100 ? `${pc(p.test.pass)}${ci ? ` [${pc(p.test.lo)}–${pc(p.test.hi)}]` : ""}` : "n/a");
    const fm = (p) => (p ? `${pc(p.sel.pass)} / ${later(p, true)} / ${pc(p.all.pass)}` : "—");
    const fb = (p) => (p ? `${pc(p.sel.pass)} / ${later(p, false)} / ${pc(p.all.pass)}` : "—");
    const name = b ? b.name.replace("bot: OI momentum, ", "") : "—";
    const mname = m ? m.name.replace("manual: ", "").replace(", BTC trend", "") : "";
    console.log(`| ${hLabel[h]} | ${mname} | ${fm(m)} | ${name} | ${fb(b)} |`);
  }
  console.log("");
}
