import { Decimal } from "decimal.js";
import { pool } from "../db.js";
import { getCandles } from "../market-data.js";
type Bar={time:number;close:string};
export async function runSmaBacktest(input:{userId:string;symbol:string;timeframe:string;from:string;to:string;fast:number;slow:number;feeBps:number}){
 if(input.fast<2||input.slow<=input.fast||input.slow>200)throw new Error("Invalid moving-average periods");
 if(new Date(input.from)>=new Date(input.to))throw new Error("Backtest start must be before end");
 // Ensure the local candle cache is populated from the active provider before querying the window.
 await getCandles(input.symbol,input.timeframe,1000);
 const data=await pool.query("SELECT extract(epoch from open_time)::double precision AS time,close::text FROM market_candles WHERE instrument=$1 AND timeframe=$2 AND open_time BETWEEN $3 AND $4 ORDER BY open_time",[input.symbol,input.timeframe,input.from,input.to]);
 const bars:Bar[]=data.rows;if(bars.length<input.slow+2)throw new Error(`Not enough historical candles for the selected period (found ${bars.length}, need at least ${input.slow+2}). Widen the date range or choose a shorter timeframe.`);
 const closes=bars.map(b=>new Decimal(b.close));let cash=new Decimal(1),entry:Decimal|null=null,peak=new Decimal(1),maxDrawdown=new Decimal(0),wins=0,losses=0,grossWin=new Decimal(0),grossLoss=new Decimal(0),trades=0;
 const fee=new Decimal(input.feeBps).div(10000);
 for(let i=input.slow;i<closes.length;i++){
  const fastNow=closes.slice(i-input.fast,i).reduce((a,b)=>a.plus(b),new Decimal(0)).div(input.fast);
  const slowNow=closes.slice(i-input.slow,i).reduce((a,b)=>a.plus(b),new Decimal(0)).div(input.slow);
  const fastPrev=closes.slice(i-input.fast-1,i-1).reduce((a,b)=>a.plus(b),new Decimal(0)).div(input.fast);
  const slowPrev=closes.slice(i-input.slow-1,i-1).reduce((a,b)=>a.plus(b),new Decimal(0)).div(input.slow);
  const price=closes[i];
  if(!entry&&fastPrev.lte(slowPrev)&&fastNow.gt(slowNow)){entry=price;cash=cash.mul(new Decimal(1).minus(fee));}
  else if(entry&&fastPrev.gte(slowPrev)&&fastNow.lt(slowNow)){
   const pnl=price.div(entry).minus(1).minus(fee.mul(2));cash=cash.mul(new Decimal(1).plus(pnl));trades++;
   if(pnl.gt(0)){wins++;grossWin=grossWin.plus(pnl);}else{losses++;grossLoss=grossLoss.plus(pnl.abs());}entry=null;
  }
  if(cash.gt(peak))peak=cash;const dd=peak.minus(cash).div(peak);if(dd.gt(maxDrawdown))maxDrawdown=dd;
 }
 if(entry){const pnl=closes[closes.length-1].div(entry).minus(1).minus(fee);cash=cash.mul(new Decimal(1).plus(pnl));trades++;if(pnl.gt(0)){wins++;grossWin=grossWin.plus(pnl);}else{losses++;grossLoss=grossLoss.plus(pnl.abs());}}
 const metrics={bars:bars.length,trades,wins,losses,winRate:trades?new Decimal(wins).div(trades).mul(100).toFixed(2):"0.00",netReturnPct:cash.minus(1).mul(100).toFixed(2),maxDrawdownPct:maxDrawdown.mul(100).toFixed(2),profitFactor:grossLoss.gt(0)?grossWin.div(grossLoss).toFixed(3):grossWin.gt(0)?"Infinity":"0",endingEquity:cash.toFixed(6),method:"SMA crossover; long-only; close-to-close; fees applied; no slippage"};
 const saved=await pool.query("INSERT INTO backtest_runs(user_id,instrument,timeframe,from_time,to_time,status,metrics,completed_at) VALUES($1,$2,$3,$4,$5,'completed',$6,now()) RETURNING id,status,metrics,created_at,completed_at",[input.userId,input.symbol,input.timeframe,input.from,input.to,JSON.stringify(metrics)]);
 return saved.rows[0];
}
