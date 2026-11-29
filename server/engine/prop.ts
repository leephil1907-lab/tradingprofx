import crypto from "node:crypto";
import { Decimal } from "decimal.js";
import { pool, transaction } from "../db.js";
import { D, requiredMargin } from "./math.js";
import { evaluateRisk, evaluatePayout, type RiskConfig, type RiskReport } from "./risk.js";
import { accountSnapshot, closeDemoPosition, notifyUser } from "./trading.js";

/**
 * Funded-programme engine: challenge purchases, evaluation lifecycle, breach handling,
 * account progression (evaluation -> funded), payouts and trader analytics.
 *
 * All rule decisions happen here on the server. The client only renders reports produced
 * by evaluateRisk()/evaluatePayout() through the API.
 */

export interface PropRow {
  id: string;
  user_id: string;
  plan_id: string;
  trading_account_id: string;
  phase: "evaluation" | "funded";
  status: "active" | "passed" | "failed" | "breached" | "completed";
  account_size: string;
  start_balance: string;
  profit_target: string;
  max_daily_loss: string;
  daily_loss_type: "soft" | "hard";
  max_drawdown: string;
  drawdown_type: "static" | "trailing";
  min_trading_days: number;
  consistency_pct: string | null;
  max_lots: string;
  max_positions: number;
  profit_split_pct: string;
  payout_frequency: string;
  min_payout: string;
  live_eligibility_payouts: string;
  trading_days: number;
  last_trading_day: string | null;
  high_water_equity: string | null;
  day_start_equity: string | null;
  day_date: string | null;
  day_locked: boolean;
  breach_reason: string | null;
  payout_total: string;
  passed_at: string | null;
  failed_at: string | null;
  live_eligible_at: string | null;
  created_at: string;
}

function configFrom(prop: PropRow): RiskConfig {
  return {
    phase: prop.phase,
    accountSize: prop.account_size,
    startBalance: prop.start_balance,
    profitTarget: prop.profit_target,
    maxDailyLoss: prop.max_daily_loss,
    dailyLossType: prop.daily_loss_type,
    maxDrawdown: prop.max_drawdown,
    drawdownType: prop.drawdown_type,
    minTradingDays: prop.min_trading_days,
    consistencyPct: prop.consistency_pct,
  };
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

/** pg returns DATE columns as JS Date objects; normalise to an ISO day string. */
function isoDay(value: string | Date | null | undefined): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

// ---------------------------------------------------------------- plans & purchases

export async function listPlans(publicOnly = true) {
  const r = publicOnly
    ? await pool.query("SELECT * FROM challenge_plans WHERE enabled=true ORDER BY sort, account_size")
    : await pool.query("SELECT * FROM challenge_plans ORDER BY sort, account_size");
  return r.rows;
}

export async function purchasePlan(userId: string, planId: string, method: string) {
  const plan = await pool.query("SELECT * FROM challenge_plans WHERE id=$1 AND enabled=true", [planId]);
  if (!plan.rowCount) throw new Error("Challenge plan not found or disabled");
  const ref = "TPFX-CH-" + crypto.randomBytes(6).toString("hex").toUpperCase();
  const r = await pool.query(
    "INSERT INTO challenge_purchases(user_id,plan_id,amount,currency,method,status,provider_ref) VALUES($1,$2,$3,$4,$5,'pending',$6) RETURNING id,plan_id,amount::text,currency,method,status,provider_ref,created_at",
    [userId, planId, plan.rows[0].price, plan.rows[0].currency, method, ref]
  );
  return { purchase: r.rows[0], plan: plan.rows[0] };
}

/** Credits a challenge purchase after the provider callback is verified (same path as deposits). */
export async function confirmPurchase(providerRef: string): Promise<{ ok: boolean; error?: string; propAccountId?: string }> {
  return transaction(async (c) => {
    const purchase = await c.query("SELECT * FROM challenge_purchases WHERE provider_ref=$1 FOR UPDATE", [providerRef]);
    if (!purchase.rowCount) return { ok: false, error: "Unknown purchase reference" };
    const p = purchase.rows[0];
    if (p.status !== "pending") return { ok: true, propAccountId: p.prop_account_id || undefined };
    const plan = await c.query("SELECT * FROM challenge_plans WHERE id=$1", [p.plan_id]);
    if (!plan.rowCount) return { ok: false, error: "Plan no longer exists" };
    const pl = plan.rows[0];
    const account = await c.query(
      "INSERT INTO trading_accounts(user_id,account_type,currency,leverage) VALUES($1,'prop',$2,100) RETURNING id",
      [p.user_id, pl.currency]
    );
    await c.query(
      "INSERT INTO ledger_entries(account_id,entry_type,amount,currency,reference_type,reference_id,idempotency_key,metadata) VALUES($1,'prop_funding',$2,$3,'challenge_purchase',$4,$5,$6)",
      [account.rows[0].id, pl.account_size, pl.currency, p.id, "prop:" + p.id, JSON.stringify({ plan: pl.code })]
    );
    const phase = pl.phase === "instant" ? "funded" : "evaluation";
    const prop = await c.query(
      `INSERT INTO prop_accounts(user_id,plan_id,trading_account_id,phase,status,account_size,start_balance,profit_target,max_daily_loss,daily_loss_type,max_drawdown,drawdown_type,min_trading_days,consistency_pct,max_lots,max_positions,profit_split_pct,payout_frequency,min_payout,live_eligibility_payouts,high_water_equity)
       VALUES($1,$2,$3,$4,'active',$5,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$5) RETURNING id`,
      [
        p.user_id, pl.id, account.rows[0].id, phase,
        pl.account_size, phase === "funded" ? 0 : pl.profit_target, pl.max_daily_loss, pl.daily_loss_type,
        pl.max_drawdown, pl.drawdown_type, pl.min_trading_days, pl.consistency_pct, pl.max_lots, pl.max_positions,
        pl.profit_split_pct, pl.payout_frequency, pl.min_payout, pl.live_eligibility_payouts,
      ]
    );
    await c.query("UPDATE challenge_purchases SET status='paid',paid_at=now(),prop_account_id=$1 WHERE id=$2", [prop.rows[0].id, p.id]);
    await c.query("INSERT INTO notifications(user_id,title,body) VALUES($1,$2,$3)", [
      p.user_id,
      phase === "funded" ? "Funded account activated" : "Evaluation account activated",
      `${pl.name} is ready. ${phase === "funded" ? `Trade and request payouts any time (${Number(pl.profit_split_pct)}% profit split).` : `Reach $${Number(pl.profit_target).toFixed(0)} profit without breaking the $${Number(pl.max_daily_loss).toFixed(0)} daily loss or $${Number(pl.max_drawdown).toFixed(0)} drawdown limits to pass.`}`,
    ]);
    await c.query("INSERT INTO audit_events(actor_id,action,resource_type,resource_id,metadata) VALUES($1,'prop.purchase.confirmed','prop_account',$2,$3)", [
      p.user_id, prop.rows[0].id, JSON.stringify({ plan: pl.code, amount: p.amount }),
    ]);
    return { ok: true, propAccountId: prop.rows[0].id as string };
  });
}

export async function listPurchases(userId: string) {
  const r = await pool.query(
    "SELECT p.id,p.status,p.amount::text,p.currency,p.method,p.provider_ref,p.prop_account_id,p.created_at,pl.code AS plan_code,pl.name AS plan_name FROM challenge_purchases p JOIN challenge_plans pl ON pl.id=p.plan_id WHERE p.user_id=$1 ORDER BY p.created_at DESC LIMIT 50",
    [userId]
  );
  return r.rows;
}

// ---------------------------------------------------------------- measurement & evaluation

interface MeasuredState {
  equity: Decimal;
  balance: Decimal;
  floatingPnl: Decimal;
  tradingDays: number;
  largestWinDay: Decimal;
  totalRealizedProfit: Decimal;
  pendingPayouts: Decimal;
  openPositions: number;
}

async function measure(prop: PropRow): Promise<MeasuredState> {
  const snapshot = await accountSnapshot(prop.trading_account_id);
  const daily = await pool.query(
    "SELECT COALESCE(MAX(day_pnl),0)::text AS largest, COALESCE(SUM(day_pnl),0)::text AS total FROM (SELECT closed_at::date AS d, SUM(realized_pnl) AS day_pnl FROM positions WHERE account_id=$1 AND status='closed' GROUP BY 1) x",
    [prop.trading_account_id]
  );
  const pending = await pool.query(
    "SELECT COALESCE(SUM(amount),0)::text AS total FROM payout_requests WHERE prop_account_id=$1 AND status='pending'",
    [prop.id]
  );
  const open = await pool.query("SELECT count(*)::int AS n FROM positions WHERE account_id=$1 AND status='open'", [prop.trading_account_id]);
  return {
    equity: D(snapshot.equity),
    balance: D(snapshot.balance),
    floatingPnl: D(snapshot.floatingPnl),
    tradingDays: prop.trading_days,
    largestWinDay: D(daily.rows[0].largest),
    totalRealizedProfit: D(daily.rows[0].total),
    pendingPayouts: D(pending.rows[0].total),
    openPositions: open.rows[0].n,
  };
}

function serializeReport(report: RiskReport) {
  return {
    equity: report.equity.toFixed(2),
    dayLoss: report.dayLoss.toFixed(2),
    dailyLossUsedPct: report.dailyLossUsedPct.toFixed(1),
    dayLocked: report.dayLocked,
    drawdown: report.drawdown.toFixed(2),
    drawdownFloor: report.drawdownFloor.toFixed(2),
    drawdownUsedPct: report.drawdownUsedPct.toFixed(1),
    profit: report.profit.toFixed(2),
    profitProgressPct: report.profitProgressPct.toFixed(1),
    consistencyPct: report.consistencyPct ? report.consistencyPct.toFixed(1) : null,
    consistencyOk: report.consistencyOk,
    tradingDays: report.tradingDays,
    tradingDaysMet: report.tradingDaysMet,
    breach: report.breach ? { type: report.breach.type, reason: report.breach.reason, amount: report.breach.amount.toFixed(2) } : null,
    passable: report.passable,
    warnings: report.warnings,
  };
}

export interface PropView {
  account: Record<string, unknown>;
  metrics: Record<string, unknown>;
}

async function viewFor(prop: PropRow): Promise<PropView> {
  const meta = await pool.query(
    "SELECT pl.code AS plan_code, pl.name AS plan_name, ta.leverage, ta.status AS trading_status FROM challenge_plans pl JOIN trading_accounts ta ON ta.id=$2 WHERE pl.id=$1",
    [prop.plan_id, prop.trading_account_id]
  );
  const measured = await measure(prop);
  const dayStart = D(prop.day_start_equity ?? prop.start_balance);
  const report = evaluateRisk(configFrom(prop), {
    equity: measured.equity,
    balance: measured.balance,
    dayStartEquity: isoDay(prop.day_date) === today() ? dayStart : measured.equity,
    highWaterEquity: Decimal.max(D(prop.high_water_equity ?? prop.start_balance), measured.equity),
    tradingDays: measured.tradingDays,
    largestWinDay: measured.largestWinDay,
    totalRealizedProfit: measured.totalRealizedProfit,
  });
  const availableProfit = Decimal.max(0, measured.balance.minus(D(prop.start_balance)).minus(measured.pendingPayouts));
  return {
    account: {
      id: prop.id,
      planId: prop.plan_id,
      planCode: meta.rows[0]?.plan_code ?? null,
      planName: meta.rows[0]?.plan_name ?? null,
      tradingAccountId: prop.trading_account_id,
      leverage: meta.rows[0]?.leverage ?? 100,
      phase: prop.phase,
      status: prop.status,
      accountSize: D(prop.account_size).toFixed(2),
      startBalance: D(prop.start_balance).toFixed(2),
      profitTarget: D(prop.profit_target).toFixed(2),
      maxDailyLoss: D(prop.max_daily_loss).toFixed(2),
      dailyLossType: prop.daily_loss_type,
      maxDrawdown: D(prop.max_drawdown).toFixed(2),
      drawdownType: prop.drawdown_type,
      minTradingDays: prop.min_trading_days,
      consistencyPct: prop.consistency_pct ? D(prop.consistency_pct).toFixed(1) : null,
      maxLots: D(prop.max_lots).toFixed(2),
      maxPositions: prop.max_positions,
      profitSplitPct: D(prop.profit_split_pct).toFixed(0),
      payoutFrequency: prop.payout_frequency,
      minPayout: D(prop.min_payout).toFixed(2),
      liveEligibilityPayouts: D(prop.live_eligibility_payouts).toFixed(2),
      payoutTotal: D(prop.payout_total).toFixed(2),
      breachReason: prop.breach_reason,
      passedAt: prop.passed_at,
      failedAt: prop.failed_at,
      liveEligibleAt: prop.live_eligible_at,
      createdAt: prop.created_at,
    },
    metrics: {
      balance: measured.balance.toFixed(2),
      equity: measured.equity.toFixed(2),
      floatingPnl: measured.floatingPnl.toFixed(2),
      openPositions: measured.openPositions,
      tradingDays: measured.tradingDays,
      availableProfit: availableProfit.toFixed(2),
      pendingPayouts: measured.pendingPayouts.toFixed(2),
      risk: serializeReport(report),
    },
  };
}

export async function listPropAccounts(userId: string) {
  const r = await pool.query("SELECT * FROM prop_accounts WHERE user_id=$1 ORDER BY created_at DESC LIMIT 50", [userId]);
  const views: PropView[] = [];
  for (const row of r.rows as PropRow[]) views.push(await viewFor(row));
  return views;
}

export async function getPropAccount(userId: string, propId: string): Promise<PropView> {
  const r = await pool.query("SELECT * FROM prop_accounts WHERE id=$1 AND user_id=$2", [propId, userId]);
  if (!r.rowCount) throw new Error("Funded account not found");
  return viewFor(r.rows[0] as PropRow);
}

async function insertEvent(propId: string, kind: string, severity: "info" | "warning" | "breach", details: Record<string, unknown>) {
  await pool.query("INSERT INTO risk_events(prop_account_id,kind,severity,details) VALUES($1,$2,$3,$4)", [propId, kind, severity, JSON.stringify(details)]);
}

async function warnOncePerDay(prop: PropRow, kind: string, severity: "warning" | "breach", details: Record<string, unknown>) {
  const existing = await pool.query(
    "SELECT 1 FROM risk_events WHERE prop_account_id=$1 AND kind=$2 AND created_at::date=current_date LIMIT 1",
    [prop.id, kind]
  );
  if (existing.rowCount) return;
  await insertEvent(prop.id, kind, severity, details);
}

async function closeAllPositions(prop: PropRow, reason: string) {
  const open = await pool.query("SELECT id FROM positions WHERE account_id=$1 AND status='open'", [prop.trading_account_id]);
  let closed = 0;
  for (const row of open.rows) {
    try {
      await closeDemoPosition(prop.user_id, prop.trading_account_id, row.id, reason);
      closed++;
    } catch (error) {
      console.error("Prop close failed", row.id, error instanceof Error ? error.message : error);
    }
  }
  return closed;
}

/**
 * Evaluate one prop account and apply any state transitions (day rollover, soft lock,
 * breach, evaluation pass). Safe to call frequently — the market poll loop calls it for
 * every active account.
 */
export async function evaluatePropAccount(propId: string, source = "poll"): Promise<{ report: RiskReport; transitions: string[] } | null> {
  const loaded = await pool.query("SELECT * FROM prop_accounts WHERE id=$1", [propId]);
  if (!loaded.rowCount) return null;
  let prop = loaded.rows[0] as PropRow;
  const transitions: string[] = [];

  const measured = await measure(prop);
  const cfg = configFrom(prop);

  // Day rollover: reset the daily baseline and unlock soft-locked days.
  if (prop.status === "active" && isoDay(prop.day_date) !== today()) {
    prop.day_date = today();
    prop.day_start_equity = measured.equity.toFixed(2);
    prop.day_locked = false;
    await pool.query("UPDATE prop_accounts SET day_date=$1, day_start_equity=$2, day_locked=false WHERE id=$3", [prop.day_date, prop.day_start_equity, prop.id]);
    transitions.push("day_rollover");
  }

  const highWater = Decimal.max(D(prop.high_water_equity ?? prop.start_balance), measured.equity);
  if (highWater.gt(D(prop.high_water_equity ?? "0"))) {
    await pool.query("UPDATE prop_accounts SET high_water_equity=$1 WHERE id=$2", [highWater.toFixed(2), prop.id]);
  }

  const report = evaluateRisk(cfg, {
    equity: measured.equity,
    balance: measured.balance,
    dayStartEquity: D(prop.day_start_equity ?? prop.start_balance),
    highWaterEquity: highWater,
    tradingDays: measured.tradingDays,
    largestWinDay: measured.largestWinDay,
    totalRealizedProfit: measured.totalRealizedProfit,
  });

  if (prop.status !== "active") return { report, transitions };

  // Soft daily-loss lock.
  if (report.dayLocked && !prop.day_locked) {
    await pool.query("UPDATE prop_accounts SET day_locked=true WHERE id=$1", [prop.id]);
    prop.day_locked = true;
    await insertEvent(prop.id, "daily_loss_lock", "warning", { dayLoss: report.dayLoss.toFixed(2), limit: D(prop.max_daily_loss).toFixed(2) });
    await notifyUser(prop.user_id, "Daily loss limit reached", `New orders are locked until the next trading day. Existing positions can still be closed. (${source})`);
    transitions.push("day_locked");
  }

  // Warnings at 70% of budgets (once per day each).
  if (report.dailyLossUsedPct.gte(70) && report.dailyLossUsedPct.lt(100)) {
    await warnOncePerDay(prop, "daily_loss_warning", "warning", { usedPct: report.dailyLossUsedPct.toFixed(1) });
  }
  if (report.drawdownUsedPct.gte(70) && report.drawdownUsedPct.lt(100)) {
    await warnOncePerDay(prop, "drawdown_warning", "warning", { usedPct: report.drawdownUsedPct.toFixed(1) });
  }

  // Breach: close everything and fail the account.
  if (report.breach) {
    const closed = await closeAllPositions(prop, "prop_breach");
    await pool.query("UPDATE prop_accounts SET status='breached',failed_at=now(),breach_reason=$1 WHERE id=$2", [report.breach.reason, prop.id]);
    await insertEvent(prop.id, report.breach.type === "daily_loss" ? "daily_loss_breach" : "drawdown_breach", "breach", { reason: report.breach.reason, amount: report.breach.amount.toFixed(2), closedPositions: closed });
    await notifyUser(prop.user_id, "Account breached", `${report.breach.reason}. ${closed} position(s) were closed automatically. You can start a new challenge at any time.`);
    transitions.push("breached");
    return { report, transitions };
  }

  // Evaluation passed: promote to a funded account with fresh funded terms.
  if (report.passable) {
    const closed = await closeAllPositions(prop, "evaluation_passed");
    const balanceRow = await pool.query("SELECT COALESCE(SUM(amount),0)::text AS balance FROM ledger_entries WHERE account_id=$1", [prop.trading_account_id]);
    const resetAmount = D(prop.account_size).minus(D(balanceRow.rows[0].balance));
    if (!resetAmount.isZero()) {
      await pool.query(
        "INSERT INTO ledger_entries(account_id,entry_type,amount,currency,reference_type,reference_id,idempotency_key,metadata) VALUES($1,'prop_funding_reset',$2,'USD','prop_account',$3,$4,$5)",
        [prop.trading_account_id, resetAmount.toFixed(2), prop.id, "prop_reset:" + prop.id + ":" + Date.now(), JSON.stringify({ reason: "evaluation_passed" })]
      );
    }
    await pool.query(
      "UPDATE prop_accounts SET phase='funded',status='active',passed_at=now(),start_balance=$1,high_water_equity=$1,day_start_equity=NULL,day_date=NULL,day_locked=false,profit_target=0,breach_reason=NULL WHERE id=$2",
      [prop.account_size, prop.id]
    );
    await insertEvent(prop.id, "evaluation_passed", "info", { closedPositions: closed, resetAmount: resetAmount.toFixed(2) });
    await notifyUser(prop.user_id, "Evaluation passed 🎉", `Your ${D(prop.account_size).toFixed(0)} account is now funded with a ${D(prop.profit_split_pct).toFixed(0)}% profit split. Payouts are available once you build profit above the account balance.`);
    transitions.push("passed");
  }

  return { report, transitions };
}

/** Evaluate every active account, and retry closing positions on breached accounts. */
export async function evaluateActivePropAccounts() {
  const active = await pool.query("SELECT id FROM prop_accounts WHERE status='active'");
  for (const row of active.rows) {
    try {
      await evaluatePropAccount(row.id);
    } catch (error) {
      console.error("Prop evaluation failed", row.id, error instanceof Error ? error.message : error);
    }
  }
  const breachedWithPositions = await pool.query(
    "SELECT p.id,p.user_id,p.trading_account_id FROM prop_accounts p WHERE p.status='breached' AND EXISTS (SELECT 1 FROM positions x WHERE x.account_id=p.trading_account_id AND x.status='open') LIMIT 10"
  );
  for (const row of breachedWithPositions.rows) {
    const open = await pool.query("SELECT id FROM positions WHERE account_id=$1 AND status='open'", [row.trading_account_id]);
    for (const pos of open.rows) {
      try {
        await closeDemoPosition(row.user_id, row.trading_account_id, pos.id, "prop_breach");
      } catch {
        /* retried next poll */
      }
    }
  }
}


/** Evaluate an account after a trading action and return a serialized report for the UI. */
export async function evaluateAndReport(tradingAccountId: string) {
  const result = await evaluateByTradingAccount(tradingAccountId);
  if (!result) return null;
  return { report: serializeReport(result.report), transitions: result.transitions };
}

export async function evaluateByTradingAccount(accountId: string) {
  const r = await pool.query("SELECT id FROM prop_accounts WHERE trading_account_id=$1 AND status='active'", [accountId]);
  if (!r.rowCount) return null;
  return evaluatePropAccount(r.rows[0].id, "order");
}

// ---------------------------------------------------------------- payouts

export async function requestPayout(userId: string, propId: string, amount: string, method: string) {
  const loaded = await pool.query("SELECT * FROM prop_accounts WHERE id=$1 AND user_id=$2", [propId, userId]);
  if (!loaded.rowCount) throw new Error("Funded account not found");
  const prop = loaded.rows[0] as PropRow;
  const measured = await measure(prop);
  const eligibility = evaluatePayout({
    phase: prop.phase,
    status: prop.status,
    balance: measured.balance,
    startBalance: prop.start_balance,
    pendingPayouts: measured.pendingPayouts,
    minPayout: prop.min_payout,
    amount,
  });
  if (!eligibility.ok) throw new Error(eligibility.error);
  const traderAmount = D(amount).mul(D(prop.profit_split_pct)).div(100);
  const r = await pool.query(
    "INSERT INTO payout_requests(user_id,prop_account_id,amount,trader_amount,currency,method,status) VALUES($1,$2,$3,$4,'USD',$5,'pending') RETURNING id,amount::text,trader_amount::text,currency,method,status,created_at",
    [userId, prop.id, D(amount).toFixed(2), traderAmount.toFixed(2), method]
  );
  await notifyUser(userId, "Payout requested", `Your payout request of $${D(amount).toFixed(2)} (you receive $${traderAmount.toFixed(2)} at ${D(prop.profit_split_pct).toFixed(0)}%) is under review.`);
  await pool.query("INSERT INTO audit_events(actor_id,action,resource_type,resource_id,metadata) VALUES($1,'prop.payout.requested','payout_request',$2,$3)", [
    userId, r.rows[0].id, JSON.stringify({ amount: D(amount).toFixed(2), propAccountId: prop.id }),
  ]);
  return r.rows[0];
}

export async function listPayouts(userId: string) {
  const r = await pool.query(
    "SELECT p.id,p.amount::text,p.trader_amount::text,p.currency,p.method,p.status,p.note,p.provider_ref,p.created_at,p.reviewed_at,pa.account_size::text FROM payout_requests p JOIN prop_accounts pa ON pa.id=p.prop_account_id WHERE p.user_id=$1 ORDER BY p.created_at DESC LIMIT 100",
    [userId]
  );
  return r.rows;
}

export async function reviewPayout(adminId: string, payoutId: string, decision: "approved" | "rejected", note?: string) {
  return transaction(async (c) => {
    const pr = await c.query("SELECT * FROM payout_requests WHERE id=$1 FOR UPDATE", [payoutId]);
    if (!pr.rowCount) throw new Error("Payout request not found");
    const payout = pr.rows[0];
    if (payout.status !== "pending") throw new Error(`Payout is already ${payout.status}`);
    const propRes = await c.query("SELECT * FROM prop_accounts WHERE id=$1 FOR UPDATE", [payout.prop_account_id]);
    const prop = propRes.rows[0] as PropRow;

    if (decision === "rejected") {
      await c.query("UPDATE payout_requests SET status='rejected',note=$1,reviewed_by=$2,reviewed_at=now() WHERE id=$3", [note || "Rejected during review", adminId, payoutId]);
      await c.query("INSERT INTO notifications(user_id,title,body) VALUES($1,$2,$3)", [payout.user_id, "Payout rejected", note || "Your payout request was rejected. Your account balance is unchanged."]);
      await c.query("INSERT INTO audit_events(actor_id,action,resource_type,resource_id,metadata) VALUES($1,'prop.payout.rejected','payout_request',$2,$3)", [
        adminId, payoutId, JSON.stringify({ note: note || null }),
      ]);
      return { id: payoutId, status: "rejected" };
    }

    // Approval re-validates available profit at decision time.
    const balanceRow = await c.query("SELECT COALESCE(SUM(amount),0)::text AS balance FROM ledger_entries WHERE account_id=$1", [prop.trading_account_id]);
    const others = await c.query("SELECT COALESCE(SUM(amount),0)::text AS total FROM payout_requests WHERE prop_account_id=$1 AND status='pending' AND id<>$2", [prop.id, payoutId]);
    const available = D(balanceRow.rows[0].balance).minus(D(prop.start_balance)).minus(D(others.rows[0].total));
    if (D(payout.amount).gt(available)) throw new Error(`Available profit changed ($${available.toFixed(2)}); approve a smaller amount or reject`);

    const newBalance = D(balanceRow.rows[0].balance).minus(D(payout.amount));
    await c.query(
      "INSERT INTO ledger_entries(account_id,entry_type,amount,currency,reference_type,reference_id,idempotency_key,metadata) VALUES($1,'payout',$2,'USD','payout_request',$3,$4,$5)",
      [prop.trading_account_id, D(payout.amount).negated().toFixed(2), payout.id, "payout:" + payout.id, JSON.stringify({ traderAmount: payout.trader_amount })]
    );
    const providerRef = "PAYOUT-" + crypto.randomBytes(5).toString("hex").toUpperCase();
    await c.query("UPDATE payout_requests SET status='paid',reviewed_by=$1,reviewed_at=now(),provider_ref=$2 WHERE id=$3", [adminId, providerRef, payoutId]);
    const newTotal = D(prop.payout_total).plus(D(payout.amount));
    const liveEligible = !prop.live_eligible_at && newTotal.gte(D(prop.live_eligibility_payouts));
    await c.query("UPDATE prop_accounts SET payout_total=$1, live_eligible_at=CASE WHEN $2 THEN now() ELSE live_eligible_at END WHERE id=$3", [
      newTotal.toFixed(2), liveEligible, prop.id,
    ]);
    // A payout is a capital withdrawal, not a trading loss: rebase the daily-loss
    // reference so it is not counted against the daily budget.
    await c.query(
      "UPDATE prop_accounts SET day_start_equity=(SELECT COALESCE(SUM(amount),0) FROM ledger_entries WHERE account_id=$1) WHERE id=$2",
      [prop.trading_account_id, prop.id]
    );
    await c.query("INSERT INTO notifications(user_id,title,body) VALUES($1,$2,$3)", [
      payout.user_id, "Payout paid",
      `$${D(payout.trader_amount).toFixed(2)} is on its way (reference ${providerRef}). Total payouts on this account: $${newTotal.toFixed(2)}.`,
    ]);
    if (liveEligible) {
      await c.query("INSERT INTO notifications(user_id,title,body) VALUES($1,$2,$3)", [
        payout.user_id, "Live-funds eligibility unlocked",
        `Your cumulative payouts reached $${newTotal.toFixed(2)}. The team will contact you about the live-funds programme.`,
      ]);
      await c.query("INSERT INTO risk_events(prop_account_id,kind,severity,details) VALUES($1,'live_eligible','info',$2)", [prop.id, JSON.stringify({ payoutTotal: newTotal.toFixed(2) })]);
    }
    await c.query("INSERT INTO audit_events(actor_id,action,resource_type,resource_id,metadata) VALUES($1,'prop.payout.paid','payout_request',$2,$3)", [
      adminId, payoutId, JSON.stringify({ amount: payout.amount, traderAmount: payout.trader_amount, providerRef }),
    ]);
    return { id: payoutId, status: "paid", providerRef, traderAmount: payout.trader_amount, balanceAfter: newBalance.toFixed(2) };
  });
}

export async function listPayoutsForAdmin(status?: string) {
  const r = await pool.query(
    `SELECT p.id,p.amount::text,p.trader_amount::text,p.currency,p.method,p.status,p.note,p.provider_ref,p.created_at,p.reviewed_at,u.email,u.display_name,pa.account_size::text,pl.name AS plan_name
     FROM payout_requests p JOIN users u ON u.id=p.user_id JOIN prop_accounts pa ON pa.id=p.prop_account_id JOIN challenge_plans pl ON pl.id=pa.plan_id
     WHERE ($1='' OR p.status=$1) ORDER BY CASE WHEN p.status='pending' THEN 0 ELSE 1 END, p.created_at DESC LIMIT 200`,
    [status || ""]
  );
  return r.rows;
}

// ---------------------------------------------------------------- analytics & journal

export async function getAnalytics(userId: string, propId: string) {
  const loaded = await pool.query("SELECT * FROM prop_accounts WHERE id=$1 AND user_id=$2", [propId, userId]);
  if (!loaded.rowCount) throw new Error("Funded account not found");
  const prop = loaded.rows[0] as PropRow;
  const ledger = await pool.query(
    "SELECT amount::float8 AS amount, created_at FROM ledger_entries WHERE account_id=$1 ORDER BY created_at",
    [prop.trading_account_id]
  );
  let cumulative = 0;
  const equityCurve: { t: number; equity: number }[] = [];
  for (const row of ledger.rows) {
    cumulative += row.amount;
    equityCurve.push({ t: new Date(row.created_at).getTime(), equity: Number(cumulative.toFixed(2)) });
  }
  const snapshot = await accountSnapshot(prop.trading_account_id);
  equityCurve.push({ t: Date.now(), equity: Number(snapshot.equity) });

  const closed = await pool.query(
    "SELECT realized_pnl::float8 AS pnl, closed_at, instrument, side, quantity::text FROM positions WHERE account_id=$1 AND status='closed' ORDER BY closed_at",
    [prop.trading_account_id]
  );
  const byDay = new Map<string, { pnl: number; trades: number }>();
  let grossWin = 0, grossLoss = 0, wins = 0, losses = 0, best = 0, worst = 0;
  for (const row of closed.rows) {
    const day = new Date(row.closed_at).toISOString().slice(0, 10);
    const entry = byDay.get(day) || { pnl: 0, trades: 0 };
    entry.pnl += row.pnl;
    entry.trades += 1;
    byDay.set(day, entry);
    if (row.pnl > 0) { wins++; grossWin += row.pnl; } else { losses++; grossLoss += Math.abs(row.pnl); }
    best = Math.max(best, row.pnl);
    worst = Math.min(worst, row.pnl);
  }
  const dailyPnl = [...byDay.entries()].map(([date, v]) => ({ date, pnl: Number(v.pnl.toFixed(2)), trades: v.trades }));
  let peak = equityCurve.length ? equityCurve[0].equity : 0;
  let maxDrawdown = 0;
  for (const point of equityCurve) {
    peak = Math.max(peak, point.equity);
    maxDrawdown = Math.max(maxDrawdown, peak - point.equity);
  }
  const totalRealized = closed.rows.reduce((s: number, r: any) => s + r.pnl, 0);
  const largestDay = dailyPnl.reduce((m, d) => Math.max(m, d.pnl), 0);
  return {
    propAccountId: prop.id,
    equityCurve,
    dailyPnl,
    stats: {
      trades: closed.rows.length,
      wins,
      losses,
      winRate: closed.rows.length ? Number(((wins / closed.rows.length) * 100).toFixed(1)) : 0,
      grossWin: Number(grossWin.toFixed(2)),
      grossLoss: Number(grossLoss.toFixed(2)),
      profitFactor: grossLoss > 0 ? Number((grossWin / grossLoss).toFixed(2)) : grossWin > 0 ? null : 0,
      bestTrade: Number(best.toFixed(2)),
      worstTrade: Number(worst.toFixed(2)),
      totalRealized: Number(totalRealized.toFixed(2)),
      maxDrawdown: Number(maxDrawdown.toFixed(2)),
      largestWinDay: Number(largestDay.toFixed(2)),
      consistencyPct: totalRealized > 0 ? Number(((largestDay / totalRealized) * 100).toFixed(1)) : null,
    },
  };
}

export async function listJournal(userId: string) {
  const r = await pool.query(
    "SELECT j.id,j.title,j.body,j.tags,j.position_id,j.created_at,j.updated_at,a.account_type,pa.plan_id FROM journal_entries j LEFT JOIN trading_accounts a ON a.id=j.account_id LEFT JOIN prop_accounts pa ON pa.trading_account_id=a.id WHERE j.user_id=$1 ORDER BY j.created_at DESC LIMIT 200",
    [userId]
  );
  return r.rows;
}

export async function createJournal(userId: string, input: { title: string; body: string; accountId?: string | null; positionId?: string | null; tags?: string[] }) {
  if (input.accountId) {
    const own = await pool.query("SELECT 1 FROM trading_accounts WHERE id=$1 AND user_id=$2", [input.accountId, userId]);
    if (!own.rowCount) throw new Error("Trading account not found");
  }
  const r = await pool.query(
    "INSERT INTO journal_entries(user_id,account_id,position_id,title,body,tags) VALUES($1,$2,$3,$4,$5,$6) RETURNING id,title,body,tags,created_at",
    [userId, input.accountId || null, input.positionId || null, input.title, input.body || "", input.tags || []]
  );
  return r.rows[0];
}

export async function updateJournal(userId: string, id: string, input: { title?: string; body?: string; tags?: string[] }) {
  const r = await pool.query(
    "UPDATE journal_entries SET title=COALESCE($1,title), body=COALESCE($2,body), tags=COALESCE($3,tags), updated_at=now() WHERE id=$4 AND user_id=$5 RETURNING id,title,body,tags,created_at,updated_at",
    [input.title ?? null, input.body ?? null, input.tags ?? null, id, userId]
  );
  if (!r.rowCount) throw new Error("Journal entry not found");
  return r.rows[0];
}

export async function deleteJournal(userId: string, id: string) {
  const r = await pool.query("DELETE FROM journal_entries WHERE id=$1 AND user_id=$2 RETURNING id", [id, userId]);
  if (!r.rowCount) throw new Error("Journal entry not found");
  return { ok: true };
}

// ---------------------------------------------------------------- admin

export async function listPropAccountsForAdmin(filters: { status?: string; phase?: string; search?: string }) {
  const r = await pool.query(
    `SELECT p.*, u.email, u.display_name, pl.name AS plan_name, pl.code AS plan_code, ta.leverage
     FROM prop_accounts p JOIN users u ON u.id=p.user_id JOIN challenge_plans pl ON pl.id=p.plan_id JOIN trading_accounts ta ON ta.id=p.trading_account_id
     WHERE ($1='' OR p.status=$1) AND ($2='' OR p.phase=$2) AND ($3='' OR u.email ILIKE $4)
     ORDER BY CASE WHEN p.status='active' THEN 0 ELSE 1 END, p.created_at DESC LIMIT 200`,
    [filters.status || "", filters.phase || "", filters.search || "", "%" + (filters.search || "") + "%"]
  );
  const out = [];
  for (const row of r.rows) {
    const snapshot = await accountSnapshot(row.trading_account_id);
    out.push({
      ...row,
      equity: snapshot.equity,
      balance: snapshot.balance,
      floatingPnl: snapshot.floatingPnl,
    });
  }
  return out;
}

export async function adminPropAction(adminId: string, propId: string, action: string) {
  const loaded = await pool.query("SELECT * FROM prop_accounts WHERE id=$1", [propId]);
  if (!loaded.rowCount) throw new Error("Funded account not found");
  const prop = loaded.rows[0] as PropRow;
  if (action === "evaluate") {
    const result = await evaluatePropAccount(prop.id, "admin");
    return { ok: true, report: result ? serializeReport(result.report) : null, transitions: result?.transitions ?? [] };
  }
  if (action === "pass") {
    const closed = await closeAllPositions(prop, "admin_passed");
    const balanceRow = await pool.query("SELECT COALESCE(SUM(amount),0)::text AS balance FROM ledger_entries WHERE account_id=$1", [prop.trading_account_id]);
    const resetAmount = D(prop.account_size).minus(D(balanceRow.rows[0].balance));
    if (!resetAmount.isZero()) {
      await pool.query(
        "INSERT INTO ledger_entries(account_id,entry_type,amount,currency,reference_type,reference_id,idempotency_key,metadata) VALUES($1,'prop_funding_reset',$2,'USD','prop_account',$3,$4,$5)",
        [prop.trading_account_id, resetAmount.toFixed(2), prop.id, "prop_reset_admin:" + prop.id + ":" + Date.now(), JSON.stringify({ reason: "admin_pass" })]
      );
    }
    await pool.query(
      "UPDATE prop_accounts SET phase='funded',status='active',passed_at=now(),start_balance=$1,high_water_equity=$1,day_start_equity=NULL,day_date=NULL,day_locked=false,profit_target=0,breach_reason=NULL WHERE id=$2",
      [prop.account_size, prop.id]
    );
    await insertEvent(prop.id, "evaluation_passed", "info", { by: "admin", closedPositions: closed });
    await notifyUser(prop.user_id, "Evaluation passed", "Your account has been promoted to funded status by the team.");
    await pool.query("INSERT INTO audit_events(actor_id,action,resource_type,resource_id,metadata) VALUES($1,'admin.prop.pass','prop_account',$2,'{}')", [adminId, prop.id]);
    return { ok: true };
  }
  if (action === "fail") {
    const closed = await closeAllPositions(prop, "admin_failed");
    await pool.query("UPDATE prop_accounts SET status='failed',failed_at=now(),breach_reason='Failed by administrator review' WHERE id=$1", [prop.id]);
    await insertEvent(prop.id, "admin_failed", "breach", { closedPositions: closed });
    await notifyUser(prop.user_id, "Account failed", "Your challenge was failed during review. You can start a new challenge at any time.");
    await pool.query("INSERT INTO audit_events(actor_id,action,resource_type,resource_id,metadata) VALUES($1,'admin.prop.fail','prop_account',$2,'{}')", [adminId, prop.id]);
    return { ok: true };
  }
  if (action === "reset") {
    await closeAllPositions(prop, "admin_reset");
    const balanceRow = await pool.query("SELECT COALESCE(SUM(amount),0)::text AS balance FROM ledger_entries WHERE account_id=$1", [prop.trading_account_id]);
    const resetAmount = D(prop.account_size).minus(D(balanceRow.rows[0].balance));
    if (!resetAmount.isZero()) {
      await pool.query(
        "INSERT INTO ledger_entries(account_id,entry_type,amount,currency,reference_type,reference_id,idempotency_key,metadata) VALUES($1,'prop_reset',$2,'USD','prop_account',$3,$4,$5)",
        [prop.trading_account_id, resetAmount.toFixed(2), prop.id, "prop_reset:" + prop.id + ":" + Date.now(), JSON.stringify({ reason: "admin_reset" })]
      );
    }
    await pool.query(
      "UPDATE prop_accounts SET phase=$1,status='active',start_balance=$2,high_water_equity=$2,day_start_equity=NULL,day_date=NULL,day_locked=false,breach_reason=NULL,profit_target=$3,failed_at=NULL,passed_at=NULL WHERE id=$4",
      [prop.phase === "funded" ? "funded" : "evaluation", prop.account_size, prop.phase === "funded" ? 0 : prop.profit_target, prop.id]
    );
    await insertEvent(prop.id, "admin_reset", "info", {});
    await pool.query("INSERT INTO audit_events(actor_id,action,resource_type,resource_id,metadata) VALUES($1,'admin.prop.reset','prop_account',$2,'{}')", [adminId, prop.id]);
    return { ok: true };
  }
  throw new Error("Unknown action");
}

export async function propAdminOverview() {
  const [accounts, payouts, purchases, events] = await Promise.all([
    pool.query("SELECT phase,status,count(*)::int AS count FROM prop_accounts GROUP BY phase,status"),
    pool.query("SELECT count(*) FILTER (WHERE status='pending')::int AS pending, COALESCE(SUM(trader_amount) FILTER (WHERE status='paid'),0)::text AS paid_trader, COALESCE(SUM(amount) FILTER (WHERE status='paid'),0)::text AS paid_gross FROM payout_requests"),
    pool.query("SELECT count(*) FILTER (WHERE status='paid')::int AS paid, COALESCE(SUM(amount) FILTER (WHERE status='paid'),0)::text AS revenue FROM challenge_purchases"),
    pool.query("SELECT kind,count(*)::int AS count FROM risk_events WHERE created_at > now() - interval '7 days' GROUP BY kind ORDER BY count DESC"),
  ]);
  return {
    accounts: accounts.rows,
    payouts: payouts.rows[0],
    purchases: purchases.rows[0],
    recentRiskEvents: events.rows,
  };
}
