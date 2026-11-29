import { Decimal } from "decimal.js";
import type { PoolClient } from "pg";
import { pool, transaction } from "../db.js";
import { D, requiredMargin, unrealizedPnl } from "./math.js";

export type OrderType = "market" | "limit" | "stop";

export async function notifyUser(userId: string, title: string, body: string) {
  await pool.query("INSERT INTO notifications(user_id,title,body) VALUES($1,$2,$3)", [userId, title, body]);
}


/**
 * Funded-programme order guard. Runs inside the order transaction (row-locked) so plan
 * limits are enforced atomically: account status, soft daily-loss lock, concurrent
 * position cap and total volume cap. Non-prop accounts pass through untouched.
 */
async function propGuard(c: PoolClient, accountId: string, quantity: Decimal) {
  const p = await c.query("SELECT * FROM prop_accounts WHERE trading_account_id=$1 FOR UPDATE", [accountId]);
  if (!p.rowCount) return;
  const prop = p.rows[0];
  if (prop.status !== "active") throw new Error(`Funded account is ${prop.status}; new orders are disabled`);
  if (prop.day_locked) throw new Error("Daily loss limit reached for today — new orders unlock on the next trading day");
  const open = await c.query("SELECT COALESCE(SUM(quantity),0)::numeric AS vol, count(*)::int AS n FROM positions WHERE account_id=$1 AND status='open'", [accountId]);
  const pending = await c.query("SELECT COALESCE(SUM(quantity),0)::numeric AS vol FROM orders WHERE account_id=$1 AND status='pending'", [accountId]);
  if (open.rows[0].n >= prop.max_positions) throw new Error(`Plan limit: maximum ${prop.max_positions} concurrent positions`);
  const totalVolume = Number(open.rows[0].vol) + Number(pending.rows[0].vol) + quantity.toNumber();
  if (totalVolume > Number(prop.max_lots)) throw new Error(`Plan limit: maximum total volume is ${Number(prop.max_lots).toFixed(2)} lots`);
}

/** Counts a trading day for prop accounts the first time they trade on a UTC date. */
async function bumpTradingDay(c: PoolClient, accountId: string) {
  await c.query(
    "UPDATE prop_accounts SET trading_days = trading_days + 1, last_trading_day = current_date WHERE trading_account_id=$1 AND (last_trading_day IS NULL OR last_trading_day <> current_date)",
    [accountId]
  );
}

export async function accountSnapshot(accountId: string) {
  const a = await pool.query("SELECT * FROM trading_accounts WHERE id=$1", [accountId]);
  if (!a.rowCount) throw new Error("Account not found");
  const balance = await pool.query("SELECT COALESCE(SUM(amount),0)::text AS balance FROM ledger_entries WHERE account_id=$1", [accountId]);
  const positions = await pool.query(
    "SELECT p.*,q.bid,q.ask,i.contract_size FROM positions p JOIN instruments i ON i.symbol=p.instrument LEFT JOIN market_quotes q ON q.instrument=p.instrument WHERE p.account_id=$1 AND p.status='open'",
    [accountId]
  );
  let floating = new Decimal(0), used = new Decimal(0);
  for (const p of positions.rows) {
    if (p.bid && p.ask) {
      const mark = p.side === "buy" ? p.bid : p.ask;
      floating = floating.plus(unrealizedPnl(p.side, p.entry_price, mark, p.quantity, p.contract_size));
    }
    used = used.plus(requiredMargin(D(p.entry_price).mul(p.quantity).mul(p.contract_size), a.rows[0].leverage));
  }
  const bal = D(balance.rows[0].balance);
  return {
    account: a.rows[0],
    balance: bal.toFixed(2),
    equity: bal.plus(floating).toFixed(2),
    floatingPnl: floating.toFixed(2),
    usedMargin: used.toFixed(2),
    freeMargin: bal.plus(floating).minus(used).toFixed(2),
    marginLevel: used.gt(0) ? bal.plus(floating).div(used).mul(100).toFixed(2) : null,
    positions: positions.rows,
  };
}

interface PlaceOrderInput {
  accountId: string;
  userId: string;
  symbol: string;
  side: "buy" | "sell";
  quantity: string;
  orderType?: OrderType;
  requestedPrice?: string;
  stopLoss?: string;
  takeProfit?: string;
  idempotencyKey: string;
}

export async function placeDemoOrder(input: PlaceOrderInput) {
  const orderType: OrderType = input.orderType || "market";
  return transaction(async (c) => {
    const prior = await c.query("SELECT response FROM idempotency_keys WHERE account_id=$1 AND key=$2", [input.accountId, input.idempotencyKey]);
    if (prior.rowCount) return prior.rows[0].response;

    const ar = await c.query("SELECT * FROM trading_accounts WHERE id=$1 AND user_id=$2 AND account_type IN ('demo','prop') AND status='active' FOR UPDATE", [input.accountId, input.userId]);
    if (!ar.rowCount) throw new Error("Active demo account not found");
    const ir = await c.query("SELECT * FROM instruments WHERE symbol=$1 AND enabled=true", [input.symbol]);
    if (!ir.rowCount) throw new Error("Instrument unavailable");
    const q = await c.query("SELECT * FROM market_quotes WHERE instrument=$1 AND received_at>now()-interval '60 seconds'", [input.symbol]);
    if (!q.rowCount) throw new Error("Fresh market quote unavailable; trading is disabled for this instrument");
    if (!q.rows[0].execution_ready || !q.rows[0].bid || !q.rows[0].ask) throw new Error("Provider has not supplied executable bid/ask prices; paper execution is disabled for this instrument");

    const qty = D(input.quantity);
    if (!qty.isFinite() || qty.lte(0) || qty.gt(100)) throw new Error("Quantity must be greater than zero and no more than 100 lots");

    const quote = q.rows[0];
    const bid = D(quote.bid), ask = D(quote.ask);
    const sl = input.stopLoss ? D(input.stopLoss) : null;
    const tp = input.takeProfit ? D(input.takeProfit) : null;
    if ((sl && (!sl.isFinite() || sl.lte(0))) || (tp && (!tp.isFinite() || tp.lte(0)))) throw new Error("Stop-loss and take-profit must be positive valid prices");

    if (orderType !== "market") {
      if (!input.requestedPrice) throw new Error("A requested price is required for limit and stop orders");
      const requested = D(input.requestedPrice);
      if (!requested.isFinite() || requested.lte(0)) throw new Error("Requested price must be a positive number");
      if (input.side === "buy" && orderType === "limit" && requested.gte(ask)) throw new Error(`Buy limit must be below the current ask (${quote.ask})`);
      if (input.side === "sell" && orderType === "limit" && requested.lte(bid)) throw new Error(`Sell limit must be above the current bid (${quote.bid})`);
      if (input.side === "buy" && orderType === "stop" && requested.lte(ask)) throw new Error(`Buy stop must be above the current ask (${quote.ask})`);
      if (input.side === "sell" && orderType === "stop" && requested.gte(bid)) throw new Error(`Sell stop must be below the current bid (${quote.bid})`);
      if (input.side === "buy" && ((sl && sl.gte(requested)) || (tp && tp.lte(requested)))) throw new Error("For a buy, stop-loss must be below entry and take-profit above entry");
      if (input.side === "sell" && ((sl && sl.lte(requested)) || (tp && tp.gte(requested)))) throw new Error("For a sell, stop-loss must be above entry and take-profit below entry");
      await propGuard(c, input.accountId, qty);
      const ord = await c.query(
        "INSERT INTO orders(account_id,instrument,side,order_type,quantity,requested_price,stop_loss,take_profit,status,idempotency_key) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'pending',$9) RETURNING *",
        [input.accountId, input.symbol, input.side, orderType, qty.toString(), requested.toString(), input.stopLoss || null, input.takeProfit || null, input.idempotencyKey]
      );
      const response = { order: ord.rows[0], execution: "pending" };
      await c.query("INSERT INTO idempotency_keys(account_id,key,response) VALUES($1,$2,$3)", [input.accountId, input.idempotencyKey, JSON.stringify(response)]);
      await c.query("INSERT INTO audit_events(actor_id,action,resource_type,resource_id,metadata) VALUES($1,'demo.order.placed','order',$2,$3)", [
        input.userId, ord.rows[0].id, JSON.stringify({ symbol: input.symbol, side: input.side, type: orderType, quantity: qty.toString(), requestedPrice: requested.toString() }),
      ]);
      return response;
    }

    const fill = D(input.side === "buy" ? quote.ask : quote.bid);
    if (input.side === "buy" && ((sl && sl.gte(fill)) || (tp && tp.lte(fill)))) throw new Error("For a buy, stop-loss must be below entry and take-profit above entry");
    if (input.side === "sell" && ((sl && sl.lte(fill)) || (tp && tp.gte(fill)))) throw new Error("For a sell, stop-loss must be above entry and take-profit below entry");

    const notional = fill.mul(qty).mul(ir.rows[0].contract_size);
    const margin = requiredMargin(notional, ar.rows[0].leverage);
    const snap = await c.query("SELECT COALESCE(SUM(amount),0)::text AS balance FROM ledger_entries WHERE account_id=$1", [input.accountId]);
    const bal = D(snap.rows[0].balance);
    const open = await c.query("SELECT p.*,i.contract_size FROM positions p JOIN instruments i ON i.symbol=p.instrument WHERE p.account_id=$1 AND p.status='open'", [input.accountId]);
    let used = new Decimal(0);
    for (const p of open.rows) used = used.plus(requiredMargin(D(p.entry_price).mul(p.quantity).mul(p.contract_size), ar.rows[0].leverage));
    if (bal.minus(used).lt(margin)) throw new Error("Insufficient free margin");

    await propGuard(c, input.accountId, qty);
    const ord = await c.query(
      "INSERT INTO orders(account_id,instrument,side,order_type,quantity,requested_price,stop_loss,take_profit,status,fill_price,idempotency_key,filled_at) VALUES($1,$2,$3,'market',$4,$5,$6,$7,'filled',$5,$8,now()) RETURNING *",
      [input.accountId, input.symbol, input.side, qty.toString(), fill.toString(), input.stopLoss || null, input.takeProfit || null, input.idempotencyKey]
    );
    const pos = await c.query(
      "INSERT INTO positions(account_id,order_id,instrument,side,quantity,entry_price,stop_loss,take_profit) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *",
      [input.accountId, ord.rows[0].id, input.symbol, input.side, qty.toString(), fill.toString(), input.stopLoss || null, input.takeProfit || null]
    );
    await bumpTradingDay(c, input.accountId);
    const response = { order: ord.rows[0], position: pos.rows[0], execution: "paper" };
    await c.query("INSERT INTO idempotency_keys(account_id,key,response) VALUES($1,$2,$3)", [input.accountId, input.idempotencyKey, JSON.stringify(response)]);
    await c.query("INSERT INTO audit_events(actor_id,action,resource_type,resource_id,metadata) VALUES($1,'demo.order.filled','order',$2,$3)", [
      input.userId, ord.rows[0].id, JSON.stringify({ symbol: input.symbol, side: input.side, quantity: qty.toString(), fill: fill.toString() }),
    ]);
    await c.query("INSERT INTO notifications(user_id,title,body) VALUES($1,$2,$3)", [
      input.userId, "Order filled", `${input.side === "buy" ? "Bought" : "Sold"} ${qty.toString()} ${input.symbol} at ${fill.toString()} (market).`,
    ]);
    return response;
  });
}

/** Fills pending limit/stop orders against fresh quotes. Called from the market-data poll loop. */
export async function fillPendingOrders() {
  const pendings = await pool.query(
    `SELECT o.*, q.bid, q.ask, q.received_at FROM orders o
     JOIN market_quotes q ON q.instrument=o.instrument
     WHERE o.status='pending' AND q.received_at > now() - interval '60 seconds' AND q.execution_ready=true AND q.bid IS NOT NULL AND q.ask IS NOT NULL
     LIMIT 50`
  );
  for (const o of pendings.rows) {
    try {
      const bid = Number(o.bid), ask = Number(o.ask), requested = Number(o.requested_price);
      let fillPrice: number | null = null;
      if (o.order_type === "limit" && o.side === "buy" && ask <= requested) fillPrice = requested;
      if (o.order_type === "limit" && o.side === "sell" && bid >= requested) fillPrice = requested;
      if (o.order_type === "stop" && o.side === "buy" && ask >= requested) fillPrice = ask;
      if (o.order_type === "stop" && o.side === "sell" && bid <= requested) fillPrice = bid;
      if (fillPrice === null) continue;

      await transaction(async (c) => {
        const ord = await c.query("SELECT * FROM orders WHERE id=$1 AND status='pending' FOR UPDATE", [o.id]);
        if (!ord.rowCount) return;
        const ar = await c.query("SELECT * FROM trading_accounts WHERE id=$1 AND account_type IN ('demo','prop') AND status='active'", [o.account_id]);
        if (!ar.rowCount) return;
        const ir = await c.query("SELECT * FROM instruments WHERE symbol=$1", [o.instrument]);
        const qty = D(o.quantity);
        await propGuard(c, o.account_id, qty);
        const notional = D(fillPrice).mul(qty).mul(ir.rows[0].contract_size);
        const margin = requiredMargin(notional, ar.rows[0].leverage);
        const snap = await c.query("SELECT COALESCE(SUM(amount),0)::text AS balance FROM ledger_entries WHERE account_id=$1", [o.account_id]);
        const bal = D(snap.rows[0].balance);
        const open = await c.query("SELECT p.*,i.contract_size FROM positions p JOIN instruments i ON i.symbol=p.instrument WHERE p.account_id=$1 AND p.status='open'", [o.account_id]);
        let used = new Decimal(0);
        for (const p of open.rows) used = used.plus(requiredMargin(D(p.entry_price).mul(p.quantity).mul(p.contract_size), ar.rows[0].leverage));
        if (bal.minus(used).lt(margin)) {
          await c.query("UPDATE orders SET status='rejected' WHERE id=$1", [o.id]);
          await c.query("INSERT INTO notifications(user_id,title,body) VALUES($1,$2,$3)", [
            ar.rows[0].user_id, "Pending order rejected", `Your ${o.order_type} ${o.side} ${o.instrument} order could not be filled — insufficient free margin at trigger time.`,
          ]);
          return;
        }
        await c.query("UPDATE orders SET status='filled',fill_price=$1,filled_at=now() WHERE id=$2", [fillPrice!.toString(), o.id]);
        await c.query(
          "INSERT INTO positions(account_id,order_id,instrument,side,quantity,entry_price,stop_loss,take_profit) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
          [o.account_id, o.id, o.instrument, o.side, qty.toString(), fillPrice!.toString(), o.stop_loss, o.take_profit]
        );
        await c.query("INSERT INTO audit_events(actor_id,action,resource_type,resource_id,metadata) VALUES($1,'demo.order.filled','order',$2,$3)", [
          ar.rows[0].user_id, o.id, JSON.stringify({ symbol: o.instrument, side: o.side, type: o.order_type, fill: fillPrice!.toString(), trigger: "pending" }),
        ]);
        await bumpTradingDay(c, o.account_id);
        await c.query("INSERT INTO notifications(user_id,title,body) VALUES($1,$2,$3)", [
          ar.rows[0].user_id, "Pending order filled", `${o.order_type === "limit" ? "Limit" : "Stop"} ${o.side} ${qty.toString()} ${o.instrument} filled at ${fillPrice!.toString()}.`,
        ]);
      });
    } catch (error) {
      console.error("Pending order fill failed", o.id, error instanceof Error ? error.message : error);
    }
  }
}

export async function cancelDemoOrder(userId: string, accountId: string, orderId: string) {
  return transaction(async (c) => {
    const a = await c.query("SELECT id FROM trading_accounts WHERE id=$1 AND user_id=$2 AND account_type IN ('demo','prop')", [accountId, userId]);
    if (!a.rowCount) throw new Error("Demo account not found");
    const o = await c.query("SELECT * FROM orders WHERE id=$1 AND account_id=$2 AND status='pending' FOR UPDATE", [orderId, accountId]);
    if (!o.rowCount) throw new Error("Pending order not found");
    await c.query("UPDATE orders SET status='cancelled' WHERE id=$1", [orderId]);
    await c.query("INSERT INTO audit_events(actor_id,action,resource_type,resource_id,metadata) VALUES($1,'demo.order.cancelled','order',$2,$3)", [
      userId, orderId, JSON.stringify({ symbol: o.rows[0].instrument }),
    ]);
    return { id: orderId, status: "cancelled" };
  });
}

export async function modifyPositionProtection(userId: string, accountId: string, positionId: string, stopLoss: string | null, takeProfit: string | null) {
  return transaction(async (c) => {
    const a = await c.query("SELECT id FROM trading_accounts WHERE id=$1 AND user_id=$2", [accountId, userId]);
    if (!a.rowCount) throw new Error("Account not found");
    const p = await c.query(
      "SELECT p.*, q.bid, q.ask FROM positions p LEFT JOIN market_quotes q ON q.instrument=p.instrument WHERE p.id=$1 AND p.account_id=$2 AND p.status='open' FOR UPDATE",
      [positionId, accountId]
    );
    if (!p.rowCount) throw new Error("Open position not found");
    const pos = p.rows[0];
    const mark = pos.side === "buy" ? Number(pos.bid) : Number(pos.ask);
    if (stopLoss !== null && stopLoss !== undefined && stopLoss !== "") {
      const sl = D(stopLoss);
      if (!sl.isFinite() || sl.lte(0)) throw new Error("Stop-loss must be a positive price");
      if (Number.isFinite(mark) && pos.side === "buy" && sl.gte(mark)) throw new Error("Stop-loss must be below the current price for a buy position");
      if (Number.isFinite(mark) && pos.side === "sell" && sl.lte(mark)) throw new Error("Stop-loss must be above the current price for a sell position");
    }
    if (takeProfit !== null && takeProfit !== undefined && takeProfit !== "") {
      const tp = D(takeProfit);
      if (!tp.isFinite() || tp.lte(0)) throw new Error("Take-profit must be a positive price");
      if (Number.isFinite(mark) && pos.side === "buy" && tp.lte(mark)) throw new Error("Take-profit must be above the current price for a buy position");
      if (Number.isFinite(mark) && pos.side === "sell" && tp.gte(mark)) throw new Error("Take-profit must be below the current price for a sell position");
    }
    await c.query("UPDATE positions SET stop_loss=$1, take_profit=$2 WHERE id=$3", [stopLoss || null, takeProfit || null, positionId]);
    await c.query("INSERT INTO audit_events(actor_id,action,resource_type,resource_id,metadata) VALUES($1,'demo.position.modified','position',$2,$3)", [
      userId, positionId, JSON.stringify({ stopLoss, takeProfit }),
    ]);
    return { id: positionId, stopLoss: stopLoss || null, takeProfit: takeProfit || null };
  });
}

export async function closeDemoPosition(userId: string, accountId: string, positionId: string, reason = "manual") {
  return transaction(async (c) => {
    const a = await c.query("SELECT id FROM trading_accounts WHERE id=$1 AND user_id=$2 AND account_type IN ('demo','prop')", [accountId, userId]);
    if (!a.rowCount) throw new Error("Demo account not found");
    const p = await c.query(
      "SELECT p.*,i.contract_size,q.bid,q.ask FROM positions p JOIN instruments i ON i.symbol=p.instrument JOIN market_quotes q ON q.instrument=p.instrument WHERE p.id=$1 AND p.account_id=$2 AND p.status='open' AND q.received_at>now()-interval '60 seconds' AND q.execution_ready=true FOR UPDATE",
      [positionId, accountId]
    );
    if (!p.rowCount) throw new Error("Open position or fresh quote not found");
    const x = p.rows[0];
    const exit = D(x.side === "buy" ? x.bid : x.ask);
    const pnl = unrealizedPnl(x.side, x.entry_price, exit, x.quantity, x.contract_size);
    await c.query("UPDATE positions SET status='closed',closed_price=$1,realized_pnl=$2,closed_at=now(),close_reason=$3 WHERE id=$4", [exit.toString(), pnl.toString(), reason, positionId]);
    await c.query(
      "INSERT INTO ledger_entries(account_id,entry_type,amount,currency,reference_type,reference_id,idempotency_key,metadata) VALUES($1,'realized_pnl',$2,'USD','position',$3,$4,$5)",
      [accountId, pnl.toString(), positionId, "close:" + positionId, JSON.stringify({ exitPrice: exit.toString(), reason })]
    );
    await c.query("INSERT INTO audit_events(actor_id,action,resource_type,resource_id,metadata) VALUES($1,'demo.position.closed','position',$2,$3)", [
      userId, positionId, JSON.stringify({ exit: exit.toString(), pnl: pnl.toString(), reason }),
    ]);
    const sign = pnl.gte(0) ? "+" : "";
    await c.query("INSERT INTO notifications(user_id,title,body) VALUES($1,$2,$3)", [
      userId, `Position closed (${reason.replace(/_/g, " ")})`,
      `${x.instrument} ${x.side} ${x.quantity} closed at ${exit.toString()} · P&L ${sign}$${pnl.toFixed(2)}.`,
    ]);
    return { id: positionId, exitPrice: exit.toString(), realizedPnl: pnl.toFixed(2), status: "closed", reason };
  });
}
