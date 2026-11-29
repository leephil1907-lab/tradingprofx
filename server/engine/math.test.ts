import test from "node:test";
import assert from "node:assert/strict";
import { D, marginLevel, requiredMargin, unrealizedPnl } from "./math.js";
test("calculates long and short P&L without floating point arithmetic",()=>{assert.equal(unrealizedPnl("buy","1.10000","1.10100","1","100000").toFixed(2),"100.00");assert.equal(unrealizedPnl("sell","1.10000","1.09900","1","100000").toFixed(2),"100.00");});
test("calculates leverage margin",()=>assert.equal(requiredMargin("100000",100).toFixed(2),"1000.00"));
test("calculates margin level",()=>assert.equal(marginLevel("1500","1000").toFixed(2),"150.00"));
test("decimal values avoid binary rounding",()=>assert.equal(D("0.1").plus("0.2").toString(),"0.3"));
