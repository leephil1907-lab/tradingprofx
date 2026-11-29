import { EventEmitter } from "node:events";
import { pool } from "./db.js";
import { closeDemoPosition } from "./engine/trading.js";

export const marketBus = new EventEmitter();
const pairs: Record<string,string> = { EURUSD:"EUR/USD", GBPUSD:"GBP/USD", USDJPY:"USD/JPY", XAUUSD:"XAU/USD", BTCUSD:"BTC/USD" };
let timer: NodeJS.Timeout | undefined;
let polling = false;
let globalLastUpdate: string | null = null;

export function marketStatus() {
 const fresh = Boolean(globalLastUpdate && Date.now() - new Date(globalLastUpdate).getTime() < 120000);
 return { provider: process.env.TWELVEDATA_API_KEY ? "twelvedata" : "unconfigured", connected: fresh, lastUpdate: globalLastUpdate, message: fresh ? "Provider quotes received" : process.env.TWELVEDATA_API_KEY ? "Provider configured; waiting for fresh quotes" : "Set TWELVEDATA_API_KEY to enable market data" };
}

async function poll() {
 const key = process.env.TWELVEDATA_API_KEY;
 if (!key || polling) return;
 polling = true;
 try {
  for (const [symbol,pair] of Object.entries(pairs)) {
   try {
    const url = new URL("https://api.twelvedata.com/quote");
    url.searchParams.set("symbol",pair); url.searchParams.set("apikey",key);
    const response = await fetch(url,{signal:AbortSignal.timeout(8000)});
    if (!response.ok) continue;
    const data: any = await response.json();
    const price = Number(data.close), change = Number(data.percent_change);
    if (!Number.isFinite(price) || price <= 0) continue;
    const sourceTime = data.datetime ? new Date(data.datetime) : new Date();
    if (!Number.isFinite(sourceTime.getTime()) || Date.now()-sourceTime.getTime() > 5*60*1000) continue;
    const providerBid = Number(data.bid), providerAsk = Number(data.ask);
    const hasProviderSpread = Number.isFinite(providerBid) && Number.isFinite(providerAsk) && providerBid > 0 && providerAsk >= providerBid;
    const paperBps = Number(process.env.PAPER_SPREAD_BPS ?? 1.5);
    const modeled = !hasProviderSpread && Number.isFinite(paperBps) && paperBps > 0;
    const executionReady = hasProviderSpread || modeled;
    const bid = hasProviderSpread ? providerBid : modeled ? price * (1-paperBps/20000) : null;
    const ask = hasProviderSpread ? providerAsk : modeled ? price * (1+paperBps/20000) : null;
    const executionSource = hasProviderSpread ? "provider" : modeled ? "paper_modeled" : "none";
    const quote = {symbol,bid:bid===null?null:bid.toString(),ask:ask===null?null:ask.toString(),last:price.toString(),executionReady,executionSource,changePercent:Number.isFinite(change)?change:null,provider:"twelvedata",sourceTime:sourceTime.toISOString(),receivedAt:new Date().toISOString()};
    await pool.query("INSERT INTO market_quotes(instrument,mid,bid,ask,execution_ready,execution_source,provider,source_time,received_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,now()) ON CONFLICT(instrument) DO UPDATE SET mid=EXCLUDED.mid,bid=EXCLUDED.bid,ask=EXCLUDED.ask,execution_ready=EXCLUDED.execution_ready,execution_source=EXCLUDED.execution_source,provider=EXCLUDED.provider,source_time=EXCLUDED.source_time,received_at=now()",[symbol,quote.last,quote.bid,quote.ask,executionReady,executionSource,quote.provider,sourceTime]);
    globalLastUpdate = quote.receivedAt;
    marketBus.emit("quote",quote);
    if (bid !== null && ask !== null) await triggerProtectiveOrders(symbol,bid,ask);
   } catch (error) { console.error("Market quote error",symbol,error instanceof Error?error.message:error); }
  }
 } finally { polling = false; }
}

export function startMarketData() {
 if (timer) return;
 void poll();
 timer = setInterval(()=>void poll(),Number(process.env.MARKET_POLL_MS||60000));
}
export function stopMarketData() { if(timer) clearInterval(timer); timer=undefined; }
export async function getQuotes() {
 const r=await pool.query("SELECT q.instrument AS symbol,i.name,q.bid::text,q.ask::text,q.mid::text AS last,q.execution_ready,q.execution_source,q.provider,q.source_time,q.received_at FROM market_quotes q JOIN instruments i ON i.symbol=q.instrument WHERE q.received_at>now()-interval '120 seconds' ORDER BY q.instrument");
 return r.rows;
}
export async function getCandles(symbol:string,interval:string,limit:number) {
 if (!pairs[symbol]) return [];
 let r=await pool.query("SELECT extract(epoch from open_time)::double precision AS time,open::float8,high::float8,low::float8,close::float8,COALESCE(volume,0)::float8 AS volume FROM market_candles WHERE instrument=$1 AND timeframe=$2 ORDER BY open_time DESC LIMIT $3",[symbol,interval,limit]);
 if (r.rows.length < Math.min(limit,80) && process.env.TWELVEDATA_API_KEY) {
  const map:Record<string,string>={"1m":"1min","5m":"5min","15m":"15min","1h":"1h","4h":"4h","1d":"1day"};
  try {
   const url=new URL("https://api.twelvedata.com/time_series");
   url.searchParams.set("symbol",pairs[symbol]); url.searchParams.set("interval",map[interval]||"1h");
   url.searchParams.set("outputsize",String(Math.min(limit,500))); url.searchParams.set("apikey",process.env.TWELVEDATA_API_KEY);
   const response=await fetch(url,{signal:AbortSignal.timeout(12000)}); const data:any=await response.json();
   if(Array.isArray(data.values)) for(const v of data.values.reverse()) {
    await pool.query("INSERT INTO market_candles(instrument,timeframe,open_time,open,high,low,close,volume,provider) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'twelvedata') ON CONFLICT(instrument,timeframe,open_time) DO UPDATE SET open=EXCLUDED.open,high=EXCLUDED.high,low=EXCLUDED.low,close=EXCLUDED.close,volume=EXCLUDED.volume,provider=EXCLUDED.provider",[symbol,interval,new Date(v.datetime),v.open,v.high,v.low,v.close,v.volume||0]);
   }
  } catch(error) { console.error("Candle history error",symbol,interval,error instanceof Error?error.message:error); }
  r=await pool.query("SELECT extract(epoch from open_time)::double precision AS time,open::float8,high::float8,low::float8,close::float8,COALESCE(volume,0)::float8 AS volume FROM market_candles WHERE instrument=$1 AND timeframe=$2 ORDER BY open_time DESC LIMIT $3",[symbol,interval,limit]);
 }
 return r.rows.reverse();
}
async function triggerProtectiveOrders(symbol:string,bid:number,ask:number) {
 const r=await pool.query("SELECT p.id,p.account_id,a.user_id,p.side,p.stop_loss,p.take_profit FROM positions p JOIN trading_accounts a ON a.id=p.account_id WHERE p.instrument=$1 AND p.status='open' AND a.account_type='demo' AND (p.stop_loss IS NOT NULL OR p.take_profit IS NOT NULL)",[symbol]);
 for(const p of r.rows) {
  const exit=p.side==="buy"?bid:ask, stop=p.stop_loss===null?null:Number(p.stop_loss), take=p.take_profit===null?null:Number(p.take_profit);
  const hit=p.side==="buy"?(stop!==null&&exit<=stop)||(take!==null&&exit>=take):(stop!==null&&exit>=stop)||(take!==null&&exit<=take);
  if(hit) try { await closeDemoPosition(p.user_id,p.account_id,p.id); marketBus.emit("risk-event",{type:"protective-order-triggered",positionId:p.id,symbol}); }
  catch(error) { console.error("Protective order execution failed",p.id,error instanceof Error?error.message:error); }
 }
}
