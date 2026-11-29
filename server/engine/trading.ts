import Decimal from "decimal.js";
import { pool, transaction } from "../db.js";
import { D, requiredMargin, unrealizedPnl } from "./math.js";
type PlaceOrder={accountId:string;userId:string;symbol:string;side:"buy"|"sell";quantity:string;stopLoss?:string;takeProfit?:string;idempotencyKey:string};
export async function accountSnapshot(accountId:string){
 const a=await pool.query("SELECT * FROM trading_accounts WHERE id=$1",[accountId]);if(!a.rowCount)throw new Error("Account not found");
 const balance=await pool.query("SELECT COALESCE(SUM(amount),0)::text AS balance FROM ledger_entries WHERE account_id=$1",[accountId]);
 const positions=await pool.query("SELECT p.*,q.bid,q.ask,i.contract_size FROM positions p JOIN instruments i ON i.symbol=p.instrument LEFT JOIN market_quotes q ON q.instrument=p.instrument WHERE p.account_id=$1 AND p.status='open'",[accountId]);
 let floating=new Decimal(0),used=new Decimal(0);
 for(const p of positions.rows){if(p.bid&&p.ask){const mark=p.side==="buy"?p.bid:p.ask;floating=floating.plus(unrealizedPnl(p.side,p.entry_price,mark,p.quantity,p.contract_size));}used=used.plus(requiredMargin(D(p.entry_price).mul(p.quantity).mul(p.contract_size),a.rows[0].leverage));}
 const bal=D(balance.rows[0].balance);return {account:a.rows[0],balance:bal.toFixed(2),equity:bal.plus(floating).toFixed(2),floatingPnl:floating.toFixed(2),usedMargin:used.toFixed(2),freeMargin:bal.plus(floating).minus(used).toFixed(2),marginLevel:used.gt(0)?bal.plus(floating).div(used).mul(100).toFixed(2):null,positions:positions.rows};
}
export async function placeDemoOrder(input:PlaceOrder){
 return transaction(async c=>{
  const prior=await c.query("SELECT response FROM idempotency_keys WHERE account_id=$1 AND key=$2",[input.accountId,input.idempotencyKey]);if(prior.rowCount)return prior.rows[0].response;
  const ar=await c.query("SELECT * FROM trading_accounts WHERE id=$1 AND user_id=$2 AND account_type='demo' AND status='active' FOR UPDATE",[input.accountId,input.userId]);if(!ar.rowCount)throw new Error("Active demo account not found");
  const ir=await c.query("SELECT * FROM instruments WHERE symbol=$1 AND enabled=true",[input.symbol]);if(!ir.rowCount)throw new Error("Instrument unavailable");
  const q=await c.query("SELECT * FROM market_quotes WHERE instrument=$1 AND received_at>now()-interval '60 seconds'",[input.symbol]);if(!q.rowCount)throw new Error("Fresh market quote unavailable; trading is disabled for this instrument");\n  if(!q.rows[0].execution_ready||!q.rows[0].bid||!q.rows[0].ask)throw new Error("Provider has not supplied executable bid/ask prices; paper execution is disabled for this instrument");
  const qty=D(input.quantity);if(!qty.isFinite()||qty.lte(0)||qty.gt(100))throw new Error("Quantity must be greater than zero and no more than 100 lots");
  const quote=q.rows[0],fill=D(input.side==="buy"?quote.ask:quote.bid),notional=fill.mul(qty).mul(ir.rows[0].contract_size);
  const sl=input.stopLoss?D(input.stopLoss):null,tp=input.takeProfit?D(input.takeProfit):null;
  if((sl&&!sl.isFinite())||(tp&&!tp.isFinite())||(sl&&sl.lte(0))||(tp&&tp.lte(0)))throw new Error("Stop-loss and take-profit must be positive valid prices");
  if(input.side==="buy"&&((sl&&sl.gte(fill))||(tp&&tp.lte(fill))))throw new Error("For a buy, stop-loss must be below entry and take-profit above entry");
  if(input.side==="sell"&&((sl&&sl.lte(fill))||(tp&&tp.gte(fill))))throw new Error("For a sell, stop-loss must be above entry and take-profit below entry");
  const margin=requiredMargin(notional,ar.rows[0].leverage);
  const snap=await c.query("SELECT COALESCE(SUM(amount),0)::text AS balance FROM ledger_entries WHERE account_id=$1",[input.accountId]);
  const bal=D(snap.rows[0].balance);
  const open=await c.query("SELECT p.*,i.contract_size FROM positions p JOIN instruments i ON i.symbol=p.instrument WHERE p.account_id=$1 AND p.status='open'",[input.accountId]);
  let used=new Decimal(0);for(const p of open.rows)used=used.plus(requiredMargin(D(p.entry_price).mul(p.quantity).mul(p.contract_size),ar.rows[0].leverage));
  if(bal.minus(used).lt(margin))throw new Error("Insufficient free margin");
  const ord=await c.query("INSERT INTO orders(account_id,instrument,side,order_type,quantity,requested_price,stop_loss,take_profit,status,fill_price,idempotency_key,filled_at) VALUES($1,$2,$3,'market',$4,$5,$6,$7,'filled',$5,$8,now()) RETURNING *",[input.accountId,input.symbol,input.side,qty.toString(),fill.toString(),input.stopLoss||null,input.takeProfit||null,input.idempotencyKey]);
  const pos=await c.query("INSERT INTO positions(account_id,order_id,instrument,side,quantity,entry_price,stop_loss,take_profit) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *",[input.accountId,ord.rows[0].id,input.symbol,input.side,qty.toString(),fill.toString(),input.stopLoss||null,input.takeProfit||null]);
  const response={order:ord.rows[0],position:pos.rows[0],execution:"paper"};
  await c.query("INSERT INTO idempotency_keys(account_id,key,response) VALUES($1,$2,$3)",[input.accountId,input.idempotencyKey,JSON.stringify(response)]);
  await c.query("INSERT INTO audit_events(actor_id,action,resource_type,resource_id,metadata) VALUES($1,'demo.order.filled','order',$2,$3)",[input.userId,ord.rows[0].id,JSON.stringify({symbol:input.symbol,side:input.side,quantity:qty.toString(),fill:fill.toString()})]);
  return response;
 });
}
export async function closeDemoPosition(userId:string,accountId:string,positionId:string){
 return transaction(async c=>{
  const a=await c.query("SELECT id FROM trading_accounts WHERE id=$1 AND user_id=$2 AND account_type='demo'",[accountId,userId]);if(!a.rowCount)throw new Error("Demo account not found");
  const p=await c.query("SELECT p.*,i.contract_size,q.bid,q.ask FROM positions p JOIN instruments i ON i.symbol=p.instrument JOIN market_quotes q ON q.instrument=p.instrument WHERE p.id=$1 AND p.account_id=$2 AND p.status='open' AND q.received_at>now()-interval '60 seconds' AND q.execution_ready=true FOR UPDATE",[positionId,accountId]);if(!p.rowCount)throw new Error("Open position or fresh quote not found");
  const x=p.rows[0],exit=D(x.side==="buy"?x.bid:x.ask),pnl=unrealizedPnl(x.side,x.entry_price,exit,x.quantity,x.contract_size);
  await c.query("UPDATE positions SET status='closed',closed_price=$1,realized_pnl=$2,closed_at=now() WHERE id=$3",[exit.toString(),pnl.toString(),positionId]);
  await c.query("INSERT INTO ledger_entries(account_id,entry_type,amount,currency,reference_type,reference_id,idempotency_key,metadata) VALUES($1,'realized_pnl',$2,'USD','position',$3,$4,$5)",[accountId,pnl.toString(),positionId,"close:"+positionId,JSON.stringify({exitPrice:exit.toString()})]);
  await c.query("INSERT INTO audit_events(actor_id,action,resource_type,resource_id,metadata) VALUES($1,'demo.position.closed','position',$2,$3)",[userId,positionId,JSON.stringify({exit:exit.toString(),pnl:pnl.toString()})]);
  return {id:positionId,exitPrice:exit.toString(),realizedPnl:pnl.toFixed(2),status:"closed"};
 });
}
