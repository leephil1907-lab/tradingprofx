import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Ban, CandlestickChart, PencilLine, Search, X } from "lucide-react";
import { Badge, Button, EmptyState, Field, Input, Modal, Select, Tabs, cls } from "../../components/UI";
import MarketChart from "../../components/MarketChart";
import { useMarketData } from "../../hooks/useMarketData";
import { useAccountSummary, useAccounts } from "../../hooks/useAccount";
import { get, post, patch, type InstrumentMeta, type Order, type Position } from "../../api";
import { execLabel, fmtNum, fmtSigned, pnlClass, positionPnl } from "../../lib/format";
import { toast } from "../../lib/store";

const TIMEFRAMES = ["1m", "5m", "15m", "1h", "4h", "1d"];

function pipSize(precision: number) {
  return precision >= 3 ? Math.pow(10, -(precision - 1)) : Math.pow(10, -precision);
}

export default function TerminalPage() {
  const [params, setParams] = useSearchParams();
  const { quotes, status, connected } = useMarketData();
  const { selected } = useAccounts();
  const { summary, refresh } = useAccountSummary(selected?.id, 4000);
  const [instruments, setInstruments] = useState<InstrumentMeta[]>([]);
  const [symbol, setSymbol] = useState(params.get("symbol") || "EURUSD");
  const [timeframe, setTimeframe] = useState("1h");
  const [search, setSearch] = useState("");
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [orderType, setOrderType] = useState<"market" | "limit" | "stop">("market");
  const [quantity, setQuantity] = useState("0.10");
  const [requestedPrice, setRequestedPrice] = useState("");
  const [stopLoss, setStopLoss] = useState("");
  const [takeProfit, setTakeProfit] = useState("");
  const [busy, setBusy] = useState(false);
  const [bottomTab, setBottomTab] = useState("positions");
  const [orders, setOrders] = useState<Order[]>([]);
  const [modify, setModify] = useState<Position | null>(null);
  const [modifySl, setModifySl] = useState("");
  const [modifyTp, setModifyTp] = useState("");

  useEffect(() => {
    get<InstrumentMeta[]>("/v1/market/instruments").then(setInstruments).catch(() => setInstruments([]));
  }, []);

  const loadOrders = () => {
    if (!selected) return;
    get<Order[]>(`/v1/accounts/${selected.id}/orders?status=pending`).then(setOrders).catch(() => setOrders([]));
  };
  useEffect(() => {
    loadOrders();
    const t = setInterval(loadOrders, 10000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id]);

  useEffect(() => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set("symbol", symbol);
      return next;
    }, { replace: true });
  }, [symbol, setParams]);

  const meta = instruments.find((i) => i.symbol === symbol);
  const quote = quotes.find((q) => q.symbol === symbol);
  const filtered = quotes.filter((q) => (q.symbol + q.name).toLowerCase().includes(search.toLowerCase()));
  const exec = execLabel(quote?.execution_source, quote?.provider);

  const estimates = useMemo(() => {
    const qty = Number(quantity) || 0;
    const price = orderType === "market" ? Number(quote?.[side === "buy" ? "ask" : "bid"] ?? 0) : Number(requestedPrice) || 0;
    const contract = Number(meta?.contract_size || 100000);
    const notional = qty * contract * price;
    const margin = notional / (selected?.leverage || 100);
    const pip = meta ? pipSize(meta.price_precision) : 0.0001;
    const pipValue = qty * contract * pip;
    return { notional, margin, pipValue, price };
  }, [quantity, orderType, requestedPrice, quote, side, meta, selected?.leverage]);

  const submitOrder = async () => {
    if (!selected || !quote) {
      toast("error", "Cannot place order", "Select an account and wait for a fresh quote.");
      return;
    }
    setBusy(true);
    try {
      const body: Record<string, unknown> = { accountId: selected.id, symbol, side, quantity, orderType };
      if (orderType !== "market") body.requestedPrice = requestedPrice;
      if (stopLoss) body.stopLoss = stopLoss;
      if (takeProfit) body.takeProfit = takeProfit;
      const res = await post<{ order: Order; position?: Position; execution: string }>("/v1/orders", body, { "Idempotency-Key": crypto.randomUUID() });
      toast(
        "success",
        res.execution === "paper" ? "Order filled" : "Pending order placed",
        res.execution === "paper"
          ? `${side === "buy" ? "Bought" : "Sold"} ${quantity} ${symbol} at ${fmtNum(res.order.fill_price, 5)}.`
          : `${orderType} ${side} ${quantity} ${symbol} @ ${fmtNum(res.order.requested_price, 5)} — waiting for trigger.`
      );
      setStopLoss("");
      setTakeProfit("");
      await refresh();
      loadOrders();
    } catch (e) {
      toast("error", "Order rejected", e instanceof Error ? e.message : undefined);
    } finally {
      setBusy(false);
    }
  };

  const closePosition = async (id: string) => {
    if (!selected) return;
    setBusy(true);
    try {
      const res = await post<{ realizedPnl: string }>(`/v1/positions/${id}/close`, { accountId: selected.id });
      toast("success", "Position closed", `Realized P&L ${fmtSigned(res.realizedPnl)}`);
      await refresh();
    } catch (e) {
      toast("error", "Close rejected", e instanceof Error ? e.message : undefined);
    } finally {
      setBusy(false);
    }
  };

  const cancelOrder = async (id: string) => {
    if (!selected) return;
    try {
      await post(`/v1/orders/${id}/cancel`, { accountId: selected.id });
      toast("info", "Order cancelled", "The pending order was removed.");
      loadOrders();
    } catch (e) {
      toast("error", "Cancel failed", e instanceof Error ? e.message : undefined);
    }
  };

  const saveModify = async () => {
    if (!selected || !modify) return;
    setBusy(true);
    try {
      await patch(`/v1/positions/${modify.id}`, { accountId: selected.id, stopLoss: modifySl || null, takeProfit: modifyTp || null });
      toast("success", "Position updated", "Stop-loss and take-profit saved.");
      setModify(null);
      await refresh();
    } catch (e) {
      toast("error", "Update rejected", e instanceof Error ? e.message : undefined);
    } finally {
      setBusy(false);
    }
  };

  const marketClosed = !quote?.execution_ready;

  return (
    <div>
      <div className="page-head" style={{ marginBottom: 16 }}>
        <div>
          <div className="eyebrow">TRADING TERMINAL</div>
          <h1>{symbol} <span style={{ fontSize: 13, color: "#81909c", fontWeight: 500 }}>{quote?.name}</span></h1>
          <p>
            {quote ? (
              <>
                Bid <b style={{ color: "#e4ebf0" }}>{fmtNum(quote.bid, 5)}</b> · Ask <b style={{ color: "#e4ebf0" }}>{fmtNum(quote.ask, 5)}</b> · Spread{" "}
                <b style={{ color: "#e4ebf0" }}>{fmtNum((Number(quote.ask) - Number(quote.bid)) / (meta ? pipSize(meta.price_precision) : 0.0001), 1)} pips</b>
              </>
            ) : "Waiting for quote…"}
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <Badge tone={exec.tone === "badge-green" ? "green" : exec.tone === "badge-blue" ? "blue" : "red"}>{exec.label}</Badge>
          <Badge tone={connected ? (status?.fallbackActive ? "blue" : "green") : "red"}>{connected ? quote?.provider : "offline"}</Badge>
        </div>
      </div>

      <div className="terminal-grid">
        {/* watchlist */}
        <div className="side-panel">
          <div className="side-panel-head">
            <h2>Market watch</h2>
            <span style={{ fontSize: 9, color: "#6d7b86" }}>{quotes.length} instruments</span>
          </div>
          <div style={{ padding: 12 }}>
            <div className="market-search" style={{ margin: 0 }}>
              <Search size={14} />
              <input placeholder="Search instruments" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
          </div>
          <div className="watch-scroll">
            {filtered.map((q) => (
              <button key={q.symbol} className={cls("market-row", symbol === q.symbol && "selected")} style={{ gridTemplateColumns: "1.4fr 1fr .7fr" }} onClick={() => setSymbol(q.symbol)}>
                <span className="instrument"><b>{q.symbol}</b><small>{q.name}</small></span>
                <strong style={{ fontVariantNumeric: "tabular-nums" }}>{fmtNum(q.last, q.symbol === "BTCUSD" ? 2 : 5)}</strong>
                <span className="quote-provider" style={{ textAlign: "right" }}>{q.provider}</span>
              </button>
            ))}
            {filtered.length === 0 ? <EmptyState title="No instruments" body="The feed is still starting." /> : null}
          </div>
        </div>

        {/* chart + bottom tables */}
        <div style={{ display: "grid", gap: 12, minWidth: 0 }}>
          <div className="panel" style={{ padding: 16 }}>
            <div className="chart-toolbar" style={{ marginTop: 0 }}>
              <div className="timeframes">
                {TIMEFRAMES.map((t) => (
                  <button key={t} className={timeframe === t ? "chosen" : ""} onClick={() => setTimeframe(t)}>{t}</button>
                ))}
              </div>
              <span style={{ fontSize: 9, color: "#6d7b86" }}>History from {quote?.provider || "provider"} · paper execution</span>
            </div>
            <MarketChart symbol={symbol} interval={timeframe} height={330} />
          </div>

          <div className="side-panel">
            <div style={{ padding: "0 12px" }}>
              <Tabs
                active={bottomTab}
                onChange={setBottomTab}
                tabs={[
                  { id: "positions", label: `Open positions (${summary?.positions.length ?? 0})` },
                  { id: "orders", label: `Pending orders (${orders.length})` },
                ]}
              />
            </div>
            {bottomTab === "positions" ? (
              <div className="table-wrap">
                {(summary?.positions.length ?? 0) === 0 ? (
                  <EmptyState icon={<CandlestickChart size={20} />} title="No open positions" body="Place an order from the ticket on the right." />
                ) : (
                  <table className="data-table">
                    <thead><tr><th>Instrument</th><th>Side</th><th className="num">Qty</th><th className="num">Entry</th><th className="num">Mark</th><th className="num">Stop</th><th className="num">Target</th><th className="num">P&L</th><th></th></tr></thead>
                    <tbody>
                      {summary!.positions.map((p) => {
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
                            <td style={{ display: "flex", gap: 6 }}>
                              <Button size="sm" variant="outline" onClick={() => { setModify(p); setModifySl(p.stop_loss || ""); setModifyTp(p.take_profit || ""); }}><PencilLine size={12} /></Button>
                              <Button size="sm" variant="danger" busy={busy} onClick={() => closePosition(p.id)}>Close</Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            ) : (
              <div className="table-wrap">
                {orders.length === 0 ? (
                  <EmptyState icon={<Ban size={20} />} title="No pending orders" body="Limit and stop orders waiting for their trigger appear here." />
                ) : (
                  <table className="data-table">
                    <thead><tr><th>Placed</th><th>Instrument</th><th>Type</th><th>Side</th><th className="num">Qty</th><th className="num">Trigger</th><th className="num">Stop</th><th className="num">Target</th><th></th></tr></thead>
                    <tbody>
                      {orders.map((o) => (
                        <tr key={o.id}>
                          <td style={{ color: "#7d8b96" }}>{new Date(o.created_at).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</td>
                          <td><b>{o.instrument}</b></td>
                          <td><Badge tone="blue">{o.order_type}</Badge></td>
                          <td><Badge tone={o.side === "buy" ? "green" : "red"}>{o.side}</Badge></td>
                          <td className="num">{o.quantity}</td>
                          <td className="num">{fmtNum(o.requested_price, 5)}</td>
                          <td className="num">{o.stop_loss ? fmtNum(o.stop_loss, 5) : "—"}</td>
                          <td className="num">{o.take_profit ? fmtNum(o.take_profit, 5) : "—"}</td>
                          <td><Button size="sm" variant="outline" onClick={() => cancelOrder(o.id)}><X size={12} /> Cancel</Button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </div>
        </div>

        {/* order ticket */}
        <div className="side-panel">
          <div className="side-panel-head">
            <h2>Order ticket</h2>
            <Badge tone="amber">paper</Badge>
          </div>
          <div className="side-panel-body form-stack">
            <div style={{ display: "flex", gap: 8 }}>
              <button className={cls("buy-tab", side === "buy" && "selected")} onClick={() => setSide("buy")}>
                Buy <small>{fmtNum(quote?.ask, 5)}</small>
              </button>
              <button className={cls("sell-tab", side === "sell" && "selected")} onClick={() => setSide("sell")}>
                Sell <small>{fmtNum(quote?.bid, 5)}</small>
              </button>
            </div>

            {marketClosed ? <div className="notice warn">No executable bid/ask right now — the order ticket is disabled until a fresh quote arrives.</div> : null}

            <div className="order-grid">
              <Field label="Order type">
                <Select value={orderType} onChange={(e) => setOrderType(e.target.value as typeof orderType)}>
                  <option value="market">Market</option>
                  <option value="limit">Limit</option>
                  <option value="stop">Stop</option>
                </Select>
              </Field>
              <Field label="Quantity (lots)">
                <Input value={quantity} inputMode="decimal" onChange={(e) => setQuantity(e.target.value)} />
              </Field>
            </div>

            {orderType !== "market" ? (
              <Field label={`${orderType === "limit" ? "Limit" : "Stop"} price`} hint={orderType === "limit" ? (side === "buy" ? "below the ask" : "above the bid") : (side === "buy" ? "above the ask" : "below the bid")}>
                <Input value={requestedPrice} inputMode="decimal" placeholder={fmtNum(quote?.[side === "buy" ? "ask" : "bid"], 5)} onChange={(e) => setRequestedPrice(e.target.value)} />
              </Field>
            ) : null}

            <div className="order-grid">
              <Field label="Stop loss (optional)"><Input value={stopLoss} inputMode="decimal" placeholder="—" onChange={(e) => setStopLoss(e.target.value)} /></Field>
              <Field label="Take profit (optional)"><Input value={takeProfit} inputMode="decimal" placeholder="—" onChange={(e) => setTakeProfit(e.target.value)} /></Field>
            </div>

            <div style={{ background: "#0c1319", border: "1px solid #1d2832", borderRadius: 9, padding: 12 }}>
              <div className="kv"><span>Notional value</span><b>{fmtNum(estimates.notional, 2)}</b></div>
              <div className="kv"><span>Margin required</span><b>{fmtNum(estimates.margin, 2)}</b></div>
              <div className="kv"><span>Pip value</span><b>{fmtNum(estimates.pipValue, 2)}</b></div>
              <div className="kv total"><span>Free margin</span><b>{summary ? fmtNum(summary.freeMargin, 2) : "—"}</b></div>
            </div>

            <Button block busy={busy} disabled={!selected || !quote || marketClosed || !(Number(quantity) > 0)} onClick={submitOrder}>
              {orderType === "market" ? `Place ${side} order at market` : `Place ${orderType} ${side} order`}
            </Button>
            <div style={{ fontSize: 9, color: "#6d7b86", lineHeight: 1.6 }}>
              Fills use fresh quotes (&lt;60s) from the active provider. Margin is validated against your ledger balance before every fill.
            </div>
          </div>
        </div>
      </div>

      <Modal open={!!modify} onClose={() => setModify(null)} title={`Modify ${modify?.instrument} position`}>
        <div className="form-stack">
          <div className="notice">
            {modify ? <>Current position: <b>{modify.side.toUpperCase()} {modify.quantity}</b> @ {fmtNum(modify.entry_price, 5)}. Mark: <b>{fmtNum(modify.side === "buy" ? modify.bid : modify.ask, 5)}</b>.</> : null}
          </div>
          <Field label="Stop loss" hint={modify?.side === "buy" ? "below the mark" : "above the mark"}><Input value={modifySl} onChange={(e) => setModifySl(e.target.value)} placeholder="None" /></Field>
          <Field label="Take profit" hint={modify?.side === "buy" ? "above the mark" : "below the mark"}><Input value={modifyTp} onChange={(e) => setModifyTp(e.target.value)} placeholder="None" /></Field>
          <div style={{ display: "flex", gap: 10 }}>
            <Button busy={busy} onClick={saveModify}>Save changes</Button>
            <Button variant="outline" onClick={() => setModify(null)}>Cancel</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
