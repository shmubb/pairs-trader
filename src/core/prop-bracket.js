// The manual "pass-only" bracket plan for prop-firm challenges (docs/PROP_CHALLENGES.md).
//
// Once a day at 00:00 UTC:
//  - no trade open → open ONE trade (direction from the signal) with a stop and a take-profit:
//      loss at stop  L = min(lossFrac × daily limit × day reference, room above the floor − buffer)
//      gain at TP    G = distance to the target (+ costs), split over `steps` trades
//      stop distance = stopSig × daily vol × √holdDays  →  notional = L / stop distance
//      TP distance   = G / notional
//  - trade open → if tonight's daily reference (higher of balance and equity) is above the
//    level the stop was set for, RAISE the stop so a stop-out tomorrow still loses less than
//    lossFrac × the daily limit. If there is no room left, take the profit instead.
//  - no room above the floor → stalled (stop trading this account).
// One trade whose take-profit finishes the challenge and whose stop sits just inside the
// limits is the zero-edge optimum: it reaches maxDD / (target + maxDD) without any edge.

export const BRACKET_DEFAULTS = { lossFrac: 0.9, steps: 1, stopSig: 1.5, holdDays: 3, maxNotional: 5, costBps: 6, buffer: 0.002 };

/**
 * Plan a new bracket. All money values in account currency.
 * rule: {phases:[target], dailyLoss, maxDD, ddType}; state: {start, equity, floor, dayRef, phase}
 * px: entry price; sigDay: daily vol of the coin (fraction); dir: +1 long / −1 short.
 * Returns {action:"open", notional, size, stop, tp, lossAtStop, gainAtTp} | {action:"stalled"} | {action:"none"}.
 */
export function planBracket(rule, state, { px, sigDay, dir }, p = BRACKET_DEFAULTS) {
  const { start, equity, floor, dayRef, phase = 0 } = state;
  if (!(px > 0 && sigDay > 0 && dir)) return { action: "none" };
  const room = (equity - floor) / equity - p.buffer;
  const L = Math.min((p.lossFrac * rule.dailyLoss * dayRef) / equity, room);
  if (L <= 0.001) return { action: "stalled" };
  const need = (start * (1 + rule.phases[phase]) - equity) / equity + ((2 * p.costBps) / 1e4) * 2;
  const G = Math.max(need / p.steps, 0.002);
  const stopDist = Math.min(0.5, p.stopSig * sigDay * Math.sqrt(p.holdDays));
  const notionalFrac = Math.min(L / stopDist, p.maxNotional);
  const tpDist = G / notionalFrac;
  const notional = notionalFrac * equity;
  return {
    action: "open", dir, notional, notionalFrac, size: notional / px,
    stop: px * (1 - dir * stopDist), tp: px * (1 + dir * tpDist),
    lossAtStop: notionalFrac * stopDist * equity, gainAtTp: G * equity,
    holdUntilDays: p.holdDays * 4,
  };
}

/**
 * Daily stop check for an open bracket. q: signed position size (coins); px: price now;
 * stop: current stop. Returns {action:"keep"} | {action:"raise", stop} | {action:"close"}.
 */
export function tightenStop(rule, { equity, balance }, { q, px, stop }, p = BRACKET_DEFAULTS) {
  const ref = Math.max(equity, balance);
  const eqAtStop = ref * (1 - p.lossFrac * rule.dailyLoss);
  const need = px + (eqAtStop - equity) / q;
  const next = q > 0 ? Math.max(stop ?? 0, need) : Math.min(stop ?? Infinity, need);
  if ((q > 0 && next >= px) || (q < 0 && next <= px)) return { action: "close" };
  if (next !== stop) return { action: "raise", stop: next };
  return { action: "keep" };
}
