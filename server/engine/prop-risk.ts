import { Decimal } from "decimal.js";
import { pool, transaction } from "../db.js";
import { accountSnapshot, closeDemoPosition, notifyUser } from "./trading.js";
import { recordAudit } from "../auth.js";

type PropDecisionInput = {
  equity: string;
  initialBalance: string;
  dailyStartEquity: string;
  dailyLossPct: string;
  maxLossPct: string;
  profitTargetPct: string;
  tradingDays: number;
  minTradingDays: number;
  expired: boolean;
};

export function decidePropEvaluation(input: PropDecisionInput): { status: "active" | "passed" | "failed"; reason: string | null } {
  const equity = new Decimal(input.equity);
  const initial = new Decimal(input.initialBalance);
  const dailyStart = new Decimal(input.dailyStartEquity);
  if (input.expired) return { status: "failed", reason: "Maximum evaluation duration exceeded" };
  const maxLossFloor = initial.mul(new Decimal(1).minus(new Decimal(input.maxLossPct).div(100)));
  if (equity.lte(maxLossFloor)) return { status: "failed", reason: "Maximum static drawdown breached" };
  const dailyLossLimit = initial.mul(new Decimal(input.dailyLossPct).div(100));
  if (dailyStart.minus(equity).gte(dailyLossLimit)) return { status: "failed", reason: "Daily loss limit breached" };
  const target = initial.mul(new Decimal(1).plus(new Decimal(input.profitTargetPct).div(100)));
  if (equity.gte(target) && input.tradingDays >= input.minTradingDays) return { status: "passed", reason: null };
  return { status: "active", reason: null };
}

/**
 * Evaluates simulated prop accounts from ledger balance + floating P/L.
 * Daily equity baseline rolls at the database's UTC date boundary using the
 * last observed equity from the preceding market-data cycle.
 */
export async function evaluatePropAccounts() {
  const evaluations = await pool.query(
    `SELECT e.id,e.user_id,e.account_id,e.initial_balance::text,e.rules_snapshot,e.start_at,e.end_at,
            s.daily_start_date,s.daily_start_equity::text,s.last_equity::text
     FROM prop_evaluations e
     LEFT JOIN prop_risk_state s ON s.evaluation_id=e.id
     WHERE e.status='active' AND e.account_id IS NOT NULL
     ORDER BY e.created_at ASC LIMIT 500`
  );

  for (const evaluation of evaluations.rows) {
    try {
      const snapshot = await accountSnapshot(evaluation.account_id);
      const hasUnpricedPosition = snapshot.positions.some((position: any) =>
        !position.bid || !position.ask || !position.execution_ready || !position.received_at ||
        Date.now() - new Date(position.received_at).getTime() > 120_000
      );
      // Never evaluate or pass an account using missing/stale marks.
      if (hasUnpricedPosition) continue;
      const equity = new Decimal(snapshot.equity);
      const initial = new Decimal(evaluation.initial_balance);
      const rules = evaluation.rules_snapshot as Record<string, string | number>;
      const today = await pool.query("SELECT CURRENT_DATE::text AS day");
      const currentDay = today.rows[0].day as string;
      let dailyStart = evaluation.daily_start_equity ? new Decimal(evaluation.daily_start_equity) : initial;
      if (evaluation.daily_start_date && String(evaluation.daily_start_date).slice(0, 10) !== currentDay) {
        dailyStart = evaluation.last_equity ? new Decimal(evaluation.last_equity) : equity;
      }

      const days = await pool.query(
        "SELECT COUNT(DISTINCT opened_at::date)::int AS count FROM positions WHERE account_id=$1 AND opened_at >= $2",
        [evaluation.account_id, evaluation.start_at]
      );
      const decision = decidePropEvaluation({
        equity: equity.toFixed(8),
        initialBalance: initial.toFixed(8),
        dailyStartEquity: dailyStart.toFixed(8),
        dailyLossPct: String(rules.dailyLossPct ?? "5"),
        maxLossPct: String(rules.maxLossPct ?? "10"),
        profitTargetPct: String(rules.profitTargetPct ?? "8"),
        tradingDays: Number(days.rows[0].count || 0),
        minTradingDays: Number(rules.minTradingDays ?? 5),
        expired: Boolean(evaluation.end_at && new Date(evaluation.end_at).getTime() <= Date.now()),
      });

      await pool.query(
        `INSERT INTO prop_risk_state(evaluation_id,daily_start_date,daily_start_equity,last_equity,last_checked_at)
         VALUES($1,$2,$3,$4,now())
         ON CONFLICT(evaluation_id) DO UPDATE SET daily_start_date=EXCLUDED.daily_start_date,
           daily_start_equity=EXCLUDED.daily_start_equity,last_equity=EXCLUDED.last_equity,last_checked_at=now()`,
        [evaluation.id, currentDay, dailyStart.toFixed(8), equity.toFixed(8)]
      );

      if (decision.status === "active") continue;
      const changed = await transaction(async (client) => {
        const locked = await client.query("SELECT status FROM prop_evaluations WHERE id=$1 FOR UPDATE", [evaluation.id]);
        if (!locked.rowCount || locked.rows[0].status !== "active") return false;
        await client.query(
          "UPDATE prop_evaluations SET status=$1,failure_reason=$2,passed_at=CASE WHEN $1='passed' THEN now() ELSE passed_at END,failed_at=CASE WHEN $1='failed' THEN now() ELSE failed_at END,updated_at=now() WHERE id=$3",
          [decision.status, decision.reason, evaluation.id]
        );
        await client.query("UPDATE trading_accounts SET status='suspended' WHERE id=$1", [evaluation.account_id]);
        await client.query(
          "INSERT INTO audit_events(actor_id,action,resource_type,resource_id,metadata) VALUES($1,$2,'prop_evaluation',$3,$4)",
          [null, decision.status === "passed" ? "prop.evaluation.passed" : "prop.evaluation.failed", evaluation.id, JSON.stringify({ equity: equity.toFixed(2), reason: decision.reason, tradingDays: days.rows[0].count })]
        );
        return true;
      });
      if (!changed) continue;

      // Freeze the account first, then attempt to close every open position at
      // the latest executable quote. An unavailable quote never re-enables trading.
      for (const position of snapshot.positions) {
        try { await closeDemoPosition(evaluation.user_id, evaluation.account_id, position.id, decision.status === "passed" ? "prop_target_reached" : "prop_rule_breach"); }
        catch (error) { console.error("Prop risk close failed", position.id, error instanceof Error ? error.message : error); }
      }
      await notifyUser(
        evaluation.user_id,
        decision.status === "passed" ? "Evaluation target reached" : "Evaluation failed",
        decision.status === "passed"
          ? "Your simulated evaluation has met its profit target and minimum trading-day requirement. The account is locked pending administrator review."
          : `Your simulated evaluation has failed: ${decision.reason}. The account is locked.`
      );
      await recordAudit(null, "prop.risk.decision", "prop_evaluation", evaluation.id, { status: decision.status, reason: decision.reason, equity: equity.toFixed(2) });
    } catch (error) {
      console.error("Prop risk evaluation failed", evaluation.id, error instanceof Error ? error.message : error);
    }
  }
}
