import type { FastifyInstance } from "fastify";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { pool, transaction } from "./db.js";
import { hashPassword, issueToken, recordAudit, requireAdmin, requireAuth, verifyPassword } from "./auth.js";
import { accountSnapshot, cancelDemoOrder, closeDemoPosition, modifyPositionProtection, notifyUser, placeDemoOrder } from "./engine/trading.js";
import { runSmaBacktest } from "./engine/backtest.js";
import { getCandles, getQuotes, marketStatus } from "./market-data.js";
import * as prop from "./engine/prop.js";

const registerSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(10).max(128),
  displayName: z.string().trim().min(2).max(80),
  ref: z.string().trim().max(40).optional(),
});
const orderSchema = z.object({
  accountId: z.string().uuid(),
  symbol: z.string().regex(/^[A-Z0-9]{3,12}$/),
  side: z.enum(["buy", "sell"]),
  quantity: z.string().regex(/^\d+(\.\d{1,8})?$/),
  orderType: z.enum(["market", "limit", "stop"]).default("market"),
  requestedPrice: z.string().regex(/^\d+(\.\d{1,10})?$/).optional(),
  stopLoss: z.string().optional(),
  takeProfit: z.string().optional(),
});

const UPLOADS_DIR = path.resolve(process.cwd(), "server", "uploads");
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const PAYMENT_WEBHOOK_SECRET = process.env.PAYMENT_WEBHOOK_SECRET || "tpfx-demo-payment-webhook-secret";
function providerSignature(ref: string) {
  return crypto.createHmac("sha256", PAYMENT_WEBHOOK_SECRET).update(ref).digest("hex");
}

function signatureValid(providerRef: string, signature: string): boolean {
  const expected = providerSignature(providerRef);
  return signature.length === expected.length && crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
}

/**
 * Dispatches a signature-verified provider callback to the right product: funding
 * deposits and challenge purchases share the same HMAC verification path.
 */
async function confirmPayment(providerRef: string, signature: string): Promise<{ ok: boolean; error?: string }> {
  if (!signatureValid(providerRef, signature)) return { ok: false, error: "Invalid provider signature" };
  const deposit = await pool.query("SELECT 1 FROM funding_requests WHERE provider_ref=$1", [providerRef]);
  if (deposit.rowCount) return confirmDeposit(providerRef);
  const purchase = await pool.query("SELECT 1 FROM challenge_purchases WHERE provider_ref=$1", [providerRef]);
  if (purchase.rowCount) return prop.confirmPurchase(providerRef);
  return { ok: false, error: "Unknown payment reference" };
}

/** Credits a pending deposit (called only after signature verification). */
async function confirmDeposit(providerRef: string): Promise<{ ok: boolean; error?: string }> {
  return transaction(async (c) => {
    const f = await c.query("SELECT * FROM funding_requests WHERE provider_ref=$1 AND direction='deposit' FOR UPDATE", [providerRef]);
    if (!f.rowCount) return { ok: false, error: "Unknown payment reference" };
    const item = f.rows[0];
    if (item.status !== "pending") return { ok: true };
    await c.query(
      "INSERT INTO ledger_entries(account_id,entry_type,amount,currency,reference_type,reference_id,idempotency_key,metadata) VALUES($1,'deposit',$2,$3,'funding_request',$4,$5,$6)",
      [item.account_id, item.amount, item.currency, item.id, "payment:" + item.id, JSON.stringify({ providerRef, method: item.method })]
    );
    await c.query("UPDATE funding_requests SET status='approved',reviewed_at=now() WHERE id=$1", [item.id]);
    await c.query("INSERT INTO notifications(user_id,title,body) VALUES($1,$2,$3)", [
      item.user_id, "Deposit confirmed", `Your deposit of $${Number(item.amount).toFixed(2)} via ${item.method} was confirmed and credited to your account.`,
    ]);
    await c.query("INSERT INTO audit_events(actor_id,action,resource_type,resource_id,metadata) VALUES($1,'payment.confirmed','funding_request',$2,$3)", [
      null, item.id, JSON.stringify({ providerRef, amount: item.amount }),
    ]);
    return { ok: true };
  });
}

async function ownedAccount(userId: string, accountId: string) {
  const r = await pool.query("SELECT * FROM trading_accounts WHERE id=$1 AND user_id=$2", [accountId, userId]);
  return r.rowCount ? r.rows[0] : null;
}

export async function routes(app: FastifyInstance) {
  // ------------------------------------------------------------------ public
  app.get("/health", async () => ({ ok: true, service: "tradingprofx-api", time: new Date().toISOString() }));
  app.get("/ready", async (_req, reply) => {
    try {
      await pool.query("SELECT 1");
      return { ready: true, database: "connected", marketData: marketStatus() };
    } catch {
      return reply.code(503).send({ ready: false, database: "unavailable" });
    }
  });
  app.get("/v1/market/status", async () => marketStatus());
  app.get("/v1/market/instruments", async () => {
    const r = await pool.query("SELECT symbol,name,asset_class,price_precision,quantity_precision,contract_size::text FROM instruments WHERE enabled=true ORDER BY asset_class,symbol");
    return r.rows;
  });
  app.get("/v1/market/quotes", async () => ({ provider: marketStatus(), quotes: await getQuotes() }));
  app.get("/v1/market/candles/:symbol", async (req, reply) => {
    const p = req.params as { symbol: string };
    const q = req.query as { interval?: string; limit?: string };
    const interval = q.interval || "1h";
    if (!["1m", "5m", "15m", "1h", "4h", "1d"].includes(interval)) return reply.code(400).send({ error: "Unsupported interval" });
    return { symbol: p.symbol, interval, candles: await getCandles(p.symbol, interval, Math.min(1000, Math.max(1, Number(q.limit) || 300))) };
  });

  // ------------------------------------------------------------------ auth
  app.post("/v1/auth/register", async (req, reply) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Invalid registration details", details: parsed.error.flatten() });
    const { email, password, displayName, ref } = parsed.data;
    try {
      const hash = await hashPassword(password);
      const user = await transaction(async (c) => {
        const referredBy = ref ? (await c.query("SELECT code FROM referral_codes WHERE code=$1", [ref.toUpperCase()])).rows[0]?.code ?? null : null;
        const u = await c.query(
          "INSERT INTO users(email,password_hash,display_name,referred_by) VALUES(lower($1),$2,$3,$4) RETURNING id,email,display_name,role,status",
          [email, hash, displayName, referredBy]
        );
        const a = await c.query("INSERT INTO trading_accounts(user_id,account_type,currency,leverage) VALUES($1,'demo','USD',100) RETURNING id", [u.rows[0].id]);
        await c.query(
          "INSERT INTO ledger_entries(account_id,entry_type,amount,currency,reference_type,idempotency_key,metadata) VALUES($1,'demo_seed',10000,'USD','account',$2,'{}')",
          [a.rows[0].id, "seed:" + a.rows[0].id]
        );
        const code = (displayName.replace(/[^a-zA-Z]/g, "").slice(0, 6).toUpperCase().padEnd(3, "X")) + Math.floor(100 + Math.random() * 900);
        await c.query("INSERT INTO referral_codes(user_id,code) VALUES($1,$2) ON CONFLICT(user_id) DO NOTHING", [u.rows[0].id, code]);
        await c.query("INSERT INTO notifications(user_id,title,body) VALUES($1,$2,$3)", [
          u.rows[0].id, "Welcome to TradingProFX", "Your demo account is ready with a $10,000 paper balance. Explore markets, charts and the paper trading engine.",
        ]);
        await c.query("INSERT INTO audit_events(actor_id,action,resource_type,resource_id,metadata) VALUES($1::uuid,'user.registered','user',$1::text,$2)", [
          u.rows[0].id, JSON.stringify({ referredBy }),
        ]);
        return { ...u.rows[0], accountId: a.rows[0].id };
      });
      return reply.code(201).send({ user: { id: user.id, email: user.email, displayName: user.display_name, role: user.role }, token: await issueToken(user), demoAccountId: user.accountId });
    } catch (e: any) {
      if (e.code === "23505") return reply.code(409).send({ error: "Email already registered" });
      throw e;
    }
  });
  app.post("/v1/auth/login", async (req, reply) => {
    const p = z.object({ email: z.string().email(), password: z.string().min(1) }).safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: "Invalid credentials" });
    const r = await pool.query("SELECT id,email,password_hash,display_name,role,status FROM users WHERE email=lower($1)", [p.data.email]);
    if (!r.rowCount || !(await verifyPassword(p.data.password, r.rows[0].password_hash))) return reply.code(401).send({ error: "Email or password is incorrect" });
    if (r.rows[0].status === "suspended") return reply.code(403).send({ error: "Account suspended. Contact support." });
    const u = r.rows[0];
    return { user: { id: u.id, email: u.email, displayName: u.display_name, role: u.role }, token: await issueToken(u) };
  });
  app.get("/v1/me", { preHandler: requireAuth }, async (req) => {
    const u = (req as any).user;
    const r = await pool.query("SELECT id,email,display_name,role,status,created_at FROM users WHERE id=$1", [u.id]);
    return r.rows[0] || null;
  });

  // ------------------------------------------------------------------ accounts
  app.get("/v1/accounts", { preHandler: requireAuth }, async (req) => {
    const u = (req as any).user;
    const r = await pool.query("SELECT id,account_type,currency,leverage,status,created_at FROM trading_accounts WHERE user_id=$1 ORDER BY created_at", [u.id]);
    return r.rows;
  });
  app.post("/v1/accounts", { preHandler: requireAuth }, async (req, reply) => {
    const u = (req as any).user;
    const p = z.object({ accountType: z.enum(["demo", "live"]), leverage: z.number().int().min(1).max(500).default(100) }).safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: "Invalid account request" });
    const account = await transaction(async (c) => {
      const a = await c.query("INSERT INTO trading_accounts(user_id,account_type,currency,leverage) VALUES($1,$2,'USD',$3) RETURNING id,account_type,currency,leverage,status", [
        u.id, p.data.accountType, p.data.leverage,
      ]);
      if (p.data.accountType === "demo") {
        await c.query(
          "INSERT INTO ledger_entries(account_id,entry_type,amount,currency,reference_type,idempotency_key,metadata) VALUES($1,'demo_seed',10000,'USD','account',$2,'{}')",
          [a.rows[0].id, "seed:" + a.rows[0].id]
        );
      }
      await c.query("INSERT INTO audit_events(actor_id,action,resource_type,resource_id,metadata) VALUES($1,'account.created','trading_account',$2,$3)", [
        u.id, a.rows[0].id, JSON.stringify({ accountType: p.data.accountType }),
      ]);
      return a.rows[0];
    });
    return reply.code(201).send(account);
  });
  app.get("/v1/accounts/:id/summary", { preHandler: requireAuth }, async (req, reply) => {
    const u = (req as any).user;
    const id = (req.params as any).id;
    if (!(await ownedAccount(u.id, id))) return reply.code(404).send({ error: "Account not found" });
    return accountSnapshot(id);
  });
  app.get("/v1/accounts/:id/ledger", { preHandler: requireAuth }, async (req, reply) => {
    const u = (req as any).user;
    const id = (req.params as any).id;
    if (!(await ownedAccount(u.id, id))) return reply.code(404).send({ error: "Account not found" });
    const r = await pool.query(
      "SELECT id,entry_type,amount::text,currency,reference_type,reference_id,metadata,created_at FROM ledger_entries WHERE account_id=$1 ORDER BY created_at DESC LIMIT 500",
      [id]
    );
    return r.rows;
  });
  app.get("/v1/accounts/:id/history", { preHandler: requireAuth }, async (req, reply) => {
    const u = (req as any).user;
    const id = (req.params as any).id;
    if (!(await ownedAccount(u.id, id))) return reply.code(404).send({ error: "Account not found" });
    const r = await pool.query(
      "SELECT id,instrument,side,quantity::text,entry_price::text,closed_price::text,realized_pnl::text,close_reason,opened_at,closed_at FROM positions WHERE account_id=$1 AND status='closed' ORDER BY closed_at DESC LIMIT 300",
      [id]
    );
    return r.rows;
  });
  app.get("/v1/accounts/:id/orders", { preHandler: requireAuth }, async (req, reply) => {
    const u = (req as any).user;
    const id = (req.params as any).id;
    if (!(await ownedAccount(u.id, id))) return reply.code(404).send({ error: "Account not found" });
    const q = req.query as { status?: string };
    const r = q.status
      ? await pool.query("SELECT * FROM orders WHERE account_id=$1 AND status=$2 ORDER BY created_at DESC LIMIT 200", [id, q.status])
      : await pool.query("SELECT * FROM orders WHERE account_id=$1 ORDER BY created_at DESC LIMIT 200", [id]);
    return r.rows;
  });
  app.get("/v1/accounts/:id/positions", { preHandler: requireAuth }, async (req, reply) => {
    const u = (req as any).user;
    const id = (req.params as any).id;
    if (!(await ownedAccount(u.id, id))) return reply.code(404).send({ error: "Account not found" });
    const r = await pool.query("SELECT * FROM positions WHERE account_id=$1 AND status='open' ORDER BY opened_at DESC LIMIT 200", [id]);
    return r.rows;
  });

  // ------------------------------------------------------------------ orders & positions
  app.post("/v1/orders", { preHandler: requireAuth }, async (req, reply) => {
    const u = (req as any).user;
    const p = orderSchema.safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: "Invalid order", details: p.error.flatten() });
    const key = req.headers["idempotency-key"];
    if (typeof key !== "string" || key.length < 8 || key.length > 128) return reply.code(400).send({ error: "A valid Idempotency-Key header is required" });
    try {
      const result = await placeDemoOrder({ ...p.data, userId: u.id, idempotencyKey: key });
      const propReport = await prop.evaluateAndReport(p.data.accountId).catch(() => null);
      return { ...result, prop: propReport };
    } catch (e) {
      return reply.code(422).send({ error: e instanceof Error ? e.message : "Order rejected" });
    }
  });
  app.post("/v1/orders/:id/cancel", { preHandler: requireAuth }, async (req, reply) => {
    const u = (req as any).user;
    const p = z.object({ accountId: z.string().uuid() }).safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: "accountId is required" });
    try {
      return await cancelDemoOrder(u.id, p.data.accountId, (req.params as any).id);
    } catch (e) {
      return reply.code(422).send({ error: e instanceof Error ? e.message : "Cancel failed" });
    }
  });
  app.post("/v1/positions/:id/close", { preHandler: requireAuth }, async (req, reply) => {
    const u = (req as any).user;
    const p = z.object({ accountId: z.string().uuid() }).safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: "accountId is required" });
    try {
      const result = await closeDemoPosition(u.id, p.data.accountId, (req.params as any).id);
      const propReport = await prop.evaluateAndReport(p.data.accountId).catch(() => null);
      return { ...result, prop: propReport };
    } catch (e) {
      return reply.code(422).send({ error: e instanceof Error ? e.message : "Close rejected" });
    }
  });
  app.patch("/v1/positions/:id", { preHandler: requireAuth }, async (req, reply) => {
    const u = (req as any).user;
    const p = z.object({
      accountId: z.string().uuid(),
      stopLoss: z.string().nullable().optional(),
      takeProfit: z.string().nullable().optional(),
    }).safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: "Invalid modification request" });
    try {
      return await modifyPositionProtection(u.id, p.data.accountId, (req.params as any).id, p.data.stopLoss ?? null, p.data.takeProfit ?? null);
    } catch (e) {
      return reply.code(422).send({ error: e instanceof Error ? e.message : "Modification rejected" });
    }
  });

  // ------------------------------------------------------------------ funding & payments
  app.post("/v1/funding/requests", { preHandler: requireAuth }, async (req, reply) => {
    const u = (req as any).user;
    const p = z.object({
      accountId: z.string().uuid(),
      direction: z.enum(["deposit", "withdrawal"]),
      amount: z.string().regex(/^\d+(\.\d{1,2})?$/),
      method: z.string().min(2).max(40),
      reference: z.string().max(120).optional(),
    }).safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: "Invalid funding request" });
    const amount = Number(p.data.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000) return reply.code(400).send({ error: "Amount is outside the allowed range" });
    const a = await pool.query("SELECT id,account_type FROM trading_accounts WHERE id=$1 AND user_id=$2", [p.data.accountId, u.id]);
    if (!a.rowCount) return reply.code(404).send({ error: "Account not found" });
    if (a.rows[0].account_type !== "live") return reply.code(409).send({ error: "Funding workflows are available only for live accounts; demo funds cannot be deposited or withdrawn" });
    if (p.data.direction === "withdrawal") {
      const bal = await pool.query("SELECT COALESCE(SUM(amount),0)::numeric AS balance FROM ledger_entries WHERE account_id=$1", [p.data.accountId]);
      const pending = await pool.query("SELECT COALESCE(SUM(amount),0)::numeric AS pending FROM funding_requests WHERE account_id=$1 AND direction='withdrawal' AND status='pending'", [p.data.accountId]);
      const available = Number(bal.rows[0].balance) - Number(pending.rows[0].pending);
      if (amount > available) return reply.code(422).send({ error: `Amount exceeds available balance ($${available.toFixed(2)} after pending withdrawals)` });
    }
    const r = await pool.query(
      "INSERT INTO funding_requests(user_id,account_id,direction,amount,currency,method,reference) VALUES($1,$2,$3,$4,'USD',$5,$6) RETURNING id,direction,amount,currency,method,status,created_at",
      [u.id, p.data.accountId, p.data.direction, p.data.amount, p.data.method, p.data.reference || null]
    );
    return reply.code(201).send(r.rows[0]);
  });
  app.get("/v1/funding/requests", { preHandler: requireAuth }, async (req) => {
    const u = (req as any).user;
    const r = await pool.query(
      "SELECT id,account_id,direction,amount::text,currency,method,status,reference,provider_ref,created_at,reviewed_at FROM funding_requests WHERE user_id=$1 ORDER BY created_at DESC LIMIT 100",
      [u.id]
    );
    return r.rows;
  });
  app.post("/v1/funding/deposits/checkout", { preHandler: requireAuth }, async (req, reply) => {
    const u = (req as any).user;
    const p = z.object({
      accountId: z.string().uuid(),
      amount: z.string().regex(/^\d+(\.\d{1,2})?$/),
      method: z.enum(["card", "bank", "crypto", "ewallet"]),
    }).safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: "Invalid checkout request" });
    const amount = Number(p.data.amount);
    if (!Number.isFinite(amount) || amount < 25 || amount > 50000) return reply.code(400).send({ error: "Deposit amount must be between $25 and $50,000" });
    const a = await pool.query("SELECT id,account_type FROM trading_accounts WHERE id=$1 AND user_id=$2", [p.data.accountId, u.id]);
    if (!a.rowCount) return reply.code(404).send({ error: "Account not found" });
    if (a.rows[0].account_type !== "live") return reply.code(409).send({ error: "Deposits are available only for live accounts" });
    const ref = "TPFX-" + crypto.randomBytes(6).toString("hex").toUpperCase();
    const r = await pool.query(
      "INSERT INTO funding_requests(user_id,account_id,direction,amount,currency,method,status,provider_ref) VALUES($1,$2,'deposit',$3,'USD',$4,'pending',$5) RETURNING id,direction,amount,currency,method,status,provider_ref,created_at",
      [u.id, p.data.accountId, p.data.amount, p.data.method, ref]
    );
    await recordAudit(u.id, "payment.checkout.created", "funding_request", r.rows[0].id, { amount: p.data.amount, method: p.data.method, ref });
    // Demo payment provider: confirms through the same signature-verified webhook path after a short delay.
    setTimeout(() => {
      void confirmPayment(ref, providerSignature(ref)).catch((error) => app.log.error(error));
    }, 4000);
    return reply.code(201).send({ ...r.rows[0], note: "Demo payment provider will confirm this transaction in a few seconds via the verified webhook path." });
  });
  app.post("/v1/payments/webhook", async (req, reply) => {
    const p = z.object({ ref: z.string().min(4), signature: z.string().min(10) }).safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: "Invalid webhook payload" });
    const result = await confirmPayment(p.data.ref, p.data.signature);
    if (!result.ok) return reply.code(400).send({ error: result.error });
    return { ok: true };
  });

  // ------------------------------------------------------------------ KYC
  app.post("/v1/kyc/uploads", { preHandler: requireAuth }, async (req, reply) => {
    const u = (req as any).user;
    const p = z.object({ fileName: z.string().min(1).max(200), fileBase64: z.string().min(10) }).safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: "Invalid upload" });
    const buf = Buffer.from(p.data.fileBase64.replace(/^data:[^;]+;base64,/, ""), "base64");
    if (buf.length > 6 * 1024 * 1024) return reply.code(413).send({ error: "File too large (max 6 MB)" });
    const safeName = `${u.id}_${Date.now()}_${p.data.fileName.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
    fs.writeFileSync(path.join(UPLOADS_DIR, safeName), buf);
    await recordAudit(u.id, "kyc.document.uploaded", "kyc_document", safeName, { bytes: buf.length });
    return { storageKey: safeName };
  });
  app.post("/v1/kyc/submissions", { preHandler: requireAuth }, async (req, reply) => {
    const u = (req as any).user;
    const p = z.object({
      legalName: z.string().min(3).max(120),
      countryCode: z.string().length(2).transform((v) => v.toUpperCase()),
      documentType: z.enum(["passport", "national_id", "drivers_license", "proof_of_address"]),
      documentStorageKey: z.string().min(5).max(500),
    }).safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: "Invalid KYC submission" });
    const r = await pool.query(
      "INSERT INTO kyc_submissions(user_id,legal_name,country_code,document_type,document_storage_key) VALUES($1,$2,$3,$4,$5) RETURNING id,status,created_at",
      [u.id, p.data.legalName, p.data.countryCode, p.data.documentType, p.data.documentStorageKey]
    );
    await notifyUser(u.id, "Documents received", "Your verification documents are under review. Typical review time is 15-20 minutes.");
    return reply.code(201).send(r.rows[0]);
  });
  app.get("/v1/kyc/status", { preHandler: requireAuth }, async (req) => {
    const u = (req as any).user;
    const r = await pool.query("SELECT id,status,review_note,created_at,reviewed_at FROM kyc_submissions WHERE user_id=$1 ORDER BY created_at DESC LIMIT 1", [u.id]);
    return r.rows[0] || { status: "not_submitted" };
  });

  // ------------------------------------------------------------------ notifications
  app.get("/v1/notifications", { preHandler: requireAuth }, async (req) => {
    const u = (req as any).user;
    const r = await pool.query("SELECT id,title,body,read_at,created_at FROM notifications WHERE user_id=$1 ORDER BY created_at DESC LIMIT 100", [u.id]);
    const unread = await pool.query("SELECT count(*)::int AS unread FROM notifications WHERE user_id=$1 AND read_at IS NULL", [u.id]);
    return { notifications: r.rows, unread: unread.rows[0].unread };
  });
  app.post("/v1/notifications/read", { preHandler: requireAuth }, async (req) => {
    const u = (req as any).user;
    const p = z.object({ id: z.string().uuid().optional() }).safeParse(req.body || {});
    if (p.success && p.data.id) await pool.query("UPDATE notifications SET read_at=now() WHERE id=$1 AND user_id=$2", [p.data.id, u.id]);
    else await pool.query("UPDATE notifications SET read_at=now() WHERE user_id=$1 AND read_at IS NULL", [u.id]);
    return { ok: true };
  });

  // ------------------------------------------------------------------ referrals
  app.get("/v1/referrals/summary", { preHandler: requireAuth }, async (req) => {
    const u = (req as any).user;
    const code = await pool.query("SELECT code FROM referral_codes WHERE user_id=$1", [u.id]);
    const referralCode = code.rows[0]?.code ?? null;
    if (!referralCode) return { referralCode: null, referredCount: 0, referredDeposits: "0.00", referredUsers: [] };
    const users = await pool.query(
      "SELECT u.id,u.display_name,u.email,u.created_at FROM users u WHERE u.referred_by=$1 ORDER BY u.created_at DESC LIMIT 100",
      [referralCode]
    );
    const deposits = users.rowCount
      ? await pool.query(
          `SELECT COALESCE(SUM(f.amount),0)::text AS total FROM funding_requests f WHERE f.status='approved' AND f.direction='deposit' AND f.user_id = ANY($1::uuid[])`,
          [users.rows.map((r: any) => r.id)]
        )
      : { rows: [{ total: "0" }] };
    return { referralCode, referredCount: users.rowCount, referredDeposits: deposits.rows[0].total, referredUsers: users.rows };
  });

  // ------------------------------------------------------------------ support
  app.get("/v1/support/tickets/:id/messages", { preHandler: requireAuth }, async (req, reply) => {
    const u = (req as any).user, id = (req.params as any).id;
    const own = await pool.query("SELECT id FROM support_tickets WHERE id=$1 AND user_id=$2", [id, u.id]);
    if (!own.rowCount) return reply.code(404).send({ error: "Ticket not found" });
    const r = await pool.query(
      "SELECT m.id,m.sender_id,u.display_name,u.role,m.body,m.created_at FROM support_messages m JOIN users u ON u.id=m.sender_id WHERE m.ticket_id=$1 ORDER BY m.created_at",
      [id]
    );
    return r.rows;
  });
  app.post("/v1/support/tickets/:id/messages", { preHandler: requireAuth }, async (req, reply) => {
    const u = (req as any).user, id = (req.params as any).id;
    const p = z.object({ message: z.string().min(1).max(5000) }).safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: "Message is required" });
    const own = await pool.query("SELECT id FROM support_tickets WHERE id=$1 AND user_id=$2 AND status NOT IN ('resolved','closed')", [id, u.id]);
    if (!own.rowCount) return reply.code(404).send({ error: "Open ticket not found" });
    const r = await pool.query("INSERT INTO support_messages(ticket_id,sender_id,body) VALUES($1,$2,$3) RETURNING id,body,created_at", [id, u.id, p.data.message]);
    await pool.query("UPDATE support_tickets SET status='open',updated_at=now() WHERE id=$1", [id]);
    return reply.code(201).send(r.rows[0]);
  });
  app.post("/v1/support/tickets", { preHandler: requireAuth }, async (req, reply) => {
    const u = (req as any).user;
    const p = z.object({ subject: z.string().min(4).max(160), category: z.string().min(2).max(40), message: z.string().min(5).max(5000) }).safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: "Invalid support ticket" });
    const result = await transaction(async (tx) => {
      const t = await tx.query("INSERT INTO support_tickets(user_id,subject,category) VALUES($1,$2,$3) RETURNING *", [u.id, p.data.subject, p.data.category]);
      await tx.query("INSERT INTO support_messages(ticket_id,sender_id,body) VALUES($1,$2,$3)", [t.rows[0].id, u.id, p.data.message]);
      return t.rows[0];
    });
    return reply.code(201).send(result);
  });
  app.get("/v1/support/tickets", { preHandler: requireAuth }, async (req) => {
    const u = (req as any).user;
    const r = await pool.query("SELECT id,subject,category,status,priority,created_at,updated_at FROM support_tickets WHERE user_id=$1 ORDER BY updated_at DESC", [u.id]);
    return r.rows;
  });

  // ------------------------------------------------------------------ research
  app.post("/v1/research/backtests", { preHandler: requireAuth }, async (req, reply) => {
    const u = (req as any).user;
    const p = z.object({
      symbol: z.string().regex(/^[A-Z0-9]{3,12}$/),
      timeframe: z.enum(["1m", "5m", "15m", "1h", "4h", "1d"]),
      from: z.string().datetime(),
      to: z.string().datetime(),
      fast: z.number().int().min(2).max(100),
      slow: z.number().int().min(3).max(200),
      feeBps: z.number().min(0).max(100).default(1),
    }).safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: "Invalid backtest configuration", details: p.error.flatten() });
    try {
      const result = await runSmaBacktest({ ...p.data, userId: u.id });
      return reply.code(201).send(result);
    } catch (e) {
      return reply.code(422).send({ error: e instanceof Error ? e.message : "Backtest failed" });
    }
  });
  app.get("/v1/research/backtests", { preHandler: requireAuth }, async (req) => {
    const u = (req as any).user;
    const r = await pool.query("SELECT id,instrument,timeframe,from_time,to_time,status,metrics,created_at,completed_at FROM backtest_runs WHERE user_id=$1 ORDER BY created_at DESC LIMIT 100", [u.id]);
    return r.rows;
  });
  app.get("/v1/research/backtests/:id", { preHandler: requireAuth }, async (req, reply) => {
    const u = (req as any).user;
    const r = await pool.query("SELECT id,instrument,timeframe,from_time,to_time,status,metrics,created_at,completed_at FROM backtest_runs WHERE id=$1 AND user_id=$2", [(req.params as any).id, u.id]);
    if (!r.rowCount) return reply.code(404).send({ error: "Backtest not found" });
    return r.rows[0];
  });

  // ------------------------------------------------------------------ admin
  app.get("/v1/admin/overview", { preHandler: requireAdmin }, async () => {
    const [users, accounts, orders, positions, funding, kyc, tickets, quotes] = await Promise.all([
      pool.query("SELECT count(*)::int AS total, count(*) FILTER (WHERE created_at > now() - interval '7 days')::int AS new_week FROM users"),
      pool.query("SELECT account_type, count(*)::int AS count FROM trading_accounts GROUP BY account_type"),
      pool.query("SELECT status, count(*)::int AS count FROM orders GROUP BY status"),
      pool.query("SELECT count(*)::int AS open, COALESCE(SUM(realized_pnl),0)::text AS realized FROM positions WHERE status='open'"),
      pool.query("SELECT count(*) FILTER (WHERE status='pending')::int AS pending, COALESCE(SUM(amount) FILTER (WHERE status='approved' AND direction='deposit'),0)::text AS deposits FROM funding_requests"),
      pool.query("SELECT count(*) FILTER (WHERE status='pending')::int AS pending FROM kyc_submissions"),
      pool.query("SELECT count(*) FILTER (WHERE status NOT IN ('resolved','closed'))::int AS open FROM support_tickets"),
      pool.query("SELECT count(*)::int AS live FROM market_quotes WHERE received_at > now() - interval '120 seconds'"),
    ]);
    const equity = await pool.query("SELECT COALESCE(SUM(amount),0)::text AS total FROM ledger_entries");
    return {
      users: users.rows[0],
      accounts: accounts.rows,
      orders: orders.rows,
      positions: positions.rows[0],
      funding: funding.rows[0],
      kycPending: kyc.rows[0].pending,
      openTickets: tickets.rows[0].open,
      liveQuotes: quotes.rows[0].live,
      totalLedger: equity.rows[0].total,
      marketData: marketStatus(),
    };
  });
  app.get("/v1/admin/users", { preHandler: requireAdmin }, async (req) => {
    const q = req.query as { search?: string; limit?: string };
    const limit = Math.min(100, Math.max(1, Number(q.limit) || 50));
    const term = (q.search || "").trim();
    const r = await pool.query(
      "SELECT id,email,display_name,role,status,email_verified_at,created_at FROM users WHERE ($1='' OR email ILIKE $2 OR display_name ILIKE $2) ORDER BY created_at DESC LIMIT $3",
      [term, "%" + term + "%", limit]
    );
    return r.rows;
  });
  app.get("/v1/admin/users/:id", { preHandler: requireAdmin }, async (req, reply) => {
    const id = (req.params as any).id;
    const user = await pool.query("SELECT id,email,display_name,role,status,referred_by,created_at FROM users WHERE id=$1", [id]);
    if (!user.rowCount) return reply.code(404).send({ error: "User not found" });
    const [accounts, funding, kyc, tickets, orders] = await Promise.all([
      pool.query("SELECT a.*, COALESCE((SELECT SUM(amount) FROM ledger_entries l WHERE l.account_id=a.id),0)::text AS balance FROM trading_accounts a WHERE a.user_id=$1 ORDER BY a.created_at", [id]),
      pool.query("SELECT id,direction,amount::text,currency,method,status,created_at FROM funding_requests WHERE user_id=$1 ORDER BY created_at DESC LIMIT 30", [id]),
      pool.query("SELECT id,legal_name,country_code,document_type,document_storage_key,status,review_note,created_at FROM kyc_submissions WHERE user_id=$1 ORDER BY created_at DESC LIMIT 10", [id]),
      pool.query("SELECT id,subject,status,created_at FROM support_tickets WHERE user_id=$1 ORDER BY created_at DESC LIMIT 10", [id]),
      pool.query("SELECT id,account_id,instrument,side,order_type,quantity::text,status,fill_price::text,created_at FROM orders WHERE account_id IN (SELECT id FROM trading_accounts WHERE user_id=$1) ORDER BY created_at DESC LIMIT 20", [id]),
    ]);
    return { user: user.rows[0], accounts: accounts.rows, funding: funding.rows, kyc: kyc.rows, tickets: tickets.rows, orders: orders.rows };
  });
  app.post("/v1/admin/users/:id/status", { preHandler: requireAdmin }, async (req, reply) => {
    const admin = (req as any).user;
    const p = z.object({ status: z.enum(["active", "suspended"]) }).safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: "Invalid status" });
    const r = await pool.query("UPDATE users SET status=$1 WHERE id=$2 RETURNING id,email,status", [p.data.status, (req.params as any).id]);
    if (!r.rowCount) return reply.code(404).send({ error: "User not found" });
    await recordAudit(admin.id, "admin.user.status", "user", r.rows[0].id, { status: p.data.status });
    await notifyUser(r.rows[0].id, `Account ${p.data.status}`, p.data.status === "suspended" ? "Your account has been suspended. Contact support for assistance." : "Your account has been reactivated.");
    return r.rows[0];
  });
  app.post("/v1/admin/users/:id/role", { preHandler: requireAdmin }, async (req, reply) => {
    const admin = (req as any).user;
    const p = z.object({ role: z.enum(["client", "admin", "support", "risk"]) }).safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: "Invalid role" });
    const r = await pool.query("UPDATE users SET role=$1 WHERE id=$2 RETURNING id,email,role", [p.data.role, (req.params as any).id]);
    if (!r.rowCount) return reply.code(404).send({ error: "User not found" });
    await recordAudit(admin.id, "admin.user.role", "user", r.rows[0].id, { role: p.data.role });
    return r.rows[0];
  });
  app.get("/v1/admin/funding/requests", { preHandler: requireAdmin }, async (req) => {
    const q = req.query as { status?: string; direction?: string };
    const r = await pool.query(
      `SELECT f.*, u.email, u.display_name FROM funding_requests f JOIN users u ON u.id=f.user_id
       WHERE ($1='' OR f.status=$1) AND ($2='' OR f.direction=$2)
       ORDER BY CASE WHEN f.status='pending' THEN 0 ELSE 1 END, f.created_at DESC LIMIT 300`,
      [q.status || "", q.direction || ""]
    );
    return r.rows;
  });
  app.post("/v1/admin/funding/requests/:id/review", { preHandler: requireAdmin }, async (req, reply) => {
    const admin = (req as any).user;
    const p = z.object({ decision: z.enum(["approved", "rejected"]), note: z.string().max(500).optional() }).safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: "Invalid decision" });
    try {
      return await transaction(async (tx) => {
        const f = await tx.query("SELECT * FROM funding_requests WHERE id=$1 FOR UPDATE", [(req.params as any).id]);
        if (!f.rowCount || f.rows[0].status !== "pending") throw new Error("Pending funding request not found");
        const item = f.rows[0];
        if (p.data.decision === "approved") {
          if (item.direction === "deposit") {
            await tx.query(
              "INSERT INTO ledger_entries(account_id,entry_type,amount,currency,reference_type,reference_id,idempotency_key,metadata) VALUES($1,'deposit',$2,$3,'funding_request',$4,$5,'{}')",
              [item.account_id, item.amount, item.currency, item.id, "funding:" + item.id]
            );
          } else {
            const bal = await tx.query("SELECT COALESCE(SUM(amount),0)::numeric AS balance FROM ledger_entries WHERE account_id=$1", [item.account_id]);
            if (Number(bal.rows[0].balance) < Number(item.amount)) throw new Error("Insufficient withdrawable balance");
            await tx.query(
              "INSERT INTO ledger_entries(account_id,entry_type,amount,currency,reference_type,reference_id,idempotency_key,metadata) VALUES($1,'withdrawal',$2,$3,'funding_request',$4,$5,'{}')",
              [item.account_id, (-Number(item.amount)).toFixed(2), item.currency, item.id, "funding:" + item.id]
            );
          }
        }
        const updated = await tx.query("UPDATE funding_requests SET status=$1,reviewed_by=$2,reviewed_at=now(),reference=COALESCE($4,reference) WHERE id=$3 RETURNING *", [
          p.data.decision, admin.id, item.id, p.data.note || null,
        ]);
        await tx.query("INSERT INTO audit_events(actor_id,action,resource_type,resource_id,metadata) VALUES($1,$2,'funding_request',$3,$4)", [
          admin.id, "funding." + p.data.decision, item.id, JSON.stringify({ amount: item.amount, direction: item.direction, note: p.data.note || null }),
        ]);
        await tx.query("INSERT INTO notifications(user_id,title,body) VALUES($1,$2,$3)", [
          item.user_id, "Funding request reviewed", `Your ${item.direction} request of $${Number(item.amount).toFixed(2)} has been ${p.data.decision}.`,
        ]);
        return updated.rows[0];
      });
    } catch (e) {
      return reply.code(422).send({ error: e instanceof Error ? e.message : "Review failed" });
    }
  });
  app.get("/v1/admin/kyc", { preHandler: requireAdmin }, async (req) => {
    const q = req.query as { status?: string };
    const r = await pool.query(
      `SELECT k.id,k.user_id,u.email,u.display_name,k.legal_name,k.country_code,k.document_type,k.document_storage_key,k.status,k.review_note,k.created_at
       FROM kyc_submissions k JOIN users u ON u.id=k.user_id WHERE ($1='' OR k.status=$1)
       ORDER BY CASE WHEN k.status='pending' THEN 0 ELSE 1 END, k.created_at DESC LIMIT 300`,
      [q.status || ""]
    );
    return r.rows;
  });
  app.post("/v1/admin/kyc/:id/review", { preHandler: requireAdmin }, async (req, reply) => {
    const admin = (req as any).user;
    const p = z.object({ decision: z.enum(["approved", "rejected", "needs_information"]), note: z.string().max(1000).optional() }).safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: "Invalid KYC decision" });
    const r = await pool.query(
      "UPDATE kyc_submissions SET status=$1,reviewer_id=$2,review_note=$3,reviewed_at=now() WHERE id=$4 AND status IN ('pending','needs_information') RETURNING id,user_id,status",
      [p.data.decision, admin.id, p.data.note || null, (req.params as any).id]
    );
    if (!r.rowCount) return reply.code(404).send({ error: "Pending KYC submission not found" });
    await recordAudit(admin.id, "kyc.reviewed", "kyc_submission", r.rows[0].id, { decision: p.data.decision });
    await notifyUser(r.rows[0].user_id, "Verification update", p.data.note || `Your identity verification status is ${p.data.decision}.`);
    return r.rows[0];
  });
  app.get("/v1/admin/kyc/:id/document", { preHandler: requireAdmin }, async (req, reply) => {
    const k = await pool.query("SELECT document_storage_key FROM kyc_submissions WHERE id=$1", [(req.params as any).id]);
    if (!k.rowCount || !k.rows[0].document_storage_key) return reply.code(404).send({ error: "No document for this submission" });
    const filePath = path.join(UPLOADS_DIR, path.basename(k.rows[0].document_storage_key));
    if (!fs.existsSync(filePath)) return reply.code(404).send({ error: "Document file not found on disk" });
    const ext = path.extname(filePath).toLowerCase();
    const type = ext === ".pdf" ? "application/pdf" : ext === ".png" ? "image/png" : ext === ".jpg" || ext === ".jpeg" ? "image/jpeg" : "application/octet-stream";
    reply.header("Content-Type", type).header("Content-Disposition", `inline; filename="${path.basename(filePath)}"`);
    return reply.send(fs.createReadStream(filePath));
  });
  app.get("/v1/admin/instruments", { preHandler: requireAdmin }, async () => {
    const r = await pool.query(
      `SELECT i.symbol,i.name,i.asset_class,i.price_precision,i.quantity_precision,i.contract_size::text,i.margin_rate::text,i.enabled,
              q.mid::text,q.bid::text,q.ask::text,q.provider,q.execution_source,q.received_at
       FROM instruments i LEFT JOIN market_quotes q ON q.instrument=i.symbol ORDER BY i.asset_class,i.symbol`
    );
    return r.rows;
  });
  app.patch("/v1/admin/instruments/:symbol", { preHandler: requireAdmin }, async (req, reply) => {
    const admin = (req as any).user;
    const p = z.object({
      enabled: z.boolean().optional(),
      price_precision: z.number().int().min(0).max(8).optional(),
      margin_rate: z.string().regex(/^\d+(\.\d{1,8})?$/).optional(),
    }).safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: "Invalid instrument update" });
    const inst = await pool.query("SELECT * FROM instruments WHERE symbol=$1", [(req.params as any).symbol]);
    if (!inst.rowCount) return reply.code(404).send({ error: "Instrument not found" });
    const cur = inst.rows[0];
    const r = await pool.query(
      "UPDATE instruments SET enabled=$1, price_precision=$2, margin_rate=$3 WHERE symbol=$4 RETURNING symbol,enabled,price_precision,margin_rate::text",
      [p.data.enabled ?? cur.enabled, p.data.price_precision ?? cur.price_precision, p.data.margin_rate ?? cur.margin_rate, (req.params as any).symbol]
    );
    await recordAudit(admin.id, "admin.instrument.update", "instrument", (req.params as any).symbol, p.data);
    return r.rows[0];
  });
  app.get("/v1/admin/tickets", { preHandler: requireAdmin }, async (req) => {
    const q = req.query as { status?: string };
    const r = await pool.query(
      `SELECT t.id,t.subject,t.category,t.status,t.priority,t.created_at,t.updated_at,u.email,u.display_name
       FROM support_tickets t JOIN users u ON u.id=t.user_id WHERE ($1='' OR t.status=$1) ORDER BY t.updated_at DESC LIMIT 300`,
      [q.status || ""]
    );
    return r.rows;
  });
  app.get("/v1/admin/tickets/:id", { preHandler: requireAdmin }, async (req, reply) => {
    const t = await pool.query(
      "SELECT t.*, u.email, u.display_name FROM support_tickets t JOIN users u ON u.id=t.user_id WHERE t.id=$1",
      [(req.params as any).id]
    );
    if (!t.rowCount) return reply.code(404).send({ error: "Ticket not found" });
    const messages = await pool.query(
      "SELECT m.id,m.sender_id,u.display_name,u.role,m.body,m.created_at FROM support_messages m JOIN users u ON u.id=m.sender_id WHERE m.ticket_id=$1 ORDER BY m.created_at",
      [(req.params as any).id]
    );
    return { ticket: t.rows[0], messages: messages.rows };
  });
  app.post("/v1/admin/tickets/:id/reply", { preHandler: requireAdmin }, async (req, reply) => {
    const admin = (req as any).user;
    const p = z.object({ message: z.string().min(1).max(5000) }).safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: "Message is required" });
    const t = await pool.query("SELECT id,user_id,subject FROM support_tickets WHERE id=$1", [(req.params as any).id]);
    if (!t.rowCount) return reply.code(404).send({ error: "Ticket not found" });
    await pool.query("INSERT INTO support_messages(ticket_id,sender_id,body) VALUES($1,$2,$3)", [t.rows[0].id, admin.id, p.data.message]);
    await pool.query("UPDATE support_tickets SET status='pending',updated_at=now() WHERE id=$1", [t.rows[0].id]);
    await notifyUser(t.rows[0].user_id, "Support replied", `Your ticket "${t.rows[0].subject}" has a new response.`);
    return { ok: true };
  });
  app.post("/v1/admin/tickets/:id/status", { preHandler: requireAdmin }, async (req, reply) => {
    const p = z.object({ status: z.enum(["open", "pending", "resolved", "closed"]) }).safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: "Invalid status" });
    await pool.query("UPDATE support_tickets SET status=$1,updated_at=now() WHERE id=$2", [p.data.status, (req.params as any).id]);
    return { ok: true };
  });
  app.get("/v1/admin/orders", { preHandler: requireAdmin }, async (req) => {
    const q = req.query as { status?: string };
    const r = await pool.query(
      `SELECT o.id,o.instrument,o.side,o.order_type,o.quantity::text,o.requested_price::text,o.fill_price::text,o.status,o.created_at,a.account_type,u.email
       FROM orders o JOIN trading_accounts a ON a.id=o.account_id JOIN users u ON u.id=a.user_id
       WHERE ($1='' OR o.status=$1) ORDER BY o.created_at DESC LIMIT 200`,
      [q.status || ""]
    );
    return r.rows;
  });
  app.get("/v1/admin/audit", { preHandler: requireAdmin }, async (req) => {
    const q = req.query as { limit?: string };
    const limit = Math.min(200, Math.max(1, Number(q.limit) || 100));
    const r = await pool.query(
      "SELECT a.id,a.actor_id,u.email AS actor_email,a.action,a.resource_type,a.resource_id,a.metadata,a.created_at FROM audit_events a LEFT JOIN users u ON u.id=a.actor_id ORDER BY a.created_at DESC LIMIT $1",
      [limit]
    );
    return r.rows;
  });

  // ------------------------------------------------------------------ funded programme (prop trading)
  app.get("/v1/prop/plans", async () => ({ plans: await prop.listPlans(true) }));

  app.post("/v1/prop/checkout", { preHandler: requireAuth }, async (req, reply) => {
    const u = (req as any).user;
    const p = z.object({ planId: z.string().uuid(), method: z.enum(["card", "bank", "crypto", "ewallet"]).default("card") }).safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: "Invalid checkout request" });
    try {
      const { purchase, plan } = await prop.purchasePlan(u.id, p.data.planId, p.data.method);
      await recordAudit(u.id, "prop.purchase.created", "challenge_purchase", purchase.id, { plan: plan.code, amount: purchase.amount });
      // Demo provider confirms through the same signature-verified webhook path as deposits.
      setTimeout(() => {
        void confirmPayment(purchase.provider_ref, providerSignature(purchase.provider_ref)).catch((error) => app.log.error(error));
      }, 4000);
      return reply.code(201).send({
        purchase,
        plan: { code: plan.code, name: plan.name, phase: plan.phase, accountSize: plan.account_size },
        note: "Demo payment provider will confirm this purchase in a few seconds via the verified webhook path.",
      });
    } catch (e) {
      return reply.code(422).send({ error: e instanceof Error ? e.message : "Checkout failed" });
    }
  });

  app.get("/v1/prop/purchases", { preHandler: requireAuth }, async (req) => ({ purchases: await prop.listPurchases((req as any).user.id) }));
  app.get("/v1/prop/accounts", { preHandler: requireAuth }, async (req) => ({ accounts: await prop.listPropAccounts((req as any).user.id) }));

  app.get("/v1/prop/accounts/:id", { preHandler: requireAuth }, async (req, reply) => {
    try {
      return await prop.getPropAccount((req as any).user.id, (req.params as any).id);
    } catch (e) {
      return reply.code(404).send({ error: e instanceof Error ? e.message : "Not found" });
    }
  });

  app.get("/v1/prop/accounts/:id/analytics", { preHandler: requireAuth }, async (req, reply) => {
    try {
      return await prop.getAnalytics((req as any).user.id, (req.params as any).id);
    } catch (e) {
      return reply.code(404).send({ error: e instanceof Error ? e.message : "Not found" });
    }
  });

  app.get("/v1/prop/accounts/:id/events", { preHandler: requireAuth }, async (req, reply) => {
    const u = (req as any).user;
    const own = await pool.query("SELECT 1 FROM prop_accounts WHERE id=$1 AND user_id=$2", [(req.params as any).id, u.id]);
    if (!own.rowCount) return reply.code(404).send({ error: "Funded account not found" });
    const r = await pool.query("SELECT id,kind,severity,details,created_at FROM risk_events WHERE prop_account_id=$1 ORDER BY created_at DESC LIMIT 60", [(req.params as any).id]);
    return r.rows;
  });

  app.post("/v1/prop/accounts/:id/payouts", { preHandler: requireAuth }, async (req, reply) => {
    const u = (req as any).user;
    const p = z.object({ amount: z.string().regex(/^\d+(\.\d{1,2})?$/), method: z.enum(["crypto", "bank", "card", "ewallet"]).default("crypto") }).safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: "Invalid payout request" });
    try {
      return reply.code(201).send(await prop.requestPayout(u.id, (req.params as any).id, p.data.amount, p.data.method));
    } catch (e) {
      return reply.code(422).send({ error: e instanceof Error ? e.message : "Payout rejected" });
    }
  });

  app.get("/v1/prop/payouts", { preHandler: requireAuth }, async (req) => ({ payouts: await prop.listPayouts((req as any).user.id) }));

  app.get("/v1/prop/journal", { preHandler: requireAuth }, async (req) => ({ entries: await prop.listJournal((req as any).user.id) }));

  app.post("/v1/prop/journal", { preHandler: requireAuth }, async (req, reply) => {
    const u = (req as any).user;
    const p = z.object({
      title: z.string().trim().min(2).max(160),
      body: z.string().max(10000).default(""),
      accountId: z.string().uuid().nullable().optional(),
      positionId: z.string().uuid().nullable().optional(),
      tags: z.array(z.string().trim().min(1).max(24)).max(8).default([]),
    }).safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: "Invalid journal entry" });
    try {
      return reply.code(201).send(await prop.createJournal(u.id, p.data));
    } catch (e) {
      return reply.code(422).send({ error: e instanceof Error ? e.message : "Could not save entry" });
    }
  });

  app.patch("/v1/prop/journal/:id", { preHandler: requireAuth }, async (req, reply) => {
    const u = (req as any).user;
    const p = z.object({ title: z.string().trim().min(2).max(160).optional(), body: z.string().max(10000).optional(), tags: z.array(z.string().trim().min(1).max(24)).max(8).optional() }).safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: "Invalid journal update" });
    try {
      return await prop.updateJournal(u.id, (req.params as any).id, p.data);
    } catch (e) {
      return reply.code(404).send({ error: e instanceof Error ? e.message : "Not found" });
    }
  });

  app.delete("/v1/prop/journal/:id", { preHandler: requireAuth }, async (req, reply) => {
    try {
      return await prop.deleteJournal((req as any).user.id, (req.params as any).id);
    } catch (e) {
      return reply.code(404).send({ error: e instanceof Error ? e.message : "Not found" });
    }
  });

  // ------------------------------------------------------------------ admin: funded programme
  app.get("/v1/admin/prop/overview", { preHandler: requireAdmin }, async () => prop.propAdminOverview());
  app.get("/v1/admin/prop/plans", { preHandler: requireAdmin }, async () => ({ plans: await prop.listPlans(false) }));

  const planSchema = z.object({
    code: z.string().trim().min(3).max(40).optional(),
    name: z.string().trim().min(3).max(80).optional(),
    phase: z.enum(["evaluation", "instant"]).optional(),
    account_size: z.string().regex(/^\d+(\.\d{1,2})?$/).optional(),
    price: z.string().regex(/^\d+(\.\d{1,2})?$/).optional(),
    profit_target: z.string().regex(/^\d+(\.\d{1,2})?$/).optional(),
    max_daily_loss: z.string().regex(/^\d+(\.\d{1,2})?$/).optional(),
    daily_loss_type: z.enum(["soft", "hard"]).optional(),
    max_drawdown: z.string().regex(/^\d+(\.\d{1,2})?$/).optional(),
    drawdown_type: z.enum(["static", "trailing"]).optional(),
    min_trading_days: z.number().int().min(0).max(30).optional(),
    consistency_pct: z.string().regex(/^\d+(\.\d{1,2})?$/).nullable().optional(),
    max_lots: z.string().regex(/^\d+(\.\d{1,2})?$/).optional(),
    max_positions: z.number().int().min(1).max(100).optional(),
    profit_split_pct: z.string().regex(/^\d+(\.\d{1,2})?$/).optional(),
    payout_frequency: z.enum(["anytime", "daily", "weekly"]).optional(),
    min_payout: z.string().regex(/^\d+(\.\d{1,2})?$/).optional(),
    live_eligibility_payouts: z.string().regex(/^\d+(\.\d{1,2})?$/).optional(),
    enabled: z.boolean().optional(),
    sort: z.number().int().min(0).max(1000).optional(),
  });

  app.post("/v1/admin/prop/plans", { preHandler: requireAdmin }, async (req, reply) => {
    const admin = (req as any).user;
    const p = planSchema.safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: "Invalid plan", details: p.error.flatten() });
    if (!p.data.code || !p.data.name || !p.data.account_size || !p.data.price) return reply.code(400).send({ error: "code, name, account_size and price are required" });
    try {
      const r = await pool.query(
        `INSERT INTO challenge_plans(code,name,phase,account_size,price,profit_target,max_daily_loss,daily_loss_type,max_drawdown,drawdown_type,min_trading_days,consistency_pct,max_lots,max_positions,profit_split_pct,payout_frequency,min_payout,live_eligibility_payouts,enabled,sort)
         VALUES($1,$2,COALESCE($3,'evaluation'),$4,$5,COALESCE($6,0),COALESCE($7,0),COALESCE($8,'soft'),COALESCE($9,0),COALESCE($10,'static'),COALESCE($11,0),$12,COALESCE($13,5),COALESCE($14,10),COALESCE($15,80),COALESCE($16,'anytime'),COALESCE($17,100),COALESCE($18,12000),COALESCE($19,true),COALESCE($20,99)) RETURNING *`,
        [p.data.code.toUpperCase(), p.data.name, p.data.phase ?? null, p.data.account_size, p.data.price, p.data.profit_target ?? null, p.data.max_daily_loss ?? null, p.data.daily_loss_type ?? null, p.data.max_drawdown ?? null, p.data.drawdown_type ?? null, p.data.min_trading_days ?? null, p.data.consistency_pct ?? null, p.data.max_lots ?? null, p.data.max_positions ?? null, p.data.profit_split_pct ?? null, p.data.payout_frequency ?? null, p.data.min_payout ?? null, p.data.live_eligibility_payouts ?? null, p.data.enabled ?? null, p.data.sort ?? null]
      );
      await recordAudit(admin.id, "admin.prop.plan.created", "challenge_plan", r.rows[0].id, { code: p.data.code });
      return reply.code(201).send(r.rows[0]);
    } catch (e: any) {
      if (e.code === "23505") return reply.code(409).send({ error: "A plan with this code already exists" });
      throw e;
    }
  });

  app.patch("/v1/admin/prop/plans/:id", { preHandler: requireAdmin }, async (req, reply) => {
    const admin = (req as any).user;
    const p = planSchema.safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: "Invalid plan update", details: p.error.flatten() });
    const current = await pool.query("SELECT * FROM challenge_plans WHERE id=$1", [(req.params as any).id]);
    if (!current.rowCount) return reply.code(404).send({ error: "Plan not found" });
    const cur = current.rows[0];
    const d = p.data;
    const r = await pool.query(
      `UPDATE challenge_plans SET code=$1,name=$2,phase=$3,account_size=$4,price=$5,profit_target=$6,max_daily_loss=$7,daily_loss_type=$8,max_drawdown=$9,drawdown_type=$10,min_trading_days=$11,consistency_pct=$12,max_lots=$13,max_positions=$14,profit_split_pct=$15,payout_frequency=$16,min_payout=$17,live_eligibility_payouts=$18,enabled=$19,sort=$20 WHERE id=$21 RETURNING *`,
      [
        d.code ? d.code.toUpperCase() : cur.code, d.name ?? cur.name, d.phase ?? cur.phase, d.account_size ?? cur.account_size, d.price ?? cur.price,
        d.profit_target ?? cur.profit_target, d.max_daily_loss ?? cur.max_daily_loss, d.daily_loss_type ?? cur.daily_loss_type,
        d.max_drawdown ?? cur.max_drawdown, d.drawdown_type ?? cur.drawdown_type, d.min_trading_days ?? cur.min_trading_days,
        d.consistency_pct === undefined ? cur.consistency_pct : d.consistency_pct, d.max_lots ?? cur.max_lots, d.max_positions ?? cur.max_positions,
        d.profit_split_pct ?? cur.profit_split_pct, d.payout_frequency ?? cur.payout_frequency, d.min_payout ?? cur.min_payout,
        d.live_eligibility_payouts ?? cur.live_eligibility_payouts, d.enabled ?? cur.enabled, d.sort ?? cur.sort, cur.id,
      ]
    );
    await recordAudit(admin.id, "admin.prop.plan.updated", "challenge_plan", cur.id, d);
    return r.rows[0];
  });

  app.get("/v1/admin/prop/accounts", { preHandler: requireAdmin }, async (req) => {
    const q = req.query as { status?: string; phase?: string; search?: string };
    return { accounts: await prop.listPropAccountsForAdmin({ status: q.status, phase: q.phase, search: q.search }) };
  });

  app.post("/v1/admin/prop/accounts/:id/action", { preHandler: requireAdmin }, async (req, reply) => {
    const admin = (req as any).user;
    const p = z.object({ action: z.enum(["evaluate", "pass", "fail", "reset"]) }).safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: "Invalid action" });
    try {
      return await prop.adminPropAction(admin.id, (req.params as any).id, p.data.action);
    } catch (e) {
      return reply.code(422).send({ error: e instanceof Error ? e.message : "Action failed" });
    }
  });

  app.get("/v1/admin/prop/payouts", { preHandler: requireAdmin }, async (req) => {
    const q = req.query as { status?: string };
    return { payouts: await prop.listPayoutsForAdmin(q.status) };
  });

  app.post("/v1/admin/prop/payouts/:id/review", { preHandler: requireAdmin }, async (req, reply) => {
    const admin = (req as any).user;
    const p = z.object({ decision: z.enum(["approved", "rejected"]), note: z.string().max(500).optional() }).safeParse(req.body);
    if (!p.success) return reply.code(400).send({ error: "Invalid decision" });
    try {
      return await prop.reviewPayout(admin.id, (req.params as any).id, p.data.decision, p.data.note);
    } catch (e) {
      return reply.code(422).send({ error: e instanceof Error ? e.message : "Review failed" });
    }
  });
}
