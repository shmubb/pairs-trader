// Read-only funding, price and order-book access for the venues used by the funding-spread strategy.
// Each venue: {name, markets(), funding(asset, since), book(asset)} keyed by the Hyperliquid asset name.

import { HyperliquidInfo } from "./hyperliquid.js";

const H = 3600_000;

// Hyperliquid builder-market name → symbol elsewhere, where the names differ.
export const LIGHTER_ALIAS = {
  "xyz:XYZ100": "US100", "xyz:SP500": "US500", "xyz:SKHX": "SKHYNIXUSD", "xyz:SMSN": "SAMSUNGUSD",
  "xyz:CL": "WTI", "xyz:GOLD": "XAU", "xyz:SILVER": "XAG", "xyz:COPPER": "XCU", "xyz:PLATINUM": "XPT",
  "xyz:PALLADIUM": "XPD", "xyz:HYUNDAI": "HYUNDAIUSD", "xyz:EUR": "EURUSD", "xyz:GBP": "GBPUSD", "xyz:JPY": "USDJPY",
};

/** Drop assets whose price differs by more than `tol` between venues: same name, different contract. */
export function matchMarkets(marketsByVenue, tol = 0.03) {
  const out = {};
  for (const [venue, ms] of Object.entries(marketsByVenue)) for (const [a, m] of Object.entries(ms)) (out[a] ||= {})[venue] = m;
  for (const [a, v] of Object.entries(out)) {
    const px = Object.values(v).map((m) => m.px);
    if (px.length < 2 || Math.max(...px) / Math.min(...px) - 1 > tol) delete out[a];
  }
  return out;
}
export const bare = (asset) => asset.replace(/^xyz:/, "");
export const lighterSymbol = (asset) => LIGHTER_ALIAS[asset] || (/^k[A-Z]/.test(asset) ? "1000" + asset.slice(1) : bare(asset));

export class HyperliquidVenue {
  constructor({ info = new HyperliquidInfo() } = {}) { this.name = "hyperliquid"; this.info = info; }

  /** {asset: {px, dayUsd}} for main-dex perps and the xyz builder dex. */
  async markets() {
    const out = {};
    for (const dex of [undefined, "xyz"]) for (const [coin, m] of Object.entries(await this.info.markets(dex))) {
      if (!m.delisted && m.markPx > 0) out[coin] = { px: m.markPx, dayUsd: m.dayNtlVlm };
    }
    return out;
  }

  async funding(asset, since) { return this.info.fundingHistory(asset, since); }

  async book(asset) {
    const b = await this.info.l2Book(asset);
    const side = (s) => s.map((x) => [+x.px, +x.sz]);
    return { bids: side(b.levels[0]), asks: side(b.levels[1]) };
  }
}

export class LighterVenue {
  constructor({ url = "https://mainnet.zklighter.elliot.ai/api/v1", fetchImpl } = {}) {
    this.name = "lighter"; this.url = url; this.fetch = fetchImpl || globalThis.fetch.bind(globalThis); this.ids = null;
  }

  async get(path, q = {}) {
    let err;
    for (let i = 0; i < 4; i++) {
      try {
        const r = await this.fetch(`${this.url}/${path}?${new URLSearchParams(q)}`);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return await r.json();
      } catch (e) { err = e; await new Promise((res) => setTimeout(res, 500 * 2 ** i)); }
    }
    throw new Error(`Lighter ${path}: ${err.message}`);
  }

  /** Pass Hyperliquid's asset names; returns those Lighter lists too. */
  async markets(assets) {
    const rows = (await this.get("orderBookDetails")).order_book_details.filter((m) => m.status === "active");
    const bySym = Object.fromEntries(rows.map((m) => [m.symbol, m]));
    this.ids = {};
    const out = {};
    for (const a of assets) {
      const m = bySym[lighterSymbol(a)];
      const px = m && (+m.mark_price || +m.last_trade_price); // last trade goes stale in thin markets
      if (!(px > 0)) continue;
      this.ids[a] = m.market_id;
      out[a] = { px, dayUsd: +m.daily_quote_token_volume };
    }
    return out;
  }

  async funding(asset, since, now = Date.now()) {
    const r = await this.get("fundings", { market_id: this.ids[asset], resolution: "1h", start_timestamp: Math.floor(since / 1000), end_timestamp: Math.floor(now / 1000), count_back: Math.min(500, Math.ceil((now - since) / H) + 1) });
    // `rate` is in percent; `direction` names the side that pays.
    return r.fundings.map((x) => ({ t: x.timestamp * 1000, rate: (+x.rate / 100) * (x.direction === "long" ? 1 : -1) }));
  }

  async book(asset) {
    const r = await this.get("orderBookOrders", { market_id: this.ids[asset], limit: 50 });
    const side = (s) => s.map((x) => [+x.price, +x.remaining_base_amount]);
    return { bids: side(r.bids), asks: side(r.asks) };
  }
}
