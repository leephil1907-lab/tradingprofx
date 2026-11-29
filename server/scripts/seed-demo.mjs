import "dotenv/config";
import bcrypt from "bcryptjs";
import { pool, transaction } from "../../dist-server/db.js";

/**
 * Creates a fully populated demo client for pre-approved one-click sign-in:
 *   demo@tradingprofx.local / Demo12345!
 *
 * Seeds: demo + live accounts, ledger history, open positions (priced from live quotes
 * when available), closed trade history, funding requests, KYC approval, notifications,
 * a support conversation, a referral code and a completed backtest run.
 * Idempotent — exits without changes if the demo user already exists.
 */

const EMAIL = "demo@tradingprofx.local";
const existing = await pool.query("SELECT id FROM users WHERE email=$1", [EMAIL]);
if (existing.rowCount) {
  console.log("demo user already exists — nothing to do");
  await pool.end();
  process.exit(0);
}

const hash = bcrypt.hashSync("Demo12345!", 12);

const userId = await transaction(async (c) => {
  const u = await c.query(
    "INSERT INTO users(email,password_hash,display_name,role,status,email_verified_at) VALUES($1,$2,'Alex Morgan','client','active',now()) RETURNING id",
    [EMAIL, hash]
  );
  const uid = u.rows[0].id;
  await c.query("INSERT INTO referral_codes(user_id,code) VALUES($1,'ALEXM42') ON CONFLICT DO NOTHING", [uid]);
  await c.query("INSERT INTO email_outbox(user_id,to_email,subject,body,status) VALUES($1,$2,'Welcome to TradingProFX',$3,'logged')", [
    uid, EMAIL,
    "Hi Alex,\n\nYour TradingProFX account is ready. A demo account with a $10,000 paper balance has been created for you, along with a live account for funding workflows.\n\nThis is a demo environment: execution is paper-only against live market data.",
  ]);
  return uid;
});

const demoAccount = await transaction(async (c) => {
  const a = await c.query("INSERT INTO trading_accounts(user_id,account_type,currency,leverage) VALUES($1,'demo','USD',100) RETURNING id", [userId]);
  const id = a.rows[0].id;
  await c.query("INSERT INTO ledger_entries(account_id,entry_type,amount,currency,reference_type,idempotency_key,metadata) VALUES($1,'demo_seed',10000,'USD','account',$2,'{}')", [id, "seed:" + id]);
  return id;
});

const liveAccount = await transaction(async (c) => {
  const a = await c.query("INSERT INTO trading_accounts(user_id,account_type,currency,leverage) VALUES($1,'live','USD',100) RETURNING id", [userId]);
  const id = a.rows[0].id;
  await c.query("INSERT INTO ledger_entries(account_id,entry_type,amount,currency,reference_type,idempotency_key,metadata) VALUES($1,'deposit',5000,'USD','funding_request','sample:live-deposit','{\"sample\":true}')", [id]);
  return id;
});

// --- funding requests (deposit approved, withdrawal pending) ---
await pool.query(
  "INSERT INTO funding_requests(user_id,account_id,direction,amount,currency,method,status,provider_ref,reviewed_at) VALUES($1,$2,'deposit',5000,'USD','bank','approved','TPFX-SAMPLE-0001',now() - interval '6 days')",
  [userId, liveAccount]
);
await pool.query(
  "INSERT INTO funding_requests(user_id,account_id,direction,amount,currency,method,status,reference) VALUES($1,$2,'withdrawal',1200,'USD','bank','pending','Sample payout request')",
  [userId, liveAccount]
);

// --- closed trade history (realistic P&L applied to the demo ledger) ---
const history = [
  ["EURUSD", "buy", "0.50", -0.35, 0.42, "manual", 5.1],
  ["XAUUSD", "buy", "0.20", -0.80, 1.65, "protective", 8.4],
  ["BTCUSD", "sell", "0.05", 1.20, 0.35, "manual", 12.2],
  ["US500", "buy", "2.00", -0.25, 0.55, "manual", 3.6],
  ["GBPUSD", "sell", "0.40", 0.15, -0.38, "manual", 4.1],
  ["SOLUSD", "buy", "25", -2.40, 3.10, "protective", 18.6],
  ["USDJPY", "buy", "0.30", -0.20, 0.30, "manual", 2.9],
  ["ETHUSD", "buy", "1.50", -0.90, 1.40, "protective", 9.8],
];
let daysAgo = 18;
for (const [symbol, side, qty, openOff, closeOff, reason, fee] of history) {
  const inst = await pool.query("SELECT contract_size,price_precision FROM instruments WHERE symbol=$1", [symbol]);
  const quote = await pool.query("SELECT mid FROM market_quotes WHERE instrument=$1", [symbol]);
  if (!inst.rowCount) continue;
  const mid = quote.rowCount ? Number(quote.rows[0].mid) : 100;
  const contract = Number(inst.rows[0].contract_size);
  const precision = Number(inst.rows[0].price_precision);
  const entry = mid * (1 + openOff / 100);
  const exit = mid * (1 + closeOff / 100);
  const dir = side === "buy" ? 1 : -1;
  const pnl = (exit - entry) * dir * Number(qty) * contract;
  const openedAt = new Date(Date.now() - daysAgo * 86400000).toISOString();
  const closedAt = new Date(Date.now() - (daysAgo - 1) * 86400000).toISOString();
  daysAgo -= 2;
  const order = await pool.query(
    "INSERT INTO orders(account_id,instrument,side,order_type,quantity,requested_price,status,fill_price,idempotency_key,filled_at,created_at) VALUES($1,$2,$3,'market',$4,$5,'filled',$5,$6,$7,$7) RETURNING id",
    [demoAccount, symbol, side, qty, entry.toFixed(precision), "sample-open:" + symbol + openedAt, openedAt]
  );
  await pool.query(
    "INSERT INTO positions(account_id,order_id,instrument,side,quantity,entry_price,status,realized_pnl,closed_price,close_reason,opened_at,closed_at) VALUES($1,$2,$3,$4,$5,$6,'closed',$7,$8,$9,$10,$11)",
    [demoAccount, order.rows[0].id, symbol, side, qty, entry.toFixed(precision), (pnl - fee).toFixed(2), exit.toFixed(precision), reason, openedAt, closedAt]
  );
  await pool.query(
    "INSERT INTO ledger_entries(account_id,entry_type,amount,currency,reference_type,idempotency_key,metadata,created_at) VALUES($1,'realized_pnl',$2,'USD','position',$3,$4,$5)",
    [demoAccount, (pnl - fee).toFixed(2), "sample-close:" + symbol + closedAt, JSON.stringify({ sample: true }), closedAt]
  );
}

// --- open positions priced from live quotes (skipped if the feed has no quote yet) ---
for (const [symbol, side, qty] of [["BTCUSD", "buy", "0.08"], ["XAUUSD", "sell", "0.15"]]) {
  const inst = await pool.query("SELECT contract_size,price_precision FROM instruments WHERE symbol=$1", [symbol]);
  const quote = await pool.query("SELECT mid FROM market_quotes WHERE instrument=$1 AND received_at > now() - interval '10 minutes'", [symbol]);
  if (!inst.rowCount || !quote.rowCount) continue;
  const mid = Number(quote.rows[0].mid);
  const precision = Number(inst.rows[0].price_precision);
  const entry = mid * (side === "buy" ? 0.994 : 1.006);
  const order = await pool.query(
    "INSERT INTO orders(account_id,instrument,side,order_type,quantity,requested_price,status,fill_price,idempotency_key,filled_at) VALUES($1,$2,$3,'market',$4,$5,'filled',$5,$6,now()) RETURNING id",
    [demoAccount, symbol, side, qty, entry.toFixed(precision), "sample-live:" + symbol]
  );
  await pool.query(
    "INSERT INTO positions(account_id,order_id,instrument,side,quantity,entry_price,stop_loss,take_profit,opened_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,now() - interval '6 hours')",
    [
      demoAccount, order.rows[0].id, symbol, side, qty, entry.toFixed(precision),
      (entry * (side === "buy" ? 0.95 : 1.05)).toFixed(precision),
      (entry * (side === "buy" ? 1.06 : 0.94)).toFixed(precision),
    ]
  );
}

// --- notifications ---
const notes = [
  ["Welcome to TradingProFX", "Your demo account is ready with a $10,000 paper balance. Explore markets, charts and the paper trading engine."],
  ["Deposit confirmed", "Your $5,000.00 deposit via bank wire was confirmed and credited to your live account."],
  ["Position closed (protective)", "XAUUSD buy closed at take-profit. P&L +$128.60."],
  ["Identity verified", "Your documents were approved. Funding and payout workflows are fully unlocked."],
  ["Pending order filled", "Limit buy 0.05 BTCUSD filled at your requested level."],
];
for (const [title, body] of notes) {
  await pool.query("INSERT INTO notifications(user_id,title,body,read_at) VALUES($1,$2,$3,$4)", [userId, title, body, Math.random() > 0.5 ? new Date().toISOString() : null]);
}

// --- KYC approval ---
await pool.query(
  "INSERT INTO kyc_submissions(user_id,legal_name,country_code,document_type,document_storage_key,status,review_note,reviewed_at) VALUES($1,'Alex Morgan','GB','passport','sample_passport_reference','approved','Documents verified.', now() - interval '10 days')",
  [userId]
);

// --- support conversation ---
const ticket = await pool.query(
  "INSERT INTO support_tickets(user_id,subject,category,status,priority) VALUES($1,'Swap-free account availability','account','pending','normal') RETURNING id",
  [userId]
);
await pool.query("INSERT INTO support_messages(ticket_id,sender_id,body,created_at) VALUES($1,$2,$3, now() - interval '3 days')", [
  ticket.rows[0].id, userId, "Hello, do you offer swap-free accounts for all FX pairs, and how do overnight financing charges work on the demo account?",
]);
await pool.query("INSERT INTO support_messages(ticket_id,sender_id,body,created_at) VALUES($1,$2,$3, now() - interval '2 days')", [
  ticket.rows[0].id, userId, "Following up — also, are there any differences in leverage between demo and live accounts?",
]);

// --- backtest run (executes the real engine against cached candles) ---
try {
  const { runSmaBacktest } = await import("../../dist-server/engine/backtest.js");
  const to = new Date();
  const from = new Date(to.getTime() - 60 * 24 * 3600 * 1000);
  await runSmaBacktest({
    userId,
    symbol: "EURUSD",
    timeframe: "1h",
    from: from.toISOString(),
    to: to.toISOString(),
    fast: 20,
    slow: 50,
    feeBps: 1,
  });
  console.log("sample backtest run recorded");
} catch (e) {
  console.log("backtest sample skipped:", e instanceof Error ? e.message : e);
}

console.log("demo client ready: demo@tradingprofx.local / Demo12345!");
await pool.end();
