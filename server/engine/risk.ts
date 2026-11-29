import { Decimal } from "decimal.js";
import { D } from "./math.js";

/**
 * Pure risk-rule evaluation for funded-programme accounts.
 *
 * This module contains NO database access: it takes a plan configuration snapshot and a
 * measured account state, and returns a verdict. The browser never decides whether an
 * account has passed or failed — the backend runs these rules on every order placement,
 * on every position change and on the market poll loop.
 */

export type Phase = "evaluation" | "funded";
export type DailyLossType = "soft" | "hard";
export type DrawdownType = "static" | "trailing";

export interface RiskConfig {
  phase: Phase;
  accountSize: Decimal.Value;
  startBalance: Decimal.Value;
  profitTarget: Decimal.Value;
  maxDailyLoss: Decimal.Value;
  dailyLossType: DailyLossType;
  maxDrawdown: Decimal.Value;
  drawdownType: DrawdownType;
  minTradingDays: number;
  consistencyPct: Decimal.Value | null;
}

export interface RiskState {
  equity: Decimal.Value;
  balance: Decimal.Value;
  dayStartEquity: Decimal.Value;
  highWaterEquity: Decimal.Value;
  tradingDays: number;
  largestWinDay: Decimal.Value;
  totalRealizedProfit: Decimal.Value;
}

export interface RiskBreach {
  type: "daily_loss" | "drawdown";
  reason: string;
  amount: Decimal;
}

export interface RiskReport {
  equity: Decimal;
  dayLoss: Decimal;
  dailyLossUsedPct: Decimal;
  dayLocked: boolean;
  drawdown: Decimal;
  drawdownFloor: Decimal;
  drawdownUsedPct: Decimal;
  profit: Decimal;
  profitProgressPct: Decimal;
  consistencyPct: Decimal | null;
  consistencyOk: boolean;
  tradingDays: number;
  tradingDaysMet: boolean;
  breach: RiskBreach | null;
  passable: boolean;
  warnings: string[];
}

/** Evaluate the plan rules against the current measured state. Pure function. */
export function evaluateRisk(cfg: RiskConfig, state: RiskState): RiskReport {
  const equity = D(state.equity);
  const startBalance = D(cfg.startBalance);
  const maxDailyLoss = D(cfg.maxDailyLoss);
  const maxDrawdown = D(cfg.maxDrawdown);
  const profitTarget = D(cfg.profitTarget);
  const warnings: string[] = [];

  // ---- daily loss (measured from the day's starting equity) ------------------
  const dayStart = D(state.dayStartEquity);
  const dayLoss = Decimal.max(0, dayStart.minus(equity));
  const dailyLossUsedPct = maxDailyLoss.gt(0) ? dayLoss.div(maxDailyLoss).mul(100) : new Decimal(0);
  const dayLocked = cfg.dailyLossType === "soft" && maxDailyLoss.gt(0) && dayLoss.gte(maxDailyLoss);
  const dailyBreach = cfg.dailyLossType === "hard" && maxDailyLoss.gt(0) && dayLoss.gte(maxDailyLoss);
  if (dailyLossUsedPct.gte(70) && dailyLossUsedPct.lt(100)) warnings.push(`Daily loss ${dailyLossUsedPct.toFixed(0)}% of limit used`);
  if (dayLocked) warnings.push("Daily loss limit reached — new orders are locked until the next trading day");

  // ---- drawdown (static floor or trailing high-water floor) -----------------
  const highWater = Decimal.max(D(state.highWaterEquity), equity, startBalance);
  const drawdownFloor = cfg.drawdownType === "trailing" ? highWater.minus(maxDrawdown) : startBalance.minus(maxDrawdown);
  const drawdown = cfg.drawdownType === "trailing" ? Decimal.max(0, highWater.minus(equity)) : Decimal.max(0, startBalance.minus(equity));
  const drawdownUsedPct = maxDrawdown.gt(0) ? drawdown.div(maxDrawdown).mul(100) : new Decimal(0);
  const drawdownBreach = maxDrawdown.gt(0) && equity.lte(drawdownFloor);
  if (drawdownUsedPct.gte(70) && drawdownUsedPct.lt(100)) warnings.push(`Max drawdown ${drawdownUsedPct.toFixed(0)}% of limit used`);

  // ---- profit target & consistency ------------------------------------------
  const profit = equity.minus(startBalance);
  const profitProgressPct = profitTarget.gt(0) ? Decimal.max(0, profit).div(profitTarget).mul(100) : new Decimal(0);
  const totalProfit = D(state.totalRealizedProfit);
  let consistencyPct: Decimal | null = null;
  let consistencyOk = true;
  if (cfg.consistencyPct !== null && D(cfg.consistencyPct).gt(0)) {
    if (totalProfit.gt(0)) {
      consistencyPct = Decimal.max(0, D(state.largestWinDay)).div(totalProfit).mul(100);
      consistencyOk = consistencyPct.lte(D(cfg.consistencyPct));
      if (!consistencyOk) warnings.push(`Consistency rule: largest winning day is ${consistencyPct.toFixed(1)}% of total profit (limit ${D(cfg.consistencyPct).toFixed(0)}%)`);
    }
  }
  const tradingDaysMet = state.tradingDays >= cfg.minTradingDays;

  // ---- verdict ---------------------------------------------------------------
  let breach: RiskBreach | null = null;
  if (dailyBreach) {
    breach = { type: "daily_loss", reason: `Daily loss limit of ${maxDailyLoss.toFixed(2)} exceeded`, amount: dayLoss };
  } else if (drawdownBreach) {
    breach = { type: "drawdown", reason: `Maximum ${cfg.drawdownType} drawdown of ${maxDrawdown.toFixed(2)} exceeded`, amount: drawdown };
  }
  const passable =
    cfg.phase === "evaluation" &&
    !breach &&
    profitTarget.gt(0) &&
    profit.gte(profitTarget) &&
    tradingDaysMet &&
    consistencyOk;

  return {
    equity,
    dayLoss,
    dailyLossUsedPct,
    dayLocked,
    drawdown,
    drawdownFloor,
    drawdownUsedPct,
    profit,
    profitProgressPct,
    consistencyPct,
    consistencyOk,
    tradingDays: state.tradingDays,
    tradingDaysMet,
    breach,
    passable,
    warnings,
  };
}

/** Validate a payout request against funded-account rules. Pure function. */
export function evaluatePayout(input: {
  phase: Phase;
  status: string;
  balance: Decimal.Value;
  startBalance: Decimal.Value;
  pendingPayouts: Decimal.Value;
  minPayout: Decimal.Value;
  amount: Decimal.Value;
}): { ok: boolean; error?: string; available: Decimal } {
  const available = Decimal.max(0, D(input.balance).minus(input.startBalance).minus(input.pendingPayouts));
  if (input.phase !== "funded") return { ok: false, error: "Payouts are available on funded accounts only", available };
  if (input.status !== "active") return { ok: false, error: `Account is ${input.status}; payouts are disabled`, available };
  const amount = D(input.amount);
  if (!amount.isFinite() || amount.lte(0)) return { ok: false, error: "Amount must be greater than zero", available };
  if (amount.lt(D(input.minPayout))) return { ok: false, error: `Minimum payout for this plan is $${D(input.minPayout).toFixed(2)}`, available };
  if (amount.gt(available)) return { ok: false, error: `Amount exceeds available profit ($${available.toFixed(2)})`, available };
  return { ok: true, available };
}
