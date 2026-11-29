import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { BookOpen, History as HistoryIcon, X } from "lucide-react";
import { Badge, Button, EmptyState, Spinner, Tabs, statusTone } from "../../components/UI";
import { useAccounts } from "../../hooks/useAccount";
import { get, post, type LedgerEntry, type Order, type Position } from "../../api";
import { fmtDateTime, fmtNum, fmtSigned, pnlClass } from "../../lib/format";
import { toast } from "../../lib/store";

const ORDER_TABS = [
  { id: "pending", label: "Pending" },
  { id: "filled", label: "Filled" },
  { id: "cancelled", label: "Cancelled" },
  { id: "rejected", label: "Rejected" },
  { id: "all", label: "All" },
];

export function OrdersPage() {
  const { selected } = useAccounts();
  const [tab, setTab] = useState("pending");
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    if (!selected) return;
    setLoading(true);
    try {
      const qs = tab === "all" ? "" : `?status=${tab}`;
      setOrders(await get<Order[]>(`/v1/accounts/${selected.id}/orders${qs}`));
    } catch {
      setOrders([]);
    } finally {
      setLoading(false);
    }
  }, [selected, tab]);
  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 15000);
    return () => clearInterval(t);
  }, [load]);

  const cancel = async (id: string) => {
    if (!selected) return;
    try {
      await post(`/v1/orders/${id}/cancel`, { accountId: selected.id });
      toast("info", "Order cancelled", "The pending order was removed.");
      void load();
    } catch (e) {
      toast("error", "Cancel failed", e instanceof Error ? e.message : undefined);
    }
  };

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="eyebrow">ORDER MANAGEMENT</div>
          <h1>Orders</h1>
          <p>Every order you place, from pending triggers to fills, cancellations and rejections.</p>
        </div>
        <Link to="/app/terminal"><Button><BookOpen size={14} /> New order</Button></Link>
      </div>
      <div className="panel">
        <Tabs active={tab} onChange={setTab} tabs={ORDER_TABS} />
        {loading ? <Spinner /> : orders.length === 0 ? (
          <EmptyState icon={<BookOpen size={20} />} title={`No ${tab === "all" ? "" : tab} orders`} body="Orders appear here the moment they are placed." />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr><th>Placed</th><th>Instrument</th><th>Type</th><th>Side</th><th className="num">Qty</th><th className="num">Requested</th><th className="num">Fill</th><th className="num">Stop / Target</th><th>Status</th><th></th></tr>
              </thead>
              <tbody>
                {orders.map((o) => (
                  <tr key={o.id}>
                    <td style={{ color: "#7d8b96" }}>{fmtDateTime(o.created_at)}</td>
                    <td><b>{o.instrument}</b></td>
                    <td><Badge tone="blue">{o.order_type}</Badge></td>
                    <td><Badge tone={o.side === "buy" ? "green" : "red"}>{o.side}</Badge></td>
                    <td className="num">{o.quantity}</td>
                    <td className="num">{o.requested_price ? fmtNum(o.requested_price, 5) : "market"}</td>
                    <td className="num">{o.fill_price ? fmtNum(o.fill_price, 5) : "—"}</td>
                    <td className="num">{o.stop_loss ? fmtNum(o.stop_loss, 5) : "—"} / {o.take_profit ? fmtNum(o.take_profit, 5) : "—"}</td>
                    <td><Badge tone={statusTone(o.status)}>{o.status}</Badge></td>
                    <td>{o.status === "pending" ? <Button size="sm" variant="outline" onClick={() => cancel(o.id)}><X size={12} /> Cancel</Button> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export function HistoryPage() {
  const { selected } = useAccounts();
  const [tab, setTab] = useState("trades");
  const [trades, setTrades] = useState<Position[]>([]);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!selected) return;
    setLoading(true);
    Promise.all([
      get<Position[]>(`/v1/accounts/${selected.id}/history`).catch(() => []),
      get<LedgerEntry[]>(`/v1/accounts/${selected.id}/ledger`).catch(() => []),
    ]).then(([t, l]) => {
      setTrades(t);
      setLedger(l);
      setLoading(false);
    });
  }, [selected]);

  const totalPnl = trades.reduce((s, t) => s + Number(t.realized_pnl), 0);
  const wins = trades.filter((t) => Number(t.realized_pnl) > 0).length;

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="eyebrow">ACCOUNT STATEMENT</div>
          <h1>History &amp; ledger</h1>
          <p>Closed trades and the immutable ledger that backs your balance.</p>
        </div>
      </div>
      <div className="grid-4" style={{ marginBottom: 16 }}>
        <article className="stat-card"><div className="stat-top"><span>Closed trades</span></div><div className="stat-value">{trades.length}</div></article>
        <article className="stat-card"><div className="stat-top"><span>Win rate</span></div><div className="stat-value">{trades.length ? `${((wins / trades.length) * 100).toFixed(0)}%` : "—"}</div></article>
        <article className="stat-card"><div className="stat-top"><span>Realized P&L</span></div><div className={`stat-value ${pnlClass(totalPnl)}`}>{fmtSigned(totalPnl)}</div></article>
        <article className="stat-card"><div className="stat-top"><span>Ledger postings</span></div><div className="stat-value">{ledger.length}</div></article>
      </div>
      <div className="panel">
        <Tabs
          active={tab}
          onChange={setTab}
          tabs={[
            { id: "trades", label: "Closed trades" },
            { id: "ledger", label: "Ledger postings" },
          ]}
        />
        {loading ? <Spinner /> : tab === "trades" ? (
          trades.length === 0 ? (
            <EmptyState icon={<HistoryIcon size={20} />} title="No closed trades yet" body="Close a position and it will appear here with realized P&L." />
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>Closed</th><th>Instrument</th><th>Side</th><th className="num">Qty</th><th className="num">Entry</th><th className="num">Exit</th><th>Reason</th><th className="num">Realized P&L</th></tr></thead>
                <tbody>
                  {trades.map((t) => (
                    <tr key={t.id}>
                      <td style={{ color: "#7d8b96" }}>{fmtDateTime(t.closed_at)}</td>
                      <td><b>{t.instrument}</b></td>
                      <td><Badge tone={t.side === "buy" ? "green" : "red"}>{t.side}</Badge></td>
                      <td className="num">{t.quantity}</td>
                      <td className="num">{fmtNum(t.entry_price, 5)}</td>
                      <td className="num">{fmtNum(t.closed_price, 5)}</td>
                      <td><Badge tone={t.close_reason === "protective" ? "amber" : "muted"}>{(t.close_reason || "manual").replace(/_/g, " ")}</Badge></td>
                      <td className={`num ${pnlClass(t.realized_pnl)}`}>{fmtSigned(t.realized_pnl)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : ledger.length === 0 ? (
          <EmptyState title="No ledger postings" body="Deposits, P&L and funding events are posted here." />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Posted</th><th>Type</th><th>Reference</th><th>Metadata</th><th className="num">Amount</th></tr></thead>
              <tbody>
                {ledger.map((l) => (
                  <tr key={l.id}>
                    <td style={{ color: "#7d8b96" }}>{fmtDateTime(l.created_at)}</td>
                    <td><b style={{ textTransform: "capitalize" }}>{l.entry_type.replace(/_/g, " ")}</b></td>
                    <td><span className="mono" style={{ color: "#7d8b96" }}>{l.reference_type}{l.reference_id ? ` · ${String(l.reference_id).slice(0, 8)}…` : ""}</span></td>
                    <td><span className="mono" style={{ color: "#6d7b86" }}>{JSON.stringify(l.metadata).slice(0, 60)}</span></td>
                    <td className={`num ${pnlClass(l.amount)}`}>{fmtSigned(l.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
