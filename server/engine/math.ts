import { Decimal } from "decimal.js";
Decimal.set({precision:32,rounding:Decimal.ROUND_HALF_UP});
export const D=(v:Decimal.Value)=>new Decimal(v);
export function unrealizedPnl(side:"buy"|"sell",entry:Decimal.Value,mark:Decimal.Value,quantity:Decimal.Value,contractSize:Decimal.Value){
 const delta=side==="buy"?D(mark).minus(entry):D(entry).minus(mark);
 return delta.mul(quantity).mul(contractSize);
}
export function requiredMargin(notional:Decimal.Value,leverage:number){if(!Number.isInteger(leverage)||leverage<1)throw new Error("Invalid leverage");return D(notional).div(leverage);}
export function equity(balance:Decimal.Value,unrealized:Decimal.Value){return D(balance).plus(unrealized);}
export function marginLevel(equityValue:Decimal.Value,usedMargin:Decimal.Value){return D(usedMargin).lte(0)?new Decimal(0):D(equityValue).div(usedMargin).mul(100);}
