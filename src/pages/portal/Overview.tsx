import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Activity, ArrowRight, CandlestickChart, CreditCard, FlaskConical, LifeBuoy, Wallet } from "lucide-react";
import { Badge, Button, EmptyState, Spinner, statusTone } from "../../components/UI";
import { StatCard } from "../Marketing";
import { useAccounts, useAccountSummary } from "../../hooks/useAccount";
import { get, post, type LedgerEntry, type Order } from "../../api";
import { fmtDateTime, fmtMoney, fmtNum, fmtSigned, pnlClass, positionPnl, timeAgo } from "../../lib/format";
import { toast } from "../../lib/store";

export default function OverviewPage() {
  const { selected, accounts } = useAccounts();
  const { summary, refresh } = useAccountSummary(selected?.id);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [pendingOrders, setPendingOrders] = useState<Order[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (!selected) return;
    get<LedgerEntry[]>(`/v1/accounts/${selected.id}/ledger`).then((l) => setLedger(l.slice(0, 7))).catch(() => setLedger([]));
    get<Order[]>(`/v1/accounts/${selected.id}/orders?status=pending`).then(setPendingOrders).catch(() => setPendingOrders([]));
  }, [selected, summary?.balance]);

  const closePosition = async (id: string) => {
    if (!selected) return;
    setBusy(id);
    try {
      const res = await post<{ realizedPnl: string }>(`/v1/positions/${id}/close`, { accountId: selected.id });
      toast("success", "Position closed", `Realized P&L ${fmtSigned(res.realizedPnl)}`);
      await refresh();
    } catch (e) {
      toast("error", "Close rejected", e instanceof Error ? e.message : undefined);
    } finally {
      setBusy(null);
    }
  };

  const floating = summary ? Number(summary.floatingPnl) : 0;
  return (
    <div>
      <div className="page-head">
        <div>
          <div className="eyebrow">OVERVIEW</div>
          <h1>Market overview</h1>
          <p>
            {selected ? (
              <>Account <b>{selected.account_type === "demo" ? "Demo" : "Live"}</b> · leverage 1:{selected.leverage} · status {selected.status}</>
            ) : (
              "Loading account…"
            )}
          </p>
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          <Link to="/app/terminal"><Button><CandlestickChart size={14} /> Open terminal</Button></Link>
          <Link to="/app/funding"><Button variant="outline"><CreditCard size={14} /> Funding</Button></Link>
        </div>
      </div>

      {!selected && !accounts.length ? (
        <EmptyState title="No trading account" body="Create your first account to start." action={<Link to="/app/funding"><Button size="sm">Create account</Button></Link>} />
      ) : null}

      {!summary && selected ? <Spinner /> : null}

      {summary ? (
        <>
          <section className="stat-grid">
            <StatCard label="Account balance" value={<>{fmtNum(summary.balance)} <small>{summary.account.currency}</small></>} foot="Ledger-derived balance" icon={<Wallet size={16} />} />
            <StatCard label="Equity" value={fmtNum(summary.equity)} foot="Balance + floating P&L" icon={<Activity size={16} />} />
            <StatCard label="Floating P&L" value={fmtSigned(floating)} tone={floating > 0 ? "pos" : floating < 0 ? "neg" : undefined} foot={`${summary.positions.length} open position${summary.positions.length === 1 ? "" : "s"}`} icon={<CandlestickChart size={16} />} />
            <StatCard label="Free margin" value={fmtNum(summary.freeMargin)} foot={summary.marginLevel ? `Margin level ${Number(summary.marginLevel).toFixed(0)}%` : "No margin used"} icon={<CreditCard size={16} />} />
          </section>

          <section className="panel positions-panel">
            <div className="panel-heading">
              <div><h2>Open positions</h2><p>Marked to the latest bid/ask from the market feed</p></div>
              <Link to="/app/terminal" className="subtle-btn" style={{ textDecoration: "none" }}>Trade more</Link>
            </div>
            {summary.positions.length === 0 ? (
              <EmptyState icon={<CandlestickChart size={20} />} title="No open positions" body="Place a demo order from the terminal — fills are saved to PostgreSQL." />
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr><th>Instrument</th><th>Side</th><th className="num">Qty</th><th className="num">Entry</th><th className="num">Mark</th><th className="num">Stop</th><th className="num">Target</th><th className="num">P&L</th><th></th></tr>
                  </thead>
                  <tbody>
                    {summary.positions.map((p) => {
                      const pnl = positionPnl(p);
                      return (
                        <tr key={p.id}>
                          <td><b>{p.instrument}</b></td>
                          <td><Badge tone={p.side === "buy" ? "green" : "red"}>{p.side}</Badge></td>
                          <td className="num">{p.quantity}</td>
                          <td className="num">{fmtNum(p.entry_price, 5)}</td>
                          <td className="num">{fmtNum(p.side === "buy" ? p.bid : p.ask, 5)}</td>
                          <td className="num">{p.stop_loss ? fmtNum(p.stop_loss, 5) : "—"}</td>
                          <td className="num">{p.take_profit ? fmtNum(p.take_profit, 5) : "—"}</td>
                          <td className={`num ${pnlClass(pnl)}`}>{fmtSigned(pnl)}</td>
                          <td><Button size="sm" variant="outline" busy={busy === p.id} onClick={() => closePosition(p.id)}>Close</Button></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <div className="grid-2">
            <section className="panel">
              <div className="panel-heading">
                <div><h2>Pending orders</h2><p>Limit and stop orders waiting for their trigger</p></div>
                <Link to="/app/orders" className="subtle-btn" style={{ textDecoration: "none" }}>Manage</Link>
              </div>
              {pendingOrders.length === 0 ? (
                <EmptyState title="No pending orders" body="Orders placed away from the market appear here until they fill or are cancelled." />
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead><tr><th>Instrument</th><th>Type</th><th>Side</th><th className="num">Qty</th><th className="num">Trigger</th></tr></thead>
                    <tbody>
                      {pendingOrders.slice(0, 6).map((o) => (
                        <tr key={o.id}>
                          <td><b>{o.instrument}</b></td>
                          <td><Badge tone="blue">{o.order_type}</Badge></td>
                          <td><Badge tone={o.side === "buy" ? "green" : "red"}>{o.side}</Badge></td>
                          <td className="num">{o.quantity}</td>
                          <td className="num">{fmtNum(o.requested_price, 5)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="panel">
              <div className="panel-heading">
                <div><h2>Recent ledger activity</h2><p>Every balance change is an immutable posting</p></div>
              </div>
              {ledger.length === 0 ? (
                <EmptyState title="No ledger activity" body="Deposits, realized P&L and funding events appear here." />
              ) : (
                <div style={{ display: "grid", gap: 2 }}>
                  {ledger.map((entry) => (
                    <div key={entry.id} className="kv" style={{ padding: "9px 0", borderBottom: "1px solid #1c2630" }}>
                      <span style={{ display: "grid", gap: 3 }}>
                        <b style={{ color: "#c9d3da", textTransform: "capitalize" }}>{entry.entry_type.replace(/_/g, " ")}</b>
                        <small style={{ fontSize: 9, color: "#6d7b86" }}>{fmtDateTime(entry.created_at)}</small>
                      </span>
                      <b className={pnlClass(entry.amount)}>{fmtSigned(entry.amount)}</b>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          <section className="panel" style={{ marginTop: 16 }}>
            <div className="panel-heading">
              <div><h2>Quick actions</h2><p>Everything is one click away</p></div>
            </div>
            <div className="grid-4" style={{ marginTop: 14 }}>
              {[
                { icon: CandlestickChart, label: "Trade now", to: "/app/terminal" },
                { icon: FlaskConical, label: "Run a backtest", to: "/app/backtests" },
                { icon: CreditCard, label: "Deposits & payouts", to: "/app/funding" },
                { icon: LifeBuoy, label: "Get support", to: "/app/support" },
              ].map((a) => (
                <Link key={a.label} to={a.to} className="feature-card" style={{ textDecoration: "none", display: "flex", gap: 12, alignItems: "center", padding: 16 }}>
                  <span className="feature-icon" style={{ width: 34, height: 34 }}><a.icon size={16} /></span>
                  <span style={{ fontSize: 12, fontWeight: 600, color: "#dbe3e9" }}>{a.label}</span>
                  <ArrowRight size={13} style={{ marginLeft: "auto", color: "#7d8b96" }} />
                </Link>
              ))}
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}
