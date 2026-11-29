import { EventEmitter } from "node:events";
import { pool } from "./db.js";
import { closeDemoPosition, fillPendingOrders } from "./engine/trading.js";
import { evaluateActivePropAccounts } from "./engine/prop.js";

export const marketBus = new EventEmitter();

/**
 * Market data layer.
 *
 * Primary provider: Twelve Data (requires TWELVEDATA_API_KEY).
 * Fallback provider (keyless, real market data):
 *   - Kraken public API for crypto (real bid/ask, streaming-grade REST ticker)
 *   - Yahoo Finance public endpoints for FX, metals, indices and energy (last price + modeled demo spread)
 *
 * Quotes written by the fallback are always labelled with their provider and execution_source so the UI
 * can distinguish provider bid/ask from the modeled demo spread. Nothing here is fabricated: the fallback
 * uses real market prices from public endpoints; only the bid/ask split for mid-only sources is modeled
 * and explicitly marked.
 */

interface InstrumentSpec {
  symbol: string;
  td: string;            // Twelve Data symbol
  kraken?: string;       // Kraken pair (crypto)
  yahoo?: string;        // Yahoo Finance symbol
}

export const INSTRUMENTS: InstrumentSpec[] = [
  { symbol: "EURUSD", td: "EUR/USD", yahoo: "EURUSD=X" },
  { symbol: "GBPUSD", td: "GBP/USD", yahoo: "GBPUSD=X" },
  { symbol: "USDJPY", td: "USD/JPY", yahoo: "USDJPY=X" },
  { symbol: "USDCHF", td: "USD/CHF", yahoo: "USDCHF=X" },
  { symbol: "USDCAD", td: "USD/CAD", yahoo: "USDCAD=X" },
  { symbol: "AUDUSD", td: "AUD/USD", yahoo: "AUDUSD=X" },
  { symbol: "EURGBP", td: "EUR/GBP", yahoo: "EURGBP=X" },
  { symbol: "XAUUSD", td: "XAU/USD", yahoo: "GC=F" },
  { symbol: "XAGUSD", td: "XAG/USD", yahoo: "SI=F" },
  { symbol: "USOIL", td: "WTI/USD", yahoo: "CL=F" },
  { symbol: "BTCUSD", td: "BTC/USD", kraken: "XBT/USD" },
  { symbol: "ETHUSD", td: "ETH/USD", kraken: "ETH/USD" },
  { symbol: "SOLUSD", td: "SOL/USD", kraken: "SOL/USD" },
  { symbol: "US500", td: "SPX", yahoo: "^GSPC" },
  { symbol: "NAS100", td: "NDX", yahoo: "^NDX" },
  { symbol: "GER40", td: "DAX", yahoo: "^GDAXI" },
];

const SPEC_BY_SYMBOL = new Map(INSTRUMENTS.map((i) => [i.symbol, i]));

export type ProviderName = "twelvedata" | "kraken" | "yahoo";

export function activeProvider(): ProviderName | "none" {
  if (process.env.TWELVEDATA_API_KEY) return "twelvedata";
  return "kraken";
}

let timer: NodeJS.Timeout | undefined;
let polling = false;
let rotationCursor = 0;
const lastUpdateByProvider: Record<string, string | null> = { twelvedata: null, kraken: null, yahoo: null };

function freshWithin(iso: string | null, ms: number) {
  return Boolean(iso && Date.now() - new Date(iso).getTime() < ms);
}

export function marketStatus() {
  const provider = activeProvider();
  const twelvedataKey = Boolean(process.env.TWELVEDATA_API_KEY);
  const anyFresh = Object.values(lastUpdateByProvider).some((t) => freshWithin(t, 120_000));
  return {
    provider: twelvedataKey ? "twelvedata" : "kraken+yahoo",
    primaryProvider: twelvedataKey ? "twelvedata" : null,
    fallbackActive: !twelvedataKey,
    connected: anyFresh,
    lastUpdate: lastUpdateByProvider.kraken || lastUpdateByProvider.yahoo || lastUpdateByProvider.twelvedata,
    sources: {
      twelvedata: { configured: twelvedataKey, lastUpdate: lastUpdateByProvider.twelvedata },
      kraken: { configured: true, lastUpdate: lastUpdateByProvider.kraken },
      yahoo: { configured: true, lastUpdate: lastUpdateByProvider.yahoo },
    },
    message: twelvedataKey
      ? anyFresh
        ? "Twelve Data quotes received"
        : "Twelve Data configured; waiting for fresh quotes"
      : anyFresh
        ? "Public fallback feed active (Kraken crypto, Yahoo FX/metals/indices). Add TWELVEDATA_API_KEY for Twelve Data pricing."
        : "Fallback feed starting; waiting for fresh quotes",
  };
}

async function persistQuote(q: {
  symbol: string; mid: number; bid: number | null; ask: number | null; executionReady: boolean;
  executionSource: string; provider: string; sourceTime: Date;
}) {
  await pool.query(
    "INSERT INTO market_quotes(instrument,mid,bid,ask,execution_ready,execution_source,provider,source_time,received_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,now()) ON CONFLICT(instrument) DO UPDATE SET mid=EXCLUDED.mid,bid=EXCLUDED.bid,ask=EXCLUDED.ask,execution_ready=EXCLUDED.execution_ready,execution_source=EXCLUDED.execution_source,provider=EXCLUDED.provider,source_time=EXCLUDED.source_time,received_at=now()",
    [q.symbol, q.mid.toString(), q.bid === null ? null : q.bid.toString(), q.ask === null ? null : q.ask.toString(), q.executionReady, q.executionSource, q.provider, q.sourceTime]
  );
  lastUpdateByProvider[q.provider] = new Date().toISOString();
  marketBus.emit("quote", {
    symbol: q.symbol, bid: q.bid === null ? null : q.bid.toString(), ask: q.ask === null ? null : q.ask.toString(),
    last: q.mid.toString(), executionReady: q.executionReady, executionSource: q.executionSource,
    provider: q.provider, sourceTime: q.sourceTime.toISOString(), receivedAt: new Date().toISOString(),
  });
}

// ---------------------------------------------------------------- Twelve Data
const TD_INTERVAL: Record<string, string> = { "1m": "1min", "5m": "5min", "15m": "15min", "1h": "1h", "4h": "4h", "1d": "1day" };
const TD_PER_CYCLE = 6; // respects the free tier budget (8 credits/minute)

async function pollTwelveData() {
  const key = process.env.TWELVEDATA_API_KEY!;
  const slice: InstrumentSpec[] = [];
  for (let i = 0; i < TD_PER_CYCLE; i++) slice.push(INSTRUMENTS[(rotationCursor + i) % INSTRUMENTS.length]);
  rotationCursor = (rotationCursor + TD_PER_CYCLE) % INSTRUMENTS.length;
  const paperBps = Number(process.env.PAPER_SPREAD_BPS ?? 1.5);
  for (const spec of slice) {
    try {
      const url = new URL("https://api.twelvedata.com/quote");
      url.searchParams.set("symbol", spec.td);
      url.searchParams.set("apikey", key);
      const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (!response.ok) continue;
      const data: any = await response.json();
      if (data.status === "error" || data.code) continue;
      const price = Number(data.close);
      if (!Number.isFinite(price) || price <= 0) continue;
      const sourceTime = data.datetime ? new Date(data.datetime) : new Date();
      if (!Number.isFinite(sourceTime.getTime()) || Date.now() - sourceTime.getTime() > 10 * 60 * 1000) continue;
      const providerBid = Number(data.bid);
      const providerAsk = Number(data.ask);
      const hasProviderSpread = Number.isFinite(providerBid) && Number.isFinite(providerAsk) && providerBid > 0 && providerAsk >= providerBid;
      const modeled = !hasProviderSpread && paperBps > 0;
      await persistQuote({
        symbol: spec.symbol, mid: price,
        bid: hasProviderSpread ? providerBid : modeled ? price * (1 - paperBps / 20000) : null,
        ask: hasProviderSpread ? providerAsk : modeled ? price * (1 + paperBps / 20000) : null,
        executionReady: hasProviderSpread || modeled,
        executionSource: hasProviderSpread ? "provider" : modeled ? "paper_modeled" : "none",
        provider: "twelvedata", sourceTime,
      });
    } catch (error) {
      console.error("Twelve Data quote error", spec.symbol, error instanceof Error ? error.message : error);
    }
  }
}

// ---------------------------------------------------------------- Kraken (crypto, real bid/ask)
async function pollKraken() {
  const crypto = INSTRUMENTS.filter((i) => i.kraken);
  if (!crypto.length) return;
  try {
    const pairs = crypto.map((i) => i.kraken!.replace("/", "")).join(",");
    const response = await fetch(`https://api.kraken.com/0/public/Ticker?pair=${pairs}`, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) return;
    const data: any = await response.json();
    if (data.error?.length) return;
    for (const spec of crypto) {
      const entry = data.result?.[spec.kraken!.replace("/", "")] || data.result?.[Object.keys(data.result || {}).find((k) => normalizeKrakenKey(k) === spec.symbol) || ""];
      if (!entry) continue;
      const bid = Number(entry.b?.[0]);
      const ask = Number(entry.a?.[0]);
      const mid = Number(entry.c?.[0]);
      if (!Number.isFinite(mid) || mid <= 0) continue;
      await persistQuote({
        symbol: spec.symbol, mid, bid: Number.isFinite(bid) ? bid : null, ask: Number.isFinite(ask) ? ask : null,
        executionReady: Number.isFinite(bid) && Number.isFinite(ask) && bid > 0 && ask >= bid,
        executionSource: "provider", provider: "kraken", sourceTime: new Date(),
      });
    }
  } catch (error) {
    console.error("Kraken quote error", error instanceof Error ? error.message : error);
  }
}

function normalizeKrakenKey(key: string): string {
  const LEGACY: Record<string, string> = { XBT: "BTC", DG: "DOGE" };
  let base: string;
  if (key.endsWith("ZUSD")) base = key.slice(0, -4);
  else if (key.endsWith("USD")) base = key.slice(0, -3);
  else return key;
  if (base.startsWith("X") && base.length === 4) base = base.slice(1);
  base = LEGACY[base] || base;
  return base + "USD";
}

// ---------------------------------------------------------------- Yahoo (FX / metals / indices / energy)
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36";

async function pollYahoo() {
  const list = INSTRUMENTS.filter((i) => i.yahoo);
  const paperBps = Number(process.env.PAPER_SPREAD_BPS ?? 1.5);
  for (let offset = 0; offset < list.length; offset += 16) {
    const chunk = list.slice(offset, offset + 16);
    try {
      const symbols = chunk.map((i) => encodeURIComponent(i.yahoo!)).join(",");
      const response = await fetch(`https://query1.finance.yahoo.com/v8/finance/spark?symbols=${symbols}&range=1d&interval=5m`, {
        headers: { "User-Agent": UA, Accept: "application/json" },
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) continue;
      const data: any = await response.json();
      for (const spec of chunk) {
        const entry = data[spec.yahoo!];
        if (!entry || entry.fulldayPrice == null) continue;
        const price = Number(entry.fulldayPrice);
        if (!Number.isFinite(price) || price <= 0) continue;
        await persistQuote({
          symbol: spec.symbol, mid: price,
          bid: paperBps > 0 ? price * (1 - paperBps / 20000) : null,
          ask: paperBps > 0 ? price * (1 + paperBps / 20000) : null,
          executionReady: paperBps > 0,
          executionSource: paperBps > 0 ? "paper_modeled" : "none",
          provider: "yahoo", sourceTime: new Date(),
        });
      }
    } catch (error) {
      console.error("Yahoo quote error", error instanceof Error ? error.message : error);
    }
  }
}

async function poll() {
  if (polling) return;
  polling = true;
  try {
    if (process.env.TWELVEDATA_API_KEY) {
      await pollTwelveData();
      await pollKraken(); // crypto stays on real provider bid/ask even with Twelve Data enabled
    } else {
      await pollKraken();
      await pollYahoo();
    }
    // fresh quotes may now trigger protective orders and fill pending orders
    const fresh = await pool.query("SELECT instrument,bid::text,ask::text FROM market_quotes WHERE received_at > now() - interval '60 seconds' AND bid IS NOT NULL AND ask IS NOT NULL");
    for (const row of fresh.rows) {
      await triggerProtectiveOrders(row.instrument, Number(row.bid), Number(row.ask));
    }
    await fillPendingOrders();
    // Funded-programme rules are evaluated server-side on every poll: day rollovers,
    // soft daily-loss locks, drawdown breaches and evaluation passes.
    await evaluateActivePropAccounts();
  } catch (error) {
    console.error("Market poll error", error instanceof Error ? error.message : error);
  } finally {
    polling = false;
  }
}

export function startMarketData() {
  if (timer) return;
  void poll();
  const intervalMs = Number(process.env.MARKET_POLL_MS || (process.env.TWELVEDATA_API_KEY ? 60000 : 30000));
  timer = setInterval(() => void poll(), intervalMs);
}
export function stopMarketData() {
  if (timer) clearInterval(timer);
  timer = undefined;
}

export async function getQuotes() {
  const r = await pool.query(
    "SELECT q.instrument AS symbol,i.name,q.bid::text,q.ask::text,q.mid::text AS last,q.execution_ready,q.execution_source,q.provider,q.source_time,q.received_at FROM market_quotes q JOIN instruments i ON i.symbol=q.instrument WHERE q.received_at>now()-interval '120 seconds' ORDER BY q.instrument"
  );
  return r.rows;
}

// ---------------------------------------------------------------- candle history
const YAHOO_TF: Record<string, { interval: string; range: string }> = {
  "1m": { interval: "1m", range: "5d" },
  "5m": { interval: "5m", range: "1mo" },
  "15m": { interval: "15m", range: "1mo" },
  "1h": { interval: "60m", range: "3mo" },
  "4h": { interval: "60m", range: "6mo" },
  "1d": { interval: "1d", range: "2y" },
};
const KRAKEN_TF: Record<string, number> = { "1m": 1, "5m": 5, "15m": 15, "1h": 60, "4h": 240, "1d": 1440 };

interface CandleRow { time: number; open: number; high: number; low: number; close: number; volume: number }

function aggregate(candles: CandleRow[], factor: number): CandleRow[] {
  if (factor <= 1) return candles;
  const out: CandleRow[] = [];
  let cur: CandleRow | null = null;
  for (const c of candles) {
    const bucket = Math.floor(c.time / (factor * 60)) * factor * 60;
    if (!cur || cur.time !== bucket) {
      if (cur) out.push(cur);
      cur = { time: bucket, open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume };
    } else {
      cur.high = Math.max(cur.high, c.high);
      cur.low = Math.min(cur.low, c.low);
      cur.close = c.close;
      cur.volume += c.volume;
    }
  }
  if (cur) out.push(cur);
  return out;
}

async function fetchCandles(spec: InstrumentSpec, interval: string, limit: number): Promise<{ candles: CandleRow[]; provider: string }> {
  // Twelve Data primary when configured
  if (process.env.TWELVEDATA_API_KEY) {
    try {
      const url = new URL("https://api.twelvedata.com/time_series");
      url.searchParams.set("symbol", spec.td);
      url.searchParams.set("interval", TD_INTERVAL[interval] || "1h");
      url.searchParams.set("outputsize", String(Math.min(limit, 500)));
      url.searchParams.set("apikey", process.env.TWELVEDATA_API_KEY);
      const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
      const data: any = await response.json();
      if (Array.isArray(data.values) && data.values.length) {
        const candles = data.values
          .map((v: any) => ({ time: Math.floor(new Date(v.datetime).getTime() / 1000), open: Number(v.open), high: Number(v.high), low: Number(v.low), close: Number(v.close), volume: Number(v.volume || 0) }))
          .filter((c: CandleRow) => Number.isFinite(c.close) && c.close > 0)
          .sort((a: CandleRow, b: CandleRow) => a.time - b.time);
        return { candles, provider: "twelvedata" };
      }
    } catch (error) {
      console.error("Twelve Data candle error", spec.symbol, interval, error instanceof Error ? error.message : error);
    }
  }
  // Kraken for crypto
  if (spec.kraken) {
    try {
      const url = `https://api.kraken.com/0/public/OHLC?pair=${encodeURIComponent(spec.kraken.replace("/", ""))}&interval=${KRAKEN_TF[interval] || 60}`;
      const response = await fetch(url, { signal: AbortSignal.timeout(12000) });
      const data: any = await response.json();
      if (!data.error?.length && data.result) {
        const key = Object.keys(data.result).find((k) => k !== "last");
        const rows: any[] = key ? data.result[key] : [];
        const candles = rows.map((r) => ({ time: Number(r[0]), open: Number(r[1]), high: Number(r[2]), low: Number(r[3]), close: Number(r[4]), volume: Number(r[6]) }));
        return { candles, provider: "kraken" };
      }
    } catch (error) {
      console.error("Kraken candle error", spec.symbol, interval, error instanceof Error ? error.message : error);
    }
  }
  // Yahoo for everything else
  if (spec.yahoo) {
    try {
      const cfg = YAHOO_TF[interval] || { interval: "1d", range: "1y" };
      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(spec.yahoo)}?range=${cfg.range}&interval=${cfg.interval}`;
      const response = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(15000) });
      const data: any = await response.json();
      const result = data?.chart?.result?.[0];
      if (result) {
        const ts: number[] = result.timestamp || [];
        const q = result.indicators?.quote?.[0] || {};
        let candles: CandleRow[] = [];
        for (let i = 0; i < ts.length; i++) {
          if (q.close?.[i] == null) continue;
          candles.push({ time: ts[i], open: q.open?.[i] ?? q.close[i], high: q.high?.[i] ?? q.close[i], low: q.low?.[i] ?? q.close[i], close: q.close[i], volume: q.volume?.[i] ?? 0 });
        }
        if (interval === "4h") candles = aggregate(candles, 4);
        return { candles, provider: "yahoo" };
      }
    } catch (error) {
      console.error("Yahoo candle error", spec.symbol, interval, error instanceof Error ? error.message : error);
    }
  }
  return { candles: [], provider: "none" };
}

export async function getCandles(symbol: string, interval: string, limit: number) {
  const spec = SPEC_BY_SYMBOL.get(symbol);
  if (!spec) return [];
  const read = () =>
    pool.query(
      "SELECT extract(epoch from open_time)::double precision AS time,open::float8,high::float8,low::float8,close::float8,COALESCE(volume,0)::float8 AS volume FROM market_candles WHERE instrument=$1 AND timeframe=$2 ORDER BY open_time DESC LIMIT $3",
      [symbol, interval, limit]
    );
  let r = await read();
  if (r.rows.length < Math.min(limit, 80)) {
    const { candles, provider } = await fetchCandles(spec, interval, limit);
    if (candles.length) {
      // Single batched upsert — one round trip even over a remote (pooler) database.
      await pool.query(
        `INSERT INTO market_candles(instrument,timeframe,open_time,open,high,low,close,volume,provider)
         SELECT $1, $2, t, o, h, l, c, v, $3
         FROM unnest($4::timestamptz[], $5::numeric[], $6::numeric[], $7::numeric[], $8::numeric[], $9::numeric[]) AS x(t,o,h,l,c,v)
         ON CONFLICT(instrument,timeframe,open_time) DO UPDATE SET
           open=EXCLUDED.open, high=EXCLUDED.high, low=EXCLUDED.low, close=EXCLUDED.close,
           volume=EXCLUDED.volume, provider=EXCLUDED.provider`,
        [
          symbol,
          interval,
          provider,
          candles.map((c) => new Date(c.time * 1000).toISOString()),
          candles.map((c) => String(c.open)),
          candles.map((c) => String(c.high)),
          candles.map((c) => String(c.low)),
          candles.map((c) => String(c.close)),
          candles.map((c) => String(c.volume)),
        ]
      );
    }
    r = await read();
  }
  return r.rows.reverse();
}

async function triggerProtectiveOrders(symbol: string, bid: number, ask: number) {
  const r = await pool.query(
    "SELECT p.id,p.account_id,a.user_id,p.side,p.stop_loss,p.take_profit FROM positions p JOIN trading_accounts a ON a.id=p.account_id WHERE p.instrument=$1 AND p.status='open' AND a.account_type='demo' AND (p.stop_loss IS NOT NULL OR p.take_profit IS NOT NULL)",
    [symbol]
  );
  for (const p of r.rows) {
    const exit = p.side === "buy" ? bid : ask;
    const stop = p.stop_loss === null ? null : Number(p.stop_loss);
    const take = p.take_profit === null ? null : Number(p.take_profit);
    const hit = p.side === "buy" ? (stop !== null && exit <= stop) || (take !== null && exit >= take) : (stop !== null && exit >= stop) || (take !== null && exit <= take);
    if (hit)
      try {
        await closeDemoPosition(p.user_id, p.account_id, p.id);
        marketBus.emit("risk-event", { type: "protective-order-triggered", positionId: p.id, symbol });
      } catch (error) {
        console.error("Protective order execution failed", p.id, error instanceof Error ? error.message : error);
      }
  }
}
