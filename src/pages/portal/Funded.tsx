import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Activity, ArrowRight, BookOpen, CandlestickChart, FileText, LayoutDashboard, PencilLine, Plus, Target, Trash2, TrendingDown, Wallet,
} from "lucide-react";
import { Badge, Button, EmptyState, Field, Input, Modal, Select, Spinner, Textarea, cls, statusTone } from "../../components/UI";
import { usePlans, PhaseBadge } from "../PropMarketing";
import { del, get, patch, post, type JournalEntry, type PayoutRequest, type PropAccountView, type RiskEvent } from "../../api";
import { fmtDateTime, fmtMoney, fmtNum, fmtSigned, timeAgo } from "../../lib/format";
import { toast } from "../../lib/store";

const SELECTED_KEY = "tpfx_account";

function usePropAccounts(pollMs = 15000) {
  const [accounts, setAccounts] = useState<PropAccountView[] | null>(null);
  const refresh = useCallback(async () => {
    try {
      const d = await get<{ accounts: PropAccountView[] }>("/v1/prop/accounts");
      setAccounts(d.accounts);
    } catch {
      setAccounts([]);
    }
  }, []);
  useEffect(() => {
    void refresh();
    const t = setInterval(() => void refresh(), pollMs);
    return () => clearInterval(t);
  }, [refresh, pollMs]);
  return { accounts, refresh };
}

export function RiskMeters({ view, compact }: { view: PropAccountView; compact?: boolean }) {
  const r = view.metrics.risk;
  const meters = [
    { label: "Profit target", value: view.account.phase === "funded" ? "funded" : `${fmtNum(r.profitProgressPct, 0)}%`, pct: Math.min(100, Number(r.profitProgressPct)), raw: Number(r.profitProgressPct), tone: Number(r.profitProgressPct) >= 100 ? "ok" : "ok" },
    { label: `Daily loss (${fmtMoney(view.account.maxDailyLoss, 0)} limit)`, value: `${fmtNum(r.dailyLossUsedPct, 0)}%`, pct: Math.min(100, Number(r.dailyLossUsedPct)), raw: Number(r.dailyLossUsedPct), tone: Number(r.dailyLossUsedPct) >= 100 ? "bad" : Number(r.dailyLossUsedPct) >= 70 ? "warn" : "ok" },
    { label: `Drawdown (${fmtMoney(view.account.maxDrawdown, 0)} limit)`, value: `${fmtNum(r.drawdownUsedPct, 0)}%`, pct: Math.min(100, Number(r.drawdownUsedPct)), raw: Number(r.drawdownUsedPct), tone: Number(r.drawdownUsedPct) >= 100 ? "bad" : Number(r.drawdownUsedPct) >= 70 ? "warn" : "ok" },
  ];
  return (
    <div style={{ display: "grid", gap: compact ? 7 : 10 }}>
      {meters.map((m) => (
        <div className="risk-meter" key={m.label}>
          <div className="rm-head"><span>{m.label}</span><b>{m.value}</b></div>
          <div className="rm-track">
            <div className={cls("rm-fill", `rm-${m.tone}`)} style={{ width: `${view.account.phase === "funded" && m.label === "Profit target" ? 100 : m.pct}%` }} />
          </div>
        </div>
      ))}
      {r.dayLocked ? <div className="notice warn" style={{ fontSize: 9.5, padding: "8px 10px" }}>Daily loss limit reached — new orders are locked until the next trading day.</div> : null}
      {r.breach ? <div className="notice err" style={{ fontSize: 9.5, padding: "8px 10px" }}>{r.breach.reason}</div> : null}
      {!compact && r.warnings.filter((w) => !w.includes("locked")).slice(0, 2).map((w) => (
        <div className="notice warn" key={w} style={{ fontSize: 9.5, padding: "8px 10px" }}>{w}</div>
      ))}
    </div>
  );
}

function statusChip(view: PropAccountView) {
  const s = view.account.status;
  const tone = s === "active" ? (view.account.phase === "funded" ? "green" : "blue") : s === "breached" || s === "failed" ? "red" : "amber";
  return <Badge tone={tone as never}>{s === "active" ? view.account.phase : s}</Badge>;
}

function PropCard({ view, onOpenTerminal }: { view: PropAccountView; onOpenTerminal: (v: PropAccountView) => void }) {
  const navigate = useNavigate();
  const funded = view.account.phase === "funded";
  return (
    <div className="panel">
      <div className="panel-heading">
        <div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <h2 style={{ margin: 0 }}>{view.account.planName || "Funded account"}</h2>
            {statusChip(view)}
          </div>
          <p style={{ marginTop: 5 }}>
            {fmtMoney(view.account.accountSize, 0)} {funded ? "funded" : "evaluation"} · {view.account.profitSplitPct}% split · {view.metrics.openPositions} open position{view.metrics.openPositions === 1 ? "" : "s"}
          </p>
        </div>
        <div style={{ textAlign: "right" }}>
          <div style={{ font: "800 18px Manrope" }}>{fmtMoney(view.metrics.equity)}</div>
          <div style={{ fontSize: 9.5, color: "#71808c" }}>equity · balance {fmtMoney(view.metrics.balance)}</div>
        </div>
      </div>
      <div style={{ marginTop: 14 }}>
        <RiskMeters view={view} />
      </div>
      <div style={{ display: "flex", gap: 8, marginTop: 14, flexWrap: "wrap" }}>
        {view.account.status === "active" ? (
          <Button size="sm" onClick={() => onOpenTerminal(view)}><CandlestickChart size={13} /> Open terminal</Button>
        ) : null}
        {funded && view.account.status === "active" ? (
          <Button size="sm" variant="outline" onClick={() => navigate("/dashboard/payouts")}><Wallet size={13} /> Request payout</Button>
        ) : null}
        <Button size="sm" variant="outline" onClick={() => navigate(`/dashboard/analytics?account=${view.account.id}`)}><Activity size={13} /> Analytics</Button>
      </div>
    </div>
  );
}

function useOpenTerminal() {
  const navigate = useNavigate();
  return (view: PropAccountView) => {
    localStorage.setItem(SELECTED_KEY, view.account.tradingAccountId);
    window.dispatchEvent(new CustomEvent("tpfx:account-change", { detail: view.account.tradingAccountId }));
    navigate("/app/terminal");
  };
}

/* ---------------------------------------------------------------- dashboard home */

export default function DashboardHome() {
  const { accounts, refresh } = usePropAccounts();
  const { plans } = usePlans();
  const openTerminal = useOpenTerminal();
  const [events, setEvents] = useState<RiskEvent[]>([]);
  const active = (accounts || []).filter((a) => a.account.status === "active");
  const firstId = active[0]?.account.id;

  useEffect(() => {
    if (!firstId) return;
    get<RiskEvent[]>(`/v1/prop/accounts/${firstId}/events`).then(setEvents).catch(() => setEvents([]));
  }, [firstId]);

  if (accounts === null) return <Spinner />;

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="eyebrow">FUNDED PROGRAMME</div>
          <h1>Trader dashboard</h1>
          <p>Your challenge and funded accounts with live risk budgets enforced by the backend engine.</p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <Link to="/challenges"><Button size="sm"><Plus size={13} /> New challenge</Button></Link>
          <Button size="sm" variant="outline" onClick={() => void refresh()}><Activity size={13} /> Refresh</Button>
        </div>
      </div>

      {accounts.length === 0 ? (
        <div className="panel">
          <EmptyState
            icon={<Target size={22} />}
            title="No funded accounts yet"
            body="Choose an evaluation or instant-funding plan to get a trading account with risk limits, a profit target and payouts."
            action={<Link to="/challenges"><Button size="sm">Browse challenges <ArrowRight size={13} /></Button></Link>}
          />
          {plans.length ? (
            <div className="grid-3" style={{ marginTop: 16 }}>
              {plans.slice(0, 3).map((p) => (
                <div key={p.id} className="journal-card">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <b style={{ font: "800 16px Manrope" }}>{fmtMoney(p.account_size, 0)}</b>
                    <PhaseBadge phase={p.phase} />
                  </div>
                  <p style={{ marginTop: 8 }}>
                    {p.phase === "instant" ? "Instant funding" : `Target ${fmtMoney(p.profit_target, 0)}`} · DLL {fmtMoney(p.max_daily_loss, 0)} · DD {fmtMoney(p.max_drawdown, 0)}
                  </p>
                  <div style={{ marginTop: 10 }}><Link to="/challenges" className="link-btn">View plan →</Link></div>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : (
        <div className="grid-2">
          {accounts.map((view) => <PropCard key={view.account.id} view={view} onOpenTerminal={openTerminal} />)}
        </div>
      )}

      {events.length > 0 ? (
        <div className="panel" style={{ marginTop: 16 }}>
          <div className="panel-heading"><div><h2>Risk events</h2><p>Warnings and rule decisions recorded by the engine</p></div></div>
          <div style={{ marginTop: 8 }}>
            {events.slice(0, 6).map((e) => (
              <div className="kv" key={e.id} style={{ borderBottom: "1px solid #1c2630", padding: "9px 0", alignItems: "flex-start" }}>
                <span style={{ display: "grid", gap: 2 }}>
                  <b style={{ color: e.severity === "breach" ? "#f1a29b" : "#e8c47c" }}>{e.kind.replace(/_/g, " ")}</b>
                  <small style={{ fontSize: 9.5, color: "#71808c" }}>{JSON.stringify(e.details).slice(0, 90)}</small>
                </span>
                <span style={{ fontSize: 9, color: "#5f6d78", flexShrink: 0 }}>{timeAgo(e.created_at)}</span>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/* ---------------------------------------------------------------- accounts */

export function DashboardAccounts() {
  const { accounts } = usePropAccounts();
  const openTerminal = useOpenTerminal();
  if (accounts === null) return <Spinner />;
  return (
    <div>
      <div className="page-head">
        <div>
          <div className="eyebrow">FUNDED PROGRAMME</div>
          <h1>My funded accounts</h1>
          <p>Every challenge and funded account linked to your profile.</p>
        </div>
        <Link to="/challenges"><Button size="sm"><Plus size={13} /> New challenge</Button></Link>
      </div>
      <div className="panel">
        {accounts.length === 0 ? (
          <EmptyState title="No accounts yet" body="Start a challenge to create your first funded account." action={<Link to="/challenges"><Button size="sm">Browse challenges</Button></Link>} />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr><th>Plan</th><th>Phase</th><th>Status</th><th className="num">Size</th><th className="num">Equity</th><th className="num">Profit</th><th className="num">Target</th><th className="num">DLL used</th><th className="num">DD used</th><th className="num">Days</th><th></th></tr>
              </thead>
              <tbody>
                {accounts.map((v) => (
                  <tr key={v.account.id}>
                    <td><b>{v.account.planName}</b><div style={{ fontSize: 9, color: "#71808c" }}>created {timeAgo(v.account.createdAt)}</div></td>
                    <td><PhaseBadge phase={v.account.phase === "funded" ? "instant" : "evaluation"} /></td>
                    <td>{statusChip(v)}</td>
                    <td className="num">{fmtMoney(v.account.accountSize, 0)}</td>
                    <td className="num">{fmtMoney(v.metrics.equity)}</td>
                    <td className={`num ${Number(v.metrics.risk.profit) >= 0 ? "positive" : "negative"}`}>{fmtSigned(v.metrics.risk.profit)}</td>
                    <td className="num">{v.account.profitTarget === "0.00" ? "—" : fmtNum(v.metrics.risk.profitProgressPct, 0) + "%"}</td>
                    <td className="num">{fmtNum(v.metrics.risk.dailyLossUsedPct, 0)}%</td>
                    <td className="num">{fmtNum(v.metrics.risk.drawdownUsedPct, 0)}%</td>
                    <td className="num">{v.metrics.tradingDays}</td>
                    <td>
                      {v.account.status === "active" ? (
                        <Button size="sm" variant="outline" onClick={() => openTerminal(v)}>Trade</Button>
                      ) : null}
                    </td>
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

/* ---------------------------------------------------------------- analytics */

export function DashboardAnalytics() {
  const { accounts } = usePropAccounts();
  const [params] = useState(() => new URLSearchParams(window.location.search));
  const [selected, setSelected] = useState<string>(params.get("account") || "");
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  const current = useMemo(() => {
    if (!accounts || accounts.length === 0) return "";
    return selected || accounts[0].account.id;
  }, [accounts, selected]);

  useEffect(() => {
    if (!current) return;
    setLoading(true);
    get<any>(`/v1/prop/accounts/${current}/analytics`)
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [current]);

  if (accounts === null) return <Spinner />;
  if (accounts.length === 0) {
    return <EmptyState icon={<Activity size={22} />} title="No accounts to analyse" body="Start a challenge and your performance analytics will appear here." action={<Link to="/challenges"><Button size="sm">Browse challenges</Button></Link>} />;
  }
  const view = accounts.find((a) => a.account.id === current);
  const curve: { t: number; equity: number }[] = data?.equityCurve || [];
  const daily: { date: string; pnl: number; trades: number }[] = data?.dailyPnl || [];
  const stats = data?.stats;

  const svgCurve = () => {
    if (curve.length < 2) return null;
    const w = 860, h = 220;
    const min = Math.min(...curve.map((p) => p.equity));
    const max = Math.max(...curve.map((p) => p.equity));
    const range = max - min || 1;
    const points = curve.map((p, i) => `${(i / (curve.length - 1)) * w},${h - ((p.equity - min) / range) * (h - 24) - 12}`).join(" ");
    const up = curve[curve.length - 1].equity >= curve[0].equity;
    return (
      <svg viewBox={`0 0 ${w} ${h}`} className="equity-svg" style={{ height: 220 }}>
        <polyline points={points} fill="none" stroke={up ? "#a9db70" : "#e58b82"} strokeWidth="2" strokeLinejoin="round" />
        <text x="6" y="16" fontSize="10" fill="#5f6d78">{fmtMoney(max, 0)}</text>
        <text x="6" y={h - 6} fontSize="10" fill="#5f6d78">{fmtMoney(min, 0)}</text>
      </svg>
    );
  };

  const maxAbs = Math.max(1, ...daily.map((d) => Math.abs(d.pnl)));

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="eyebrow">FUNDED PROGRAMME</div>
          <h1>Performance analytics</h1>
          <p>Computed server-side from your ledger and closed trades.</p>
        </div>
        <Select value={current} onChange={(e) => setSelected(e.target.value)} style={{ width: 260 }}>
          {accounts.map((a) => <option key={a.account.id} value={a.account.id}>{a.account.planName} · {fmtMoney(a.account.accountSize, 0)}</option>)}
        </Select>
      </div>

      {loading ? <Spinner /> : !stats ? (
        <EmptyState title="No analytics yet" body="Analytics appear once the account has ledger activity." />
      ) : (
        <>
          <div className="grid-4" style={{ marginBottom: 16 }}>
            {[
              ["Trades", stats.trades],
              ["Win rate", `${stats.winRate}%`],
              ["Profit factor", stats.profitFactor === null ? "∞" : stats.profitFactor],
              ["Realized P&L", fmtMoney(stats.totalRealized)],
              ["Best trade", fmtMoney(stats.bestTrade)],
              ["Worst trade", fmtMoney(stats.worstTrade)],
              ["Max drawdown", fmtMoney(stats.maxDrawdown)],
              ["Consistency", stats.consistencyPct === null ? "—" : `${stats.consistencyPct}%`],
            ].map(([label, value]) => (
              <article className="stat-card" key={String(label)}>
                <div className="stat-top"><span>{label}</span></div>
                <div className="stat-value" style={{ fontSize: 19 }}>{value}</div>
              </article>
            ))}
          </div>
          <div className="grid-2" style={{ gridTemplateColumns: "1.4fr 1fr" }}>
            <div className="panel">
              <div className="panel-heading"><div><h2>Equity curve</h2><p>Ledger-based, includes the current floating mark</p></div></div>
              {curve.length > 1 ? svgCurve() : <EmptyState title="Not enough history" />}
            </div>
            <div className="panel">
              <div className="panel-heading"><div><h2>Daily P&L</h2><p>Closed trades by day</p></div></div>
              {daily.length === 0 ? <EmptyState title="No closed trades yet" /> : (
                <div style={{ display: "grid", gap: 7, marginTop: 10 }}>
                  {daily.slice(-8).reverse().map((d) => (
                    <div key={d.date} style={{ display: "grid", gridTemplateColumns: "90px 1fr 90px", gap: 10, alignItems: "center" }}>
                      <span style={{ fontSize: 9.5, color: "#7d8b96" }}>{d.date}</span>
                      <div style={{ height: 10, background: "#141e26", borderRadius: 4, overflow: "hidden", position: "relative" }}>
                        <div style={{ position: "absolute", left: d.pnl >= 0 ? "50%" : undefined, right: d.pnl < 0 ? "50%" : undefined, width: `${Math.min(50, (Math.abs(d.pnl) / maxAbs) * 50)}%`, height: "100%", background: d.pnl >= 0 ? "#a9db70" : "#e58b82" }} />
                        <div style={{ position: "absolute", left: "50%", top: 0, bottom: 0, width: 1, background: "#2a3944" }} />
                      </div>
                      <span className={cls("num", d.pnl >= 0 ? "positive" : "negative")} style={{ fontSize: 10, textAlign: "right" }}>{fmtSigned(d.pnl)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
          {view ? (
            <div className="panel" style={{ marginTop: 16 }}>
              <div className="panel-heading"><div><h2>Live risk budgets</h2><p>What the engine is enforcing right now</p></div></div>
              <div style={{ marginTop: 12 }}><RiskMeters view={view} /></div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- journal */

export function DashboardJournal() {
  const [entries, setEntries] = useState<JournalEntry[] | null>(null);
  const [editing, setEditing] = useState<JournalEntry | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ title: "", body: "", tags: "" });
  const [busy, setBusy] = useState(false);
  const { accounts } = usePropAccounts();

  const load = useCallback(async () => {
    try {
      const d = await get<{ entries: JournalEntry[] }>("/v1/prop/journal");
      setEntries(d.entries);
    } catch {
      setEntries([]);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const openCreate = () => {
    setForm({ title: "", body: "", tags: "" });
    setEditing(null);
    setCreating(true);
  };
  const openEdit = (entry: JournalEntry) => {
    setForm({ title: entry.title, body: entry.body, tags: (entry.tags || []).join(", ") });
    setEditing(entry);
    setCreating(true);
  };
  const save = async () => {
    setBusy(true);
    const payload = { title: form.title.trim(), body: form.body, tags: form.tags.split(",").map((t) => t.trim()).filter(Boolean).slice(0, 8) };
    try {
      if (editing) await patch(`/v1/prop/journal/${editing.id}`, payload);
      else await post("/v1/prop/journal", payload);
      toast("success", editing ? "Journal updated" : "Journal saved", "Your entry is stored with your account.");
      setCreating(false);
      await load();
    } catch (e) {
      toast("error", "Could not save entry", e instanceof Error ? e.message : undefined);
    } finally {
      setBusy(false);
    }
  };
  const remove = async (entry: JournalEntry) => {
    try {
      await del(`/v1/prop/journal/${entry.id}`);
      await load();
      toast("info", "Entry deleted", "The journal entry was removed.");
    } catch (e) {
      toast("error", "Could not delete", e instanceof Error ? e.message : undefined);
    }
  };

  if (entries === null) return <Spinner />;
  return (
    <div>
      <div className="page-head">
        <div>
          <div className="eyebrow">TRADER HUB</div>
          <h1>Trading journal</h1>
          <p>Structured notes beside your funded accounts — setups, mistakes and lessons.</p>
        </div>
        <Button size="sm" onClick={openCreate}><Plus size={13} /> New entry</Button>
      </div>

      {entries.length === 0 ? (
        <div className="panel">
          <EmptyState icon={<BookOpen size={22} />} title="Your journal is empty" body="Write down the reasoning behind a trade while it is fresh. Future you will thank present you." action={<Button size="sm" onClick={openCreate}>Write first entry</Button>} />
        </div>
      ) : (
        <div className="grid-3">
          {entries.map((entry) => (
            <div className="journal-card" key={entry.id}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "flex-start" }}>
                <h4>{entry.title}</h4>
                <div style={{ display: "flex", gap: 5 }}>
                  <button className="icon-btn" title="Edit" onClick={() => openEdit(entry)}><PencilLine size={13} /></button>
                  <button className="icon-btn" title="Delete" onClick={() => remove(entry)}><Trash2 size={13} /></button>
                </div>
              </div>
              {(entry.tags || []).length > 0 ? <div style={{ margin: "8px 0" }}>{entry.tags.map((t) => <span className="tag" key={t}>{t}</span>)}</div> : null}
              <p>{entry.body.length > 260 ? entry.body.slice(0, 260) + "…" : entry.body}</p>
              <div style={{ fontSize: 9, color: "#5f6d78", marginTop: 9 }}>{timeAgo(entry.created_at)}{entry.account_type ? ` · ${entry.account_type} account` : ""}</div>
            </div>
          ))}
        </div>
      )}

      <Modal open={creating} onClose={() => setCreating(false)} title={editing ? "Edit journal entry" : "New journal entry"}>
        <div className="form-stack">
          <Field label="Title"><Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. EURUSD breakout — followed the plan" /></Field>
          <Field label="Notes"><Textarea rows={7} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} placeholder="What was the setup? What did you feel? What would you do differently?" /></Field>
          <Field label="Tags" hint="comma separated, max 8"><Input value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} placeholder="breakout, patience, gold" /></Field>
          <Button busy={busy} disabled={form.title.trim().length < 2} onClick={save}>{editing ? "Save changes" : "Save entry"}</Button>
        </div>
      </Modal>
    </div>
  );
}

/* ---------------------------------------------------------------- payouts */

export function DashboardPayouts() {
  const { accounts } = usePropAccounts(20000);
  const [payouts, setPayouts] = useState<PayoutRequest[] | null>(null);
  const [selected, setSelected] = useState("");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("crypto");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await get<{ payouts: PayoutRequest[] }>("/v1/prop/payouts");
      setPayouts(d.payouts);
    } catch {
      setPayouts([]);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const funded = (accounts || []).filter((a) => a.account.phase === "funded" && a.account.status === "active");
  const current = funded.find((a) => a.account.id === selected) || funded[0];

  const request = async () => {
    if (!current) return;
    setBusy(true);
    try {
      await post(`/v1/prop/accounts/${current.account.id}/payouts`, { amount, method });
      toast("success", "Payout requested", "The team will review your request shortly.");
      setAmount("");
      await load();
    } catch (e) {
      toast("error", "Payout rejected", e instanceof Error ? e.message : undefined);
    } finally {
      setBusy(false);
    }
  };

  if (accounts === null || payouts === null) return <Spinner />;

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="eyebrow">FUNDED PROGRAMME</div>
          <h1>Payouts</h1>
          <p>Request payouts from available profit on funded accounts. Approvals are reviewed by the team.</p>
        </div>
      </div>

      {funded.length === 0 ? (
        <div className="panel">
          <EmptyState
            icon={<Wallet size={22} />}
            title="No funded accounts yet"
            body="Payouts unlock when an evaluation passes or an instant-funding account is active."
            action={<Link to="/challenges"><Button size="sm">Browse challenges</Button></Link>}
          />
        </div>
      ) : (
        <div className="grid-2" style={{ gridTemplateColumns: "1fr 1.3fr" }}>
          <div className="panel">
            <div className="panel-heading"><div><h2>Request a payout</h2><p>Paid at your plan's profit split</p></div><Wallet size={15} style={{ color: "#b7e66b" }} /></div>
            <div className="form-stack" style={{ marginTop: 14 }}>
              <Field label="Funded account">
                <Select value={current?.account.id || ""} onChange={(e) => setSelected(e.target.value)}>
                  {funded.map((a) => <option key={a.account.id} value={a.account.id}>{a.account.planName} · available {fmtMoney(a.metrics.availableProfit)}</option>)}
                </Select>
              </Field>
              <div className="kv"><span>Available profit</span><b>{fmtMoney(current?.metrics.availableProfit || 0)}</b></div>
              <div className="kv"><span>Your split</span><b>{current?.account.profitSplitPct || 80}%</b></div>
              <div className="kv"><span>Minimum payout</span><b>{fmtMoney(current?.account.minPayout || 0)}</b></div>
              <Field label="Amount (gross profit requested)">
                <Input value={amount} inputMode="decimal" onChange={(e) => setAmount(e.target.value)} placeholder={String(Math.floor(Number(current?.metrics.availableProfit || 0) / 10) * 10 || 200)} />
              </Field>
              <Field label="Payout method">
                <Select value={method} onChange={(e) => setMethod(e.target.value)}>
                  <option value="crypto">Crypto</option>
                  <option value="bank">Bank transfer</option>
                  <option value="card">Card</option>
                  <option value="ewallet">E-wallet</option>
                </Select>
              </Field>
              {amount && Number(amount) > 0 ? (
                <div className="notice ok">
                  You receive <b>{fmtMoney(Number(amount) * Number(current?.account.profitSplitPct || 80) / 100)}</b> after the {current?.account.profitSplitPct || 80}% split; the account balance is reduced by {fmtMoney(amount)} on approval.
                </div>
              ) : null}
              <Button busy={busy} disabled={!amount || Number(amount) <= 0} onClick={request}>Submit payout request</Button>
            </div>
          </div>

          <div className="panel">
            <div className="panel-heading"><div><h2>Payout history</h2><p>Requests, approvals and payments</p></div></div>
            {payouts.length === 0 ? (
              <EmptyState title="No payout requests yet" body="Your first request will appear here with its review status." />
            ) : (
              <div className="table-wrap" style={{ marginTop: 10 }}>
                <table className="data-table">
                  <thead><tr><th>Date</th><th className="num">Gross</th><th className="num">You receive</th><th>Method</th><th>Status</th><th>Reference</th></tr></thead>
                  <tbody>
                    {payouts.map((p) => (
                      <tr key={p.id}>
                        <td style={{ color: "#7d8b96" }}>{timeAgo(p.created_at)}</td>
                        <td className="num">{fmtMoney(p.amount)}</td>
                        <td className="num positive">{fmtMoney(p.trader_amount)}</td>
                        <td style={{ textTransform: "capitalize" }}>{p.method}</td>
                        <td><Badge tone={statusTone(p.status)}>{p.status}</Badge></td>
                        <td><span className="mono" style={{ color: "#7d8b96" }}>{p.provider_ref || "—"}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {current && Number(current.account.payoutTotal) > 0 ? (
              <div className="notice" style={{ marginTop: 12 }}>
                Cumulative payouts on this account: <b>{fmtMoney(current.account.payoutTotal)}</b>. Live-funds eligibility unlocks at {fmtMoney(current.account.liveEligibilityPayouts)}.
                {current.account.liveEligibleAt ? " — eligibility reached; the team will contact you." : ""}
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}

export function DashboardLinkIcon() {
  return <LayoutDashboard size={15} />;
}

export function FundedIntroBanner() {
  return (
    <div className="notice" style={{ display: "flex", gap: 10, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
      <span><TrendingDown size={13} style={{ verticalAlign: -2, color: "#b7e66b" }} /> Want a funded account with real payouts? Browse the funded programme.</span>
      <Link to="/dashboard" className="link-btn">Open dashboard →</Link>
    </div>
  );
}

export function JournalIcon() { return <FileText size={15} />; }
