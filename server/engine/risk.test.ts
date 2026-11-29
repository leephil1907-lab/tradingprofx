import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluateRisk, evaluatePayout, type RiskConfig, type RiskState } from "./risk.js";

const baseCfg: RiskConfig = {
  phase: "evaluation",
  accountSize: 10000,
  startBalance: 10000,
  profitTarget: 1000,
  maxDailyLoss: 300,
  dailyLossType: "soft",
  maxDrawdown: 500,
  drawdownType: "static",
  minTradingDays: 0,
  consistencyPct: null,
};

function state(overrides: Partial<RiskState> = {}): RiskState {
  return {
    equity: 10000,
    balance: 10000,
    dayStartEquity: 10000,
    highWaterEquity: 10000,
    tradingDays: 1,
    largestWinDay: 0,
    totalRealizedProfit: 0,
    ...overrides,
  };
}

test("daily loss under a soft limit locks the day without breaching", () => {
  const report = evaluateRisk(baseCfg, state({ equity: 9700 }));
  assert.equal(report.dayLocked, true);
  assert.equal(report.breach, null);
  assert.equal(report.passable, false);
  assert.ok(report.dailyLossUsedPct.gte(99));
});

test("daily loss over a hard limit breaches the account", () => {
  const cfg: RiskConfig = { ...baseCfg, dailyLossType: "hard" };
  const report = evaluateRisk(cfg, state({ equity: 9699 }));
  assert.ok(report.breach);
  assert.equal(report.breach?.type, "daily_loss");
});

test("static drawdown breaches at the floor", () => {
  const report = evaluateRisk(baseCfg, state({ equity: 9500, dayStartEquity: 9500 }));
  assert.ok(report.breach);
  assert.equal(report.breach?.type, "drawdown");
  assert.equal(report.drawdownFloor.toFixed(2), "9500.00");
});

test("trailing drawdown follows the high-water equity", () => {
  const cfg: RiskConfig = { ...baseCfg, drawdownType: "trailing", maxDrawdown: 500 };
  const report = evaluateRisk(cfg, state({ equity: 10300, highWaterEquity: 10800 }));
  assert.ok(report.breach, "equity 10300 is below trailing floor 10300? floor = 10800-500 = 10300 -> breach at equality");
  assert.equal(report.drawdownFloor.toFixed(2), "10300.00");
  const safe = evaluateRisk(cfg, state({ equity: 10301, highWaterEquity: 10800 }));
  assert.equal(safe.breach, null);
});

test("evaluation passes only with target met, days met and consistency respected", () => {
  const passing = evaluateRisk(baseCfg, state({ equity: 11000, totalRealizedProfit: 1000, largestWinDay: 800 }));
  assert.equal(passing.passable, true);
  const notEnough = evaluateRisk(baseCfg, state({ equity: 10999, totalRealizedProfit: 999, largestWinDay: 500 }));
  assert.equal(notEnough.passable, false);
  const daysRequired = evaluateRisk({ ...baseCfg, minTradingDays: 3 }, state({ equity: 11000, tradingDays: 2, totalRealizedProfit: 1000, largestWinDay: 500 }));
  assert.equal(daysRequired.passable, false);
  const consistencyCfg: RiskConfig = { ...baseCfg, consistencyPct: 40 };
  const inconsistent = evaluateRisk(consistencyCfg, state({ equity: 11000, totalRealizedProfit: 1000, largestWinDay: 700 }));
  assert.equal(inconsistent.passable, false);
  assert.equal(inconsistent.consistencyOk, false);
  const consistent = evaluateRisk(consistencyCfg, state({ equity: 11000, totalRealizedProfit: 1000, largestWinDay: 350 }));
  assert.equal(consistent.passable, true);
});

test("funded accounts never 'pass' again", () => {
  const report = evaluateRisk({ ...baseCfg, phase: "funded" }, state({ equity: 20000, totalRealizedProfit: 10000 }));
  assert.equal(report.passable, false);
});

test("warnings fire at 70% of the daily-loss and drawdown budgets", () => {
  const report = evaluateRisk(baseCfg, state({ equity: 9780, dayStartEquity: 10000, highWaterEquity: 10000 }));
  assert.ok(report.warnings.some((w) => w.includes("Daily loss")));
  const dd = evaluateRisk(baseCfg, state({ equity: 9650, dayStartEquity: 9700 }));
  assert.ok(dd.warnings.some((w) => w.includes("drawdown")));
});

test("payout eligibility: funded only, minimums and available profit", () => {
  const funded = { phase: "funded" as const, status: "active", balance: 12000, startBalance: 10000, pendingPayouts: 0, minPayout: 200 };
  assert.equal(evaluatePayout({ ...funded, amount: 500 }).ok, true);
  assert.equal(evaluatePayout({ ...funded, amount: 100 }).error, "Minimum payout for this plan is $200.00");
  assert.equal(evaluatePayout({ ...funded, amount: 5000 }).error, "Amount exceeds available profit ($2000.00)");
  assert.equal(evaluatePayout({ ...funded, pendingPayouts: 1800, amount: 500 }).error, "Amount exceeds available profit ($200.00)");
  assert.equal(evaluatePayout({ ...funded, phase: "evaluation" as const, amount: 500 }).ok, false);
  assert.equal(evaluatePayout({ ...funded, status: "breached", amount: 500 }).ok, false);
});
