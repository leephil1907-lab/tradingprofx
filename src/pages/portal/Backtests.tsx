import { useCallback, useEffect, useMemo, useState } from "react";
import { FlaskConical, Play } from "lucide-react";
import { Badge, Button, EmptyState, Field, Input, Select, Spinner, statusTone } from "../../components/UI";
import { get, post, type BacktestRun, type InstrumentMeta } from "../../api";
import { fmtDate, fmtDateTime, fmtNum } from "../../lib/format";
import { toast } from "../../lib/store";

const TF = ["1m", "5m", "15m", "1h", "4h", "1d"];

function defaultRange() {
  const to = new Date();
  const from = new Date(to.getTime() - 60 * 24 * 3600 * 1000);
  return { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) };
}

export default function BacktestsPage() {
  const [instruments, setInstruments] = useState<InstrumentMeta[]>([]);
  const [runs, setRuns] = useState<BacktestRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<BacktestRun | null>(null);
  const range = useMemo(defaultRange, []);
  const [form, setForm] = useState({ symbol: "EURUSD", timeframe: "1h", from: range.from, to: range.to, fast: 20, slow: 50, feeBps: 1 });

  const load = useCallback(async () => {
    try {
      const [i, r] = await Promise.all([get<InstrumentMeta[]>("/v1/market/instruments"), get<BacktestRun[]>("/v1/research/backtests")]);
      setInstruments(i);
      setRuns(r);
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const run = async () => {
    setBusy(true);
    try {
      const result = await post<BacktestRun>("/v1/research/backtests", {
        symbol: form.symbol,
        timeframe: form.timeframe,
        from: new Date(form.from + "T00:00:00.000Z").toISOString(),
        to: new Date(form.to + "T23:59:59.000Z").toISOString(),
        fast: Number(form.fast),
        slow: Number(form.slow),
        feeBps: Number(form.feeBps),
      });
      toast("success", "Backtest completed", `${result.metrics.trades ?? 0} trades · net return ${result.metrics.netReturnPct}%`);
      setSelected(result);
      await load();
    } catch (e) {
      toast("error", "Backtest failed", e instanceof Error ? e.message : undefined);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="eyebrow">RESEARCH LAB</div>
          <h1>Backtesting engine</h1>
          <p>SMA-crossover strategy research over historical candles, with fees and full metrics persisted to your account.</p>
        </div>
      </div>

      <div className="grid-2" style={{ gridTemplateColumns: "1fr 1.25fr" }}>
        <div className="panel">
          <div className="panel-heading"><div><h2>Run configuration</h2><p>Long-only, close-to-close, fees applied</p></div><FlaskConical size={16} style={{ color: "#b7e66b" }} /></div>
          <div className="form-stack" style={{ marginTop: 16 }}>
            <Field label="Instrument">
              <Select value={form.symbol} onChange={(e) => setForm({ ...form, symbol: e.target.value })}>
                {instruments.map((i) => <option key={i.symbol} value={i.symbol}>{i.symbol} — {i.name}</option>)}
              </Select>
            </Field>
            <div className="order-grid">
              <Field label="Timeframe">
                <Select value={form.timeframe} onChange={(e) => setForm({ ...form, timeframe: e.target.value })}>
                  {TF.map((t) => <option key={t} value={t}>{t}</option>)}
                </Select>
              </Field>
              <Field label="Fee (bps per side)"><Input type="number" min={0} max={100} value={form.feeBps} onChange={(e) => setForm({ ...form, feeBps: Number(e.target.value) })} /></Field>
            </div>
            <div className="order-grid">
              <Field label="From"><Input type="date" value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} /></Field>
              <Field label="To"><Input type="date" value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} /></Field>
            </div>
            <div className="order-grid">
              <Field label="Fast SMA"><Input type="number" min={2} max={100} value={form.fast} onChange={(e) => setForm({ ...form, fast: Number(e.target.value) })} /></Field>
              <Field label="Slow SMA"><Input type="number" min={3} max={200} value={form.slow} onChange={(e) => setForm({ ...form, slow: Number(e.target.value) })} /></Field>
            </div>
            <Button busy={busy} onClick={run}><Play size={13} /> Run backtest</Button>
            <div style={{ fontSize: 9, color: "#6d7b86", lineHeight: 1.7 }}>
              Candles are fetched from the active provider and cached locally. Longer windows may clip to the provider's
              available history; the engine reports how many bars were used.
            </div>
          </div>
        </div>

        <div style={{ display: "grid", gap: 15 }}>
          {selected ? (
            <div className="panel">
              <div className="panel-heading">
                <div><h2>{selected.instrument} · {selected.timeframe}</h2><p>{fmtDate(selected.from_time)} → {fmtDate(selected.to_time)}</p></div>
                <Badge tone={statusTone(selected.status)}>{selected.status}</Badge>
              </div>
              <div className="grid-4" style={{ marginTop: 14, gridTemplateColumns: "repeat(4,1fr)" }}>
                {[
                  ["Net return", `${selected.metrics.netReturnPct}%`, Number(selected.metrics.netReturnPct) >= 0 ? "positive" : "negative"],
                  ["Max drawdown", `${selected.metrics.maxDrawdownPct}%`, "negative"],
                  ["Win rate", `${selected.metrics.winRate}%`, ""],
                  ["Profit factor", String(selected.metrics.profitFactor), ""],
                ].map(([label, value, tone]) => (
                  <div className="stat-mini" key={label}><span>{label}</span><b className={tone}>{value}</b></div>
                ))}
              </div>
              <div style={{ marginTop: 14 }}>
                <div className="kv"><span>Bars analysed</span><b>{selected.metrics.bars}</b></div>
                <div className="kv"><span>Trades</span><b>{selected.metrics.trades} ({selected.metrics.wins}W / {selected.metrics.losses}L)</b></div>
                <div className="kv"><span>Ending equity (×)</span><b>{selected.metrics.endingEquity}</b></div>
                <div className="kv"><span>Method</span><b style={{ fontWeight: 400, fontSize: 10, color: "#8c9aa5" }}>{selected.metrics.method}</b></div>
              </div>
            </div>
          ) : (
            <div className="panel"><EmptyState icon={<FlaskConical size={20} />} title="No run selected" body="Configure and run a backtest, or open one from the history below." /></div>
          )}

          <div className="panel">
            <div className="panel-heading"><div><h2>Run history</h2><p>Saved to your account</p></div></div>
            {loading ? <Spinner /> : runs.length === 0 ? (
              <EmptyState title="No backtests yet" body="Your completed runs will be listed here." />
            ) : (
              <div className="table-wrap" style={{ marginTop: 10 }}>
                <table className="data-table">
                  <thead><tr><th>Run</th><th>Instrument</th><th>TF</th><th className="num">Return</th><th className="num">Drawdown</th><th className="num">Trades</th><th>Completed</th><th></th></tr></thead>
                  <tbody>
                    {runs.map((r) => (
                      <tr key={r.id}>
                        <td style={{ color: "#7d8b96" }}>{r.id.slice(0, 8)}…</td>
                        <td><b>{r.instrument}</b></td>
                        <td>{r.timeframe}</td>
                        <td className={`num ${Number(r.metrics.netReturnPct) >= 0 ? "positive" : "negative"}`}>{r.metrics.netReturnPct}%</td>
                        <td className="num negative">{r.metrics.maxDrawdownPct}%</td>
                        <td className="num">{r.metrics.trades}</td>
                        <td style={{ color: "#7d8b96" }}>{r.completed_at ? fmtDateTime(r.completed_at) : "—"}</td>
                        <td><Button size="sm" variant="outline" onClick={() => setSelected(r)}>View</Button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="notice" style={{ marginTop: 16 }}>
        Backtests are historical simulations with simplified assumptions (no slippage, close-to-close fills). Past performance
        is not indicative of future results and nothing here is investment advice.
      </div>
    </div>
  );
}
