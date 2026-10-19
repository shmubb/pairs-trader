// Prop-firm challenge rules and rule-aware sizing (docs/PROP_CHALLENGES.md).
// Percentages as fractions. ddType: "static" (floor fixed at start × (1 − maxDD)) or
// "trailing" (floor = highest equity × (1 − maxDD)). Sources: firm rulebooks as summarised
// by review sites in October 2026; check the live terms before buying a challenge.

export const CHALLENGES = {
  "hypernova-precision":    { firm: "Hypernova", name: "Precision ($200)",    phases: [0.09], dailyLoss: 0.03, maxDD: 0.03, ddType: "static", posted: 0.185 },
  "hypernova-conservative": { firm: "Hypernova", name: "Conservative ($500)", phases: [0.10], dailyLoss: 0.03, maxDD: 0.06, ddType: "static", posted: 0.194 },
  "hypernova-standard":     { firm: "Hypernova", name: "Standard ($675)",     phases: [0.10], dailyLoss: 0.04, maxDD: 0.07, ddType: "static", posted: 0.319 },
  "hypernova-aggressive":   { firm: "Hypernova", name: "Aggressive",          phases: [0.10], dailyLoss: 0.05, maxDD: 0.08, ddType: "static", posted: null },
  "propr-turbo":            { firm: "Propr", name: "Turbo 1-Step",            phases: [0.09], dailyLoss: 0.03, maxDD: 0.03, ddType: "static", posted: null },
  "propr-pro":              { firm: "Propr", name: "Pro 1-Step",              phases: [0.12], dailyLoss: 0.03, maxDD: 0.05, ddType: "static", posted: null },
  "propr-classic":          { firm: "Propr", name: "Classic 1-Step",          phases: [0.10], dailyLoss: 0.03, maxDD: 0.06, ddType: "static", posted: null },
  "propr-classic-2step":    { firm: "Propr", name: "Classic 2-Step",          phases: [0.05, 0.10], dailyLoss: 0.05, maxDD: 0.08, ddType: "trailing", posted: null },
};

/** Best possible pass rate with zero edge (optional stopping): maxDD / (target + maxDD), per phase. */
export function zeroEdgeCeiling(rule) {
  return rule.phases.reduce((p, T) => p * (rule.maxDD / (T + rule.maxDD)), 1);
}

/** Drawdown floor for the current state. */
export function propFloor(rule, start, hwm) {
  return rule.ddType === "trailing" ? Math.max(start, hwm) * (1 - rule.maxDD) : start * (1 - rule.maxDD);
}

/**
 * Size multiplier from the room left above the floor (room = (equity − floor) / (start × maxDD)).
 *  flat: 1 · half: full size until half the room is used, then linear to 0
 *  cushion: min(1, room) · sqrt: min(1, √room) · cppi: min(3, room) · cppi2: min(3, room²)
 */
export function propSizing(mode, { equity, floor, start, rule }) {
  if (!mode || mode === "flat") return 1;
  const room = Math.max(0, (equity - floor) / (start * rule.maxDD));
  switch (mode) {
    case "half": return Math.min(1, room / 0.5);
    case "cushion": return Math.min(1, room);
    case "sqrt": return Math.min(1, Math.sqrt(room));
    case "cppi": return Math.min(3, room);
    case "cppi2": return Math.min(3, room * room);
    default: return 1;
  }
}
