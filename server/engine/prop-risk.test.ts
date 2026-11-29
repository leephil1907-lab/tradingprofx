import test from "node:test";
import assert from "node:assert/strict";
import { decidePropEvaluation } from "./prop-risk.js";

const base = {
  initialBalance: "10000",
  dailyStartEquity: "10000",
  dailyLossPct: "5",
  maxLossPct: "10",
  profitTargetPct: "8",
  tradingDays: 5,
  minTradingDays: 5,
  expired: false,
};

test("keeps an evaluation active below its target", () => {
  assert.deepEqual(decidePropEvaluation({ ...base, equity: "10400" }), { status: "active", reason: null });
});

test("fails on the daily loss threshold", () => {
  assert.deepEqual(decidePropEvaluation({ ...base, equity: "9500" }), { status: "failed", reason: "Daily loss limit breached" });
});

test("fails on the static maximum drawdown threshold", () => {
  assert.deepEqual(decidePropEvaluation({ ...base, equity: "9000", dailyStartEquity: "9400" }), { status: "failed", reason: "Maximum static drawdown breached" });
});

test("passes only after target and minimum trading days", () => {
  assert.deepEqual(decidePropEvaluation({ ...base, equity: "10800" }), { status: "passed", reason: null });
  assert.deepEqual(decidePropEvaluation({ ...base, equity: "10800", tradingDays: 4 }), { status: "active", reason: null });
});

test("fails an expired evaluation before checking the target", () => {
  assert.deepEqual(decidePropEvaluation({ ...base, equity: "12000", expired: true }), { status: "failed", reason: "Maximum evaluation duration exceeded" });
});
