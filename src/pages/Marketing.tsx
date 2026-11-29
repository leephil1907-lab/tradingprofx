import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity, ArrowRight, ArrowUpRight, BookOpen, CandlestickChart, CheckCircle2, Clock, CreditCard, FileCheck2,
  FlaskConical, Gauge, LayoutDashboard, LineChart, LifeBuoy, Lock, Mail, Server, ShieldCheck, TrendingUp, Wallet,
} from "lucide-react";
import { Badge, Button, EmptyState, Field, Input, Select, Textarea, cls } from "../components/UI";
import { CountUp, Reveal, Stagger, StaggerItem } from "../components/Motion";
import Carousel from "../components/Carousel";
import MarketOrb from "../components/MarketOrb";
import MarketChart from "../components/MarketChart";
import { TickerTape } from "../components/Layout";
import { useMarketData } from "../hooks/useMarketData";
import { useAuth, toast } from "../lib/store";
import { get, post } from "../api";
import { execLabel, fmtNum, timeAgo } from "../lib/format";

/* ---------------------------------------------------------------- shared bits */

export function StatCard({ label, value, foot, tone, icon }: { label: string; value: React.ReactNode; foot?: string; tone?: "pos" | "neg"; icon?: React.ReactNode }) {
  return (
    <article className="stat-card">
      <div className="stat-top"><span>{label}</span>{icon}</div>
      <div className={cls("stat-value", tone === "pos" && "positive", tone === "neg" && "negative")}>{value}</div>
      {foot ? <div className="stat-foot muted">{foot}</div> : null}
    </article>
  );
}

function MockShell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mock">
      <div className="mock-bar">
        <i /><i /><i />
        <span>{title}</span>
      </div>
      <div className="mock-body">{children}</div>
    </div>
  );
}

function MockSparkline({ up = true }: { up?: boolean }) {
  const points = up
    ? "0,86 30,74 60,78 90,60 120,66 150,48 180,52 210,34 240,40 270,22 300,26 330,12"
    : "0,14 30,26 60,20 90,38 120,30 150,48 180,42 210,60 240,52 270,70 300,62 330,84";
  return (
    <div className="mock-chart">
      <svg viewBox="0 0 330 100" preserveAspectRatio="none">
        <polyline points={points} fill="none" stroke={up ? "#a9db70" : "#e58b82"} strokeWidth="2" />
        <polyline points={`${points} 330,100 0,100`} fill={up ? "#a9db7014" : "#e58b8214"} stroke="none" />
      </svg>
    </div>
  );
}

/* ---------------------------------------------------------------- home (compact) */

const HOME_SYMBOLS = ["BTCUSD", "EURUSD", "XAUUSD", "US500"];

export function HomePage() {
  const { quotes, status, connected } = useMarketData();
  const cells = useMemo(
    () => HOME_SYMBOLS.map((s) => quotes.find((q) => q.symbol === s)).filter(Boolean).slice(0, 3),
    [quotes]
  );
  const exec = execLabel(quotes[0]?.execution_source, quotes[0]?.provider);

  const slides = [
    {
      key: "terminal",
      content: (
        <MockShell title="tradingprofx · web terminal">
          <div style={{ display: "grid", gridTemplateColumns: "1.5fr 1fr", gap: 12 }}>
            <div style={{ display: "grid", gap: 10 }}>
              <MockSparkline up />
              <div className="mock-row"><b>EURUSD</b><span>1.09387</span><span>1.09398</span><span className="mock-pill up">+0.42%</span></div>
              <div className="mock-row"><b>XAUUSD</b><span>4,371.20</span><span>4,371.55</span><span className="mock-pill up">+1.65%</span></div>
              <div className="mock-row"><b>BTCUSD</b><span>59,711.0</span><span>59,711.2</span><span className="mock-pill down">-0.31%</span></div>
            </div>
            <div style={{ display: "grid", gap: 8, alignContent: "start" }}>
              <span className="mock-pill">ORDER TICKET · PAPER</span>
              <div className="mock-row"><span>Quantity</span><b>0.10 lots</b></div>
              <div className="mock-row"><span>Margin</span><b>$109.40</b></div>
              <div className="mock-row"><span>Stop / target</span><b>set</b></div>
              <span className="mock-pill up" style={{ width: "100%", textAlign: "center", padding: "8px 0" }}>PLACE BUY ORDER</span>
            </div>
          </div>
        </MockShell>
      ),
    },
    {
      key: "backtest",
      content: (
        <MockShell title="tradingprofx · backtesting lab">
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 10 }}>
            {[["Net return", "+18.4%"], ["Max drawdown", "6.2%"], ["Win rate", "54%"], ["Profit factor", "1.41"]].map(([k, v]) => (
              <div key={k} style={{ background: "#0b1319", border: "1px solid #1d2a34", borderRadius: 10, padding: 10 }}>
                <div style={{ fontSize: 8.5, letterSpacing: 1, color: "#647382", textTransform: "uppercase" }}>{k}</div>
                <b style={{ font: "700 15px Manrope", display: "block", marginTop: 4 }}>{v}</b>
              </div>
            ))}
          </div>
          <MockSparkline up />
          <div className="mock-row"><span>SMA 20/50 · EURUSD · H1</span><b>1,283 bars</b><span className="mock-pill up">completed</span></div>
        </MockShell>
      ),
    },
    {
      key: "funding",
      content: (
        <MockShell title="tradingprofx · funding & compliance">
          <div className="mock-row"><span>Deposit · bank wire</span><b>$5,000.00</b><span className="mock-pill up">approved</span></div>
          <div className="mock-row"><span>Deposit · card</span><b>$500.00</b><span className="mock-pill up">approved</span></div>
          <div className="mock-row"><span>Withdrawal · bank</span><b>$1,200.00</b><span className="mock-pill">pending review</span></div>
          <div className="mock-row"><span>KYC · passport</span><b>Alex Morgan</b><span className="mock-pill up">verified</span></div>
        </MockShell>
      ),
    },
    {
      key: "admin",
      content: (
        <MockShell title="tradingprofx · admin control panel">
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 10 }}>
            {[["Users", "24"], ["Open positions", "12"], ["Pending KYC", "3"]].map(([k, v]) => (
              <div key={k} style={{ background: "#0b1319", border: "1px solid #1d2a34", borderRadius: 10, padding: 10 }}>
                <div style={{ fontSize: 8.5, letterSpacing: 1, color: "#647382", textTransform: "uppercase" }}>{k}</div>
                <b style={{ font: "700 15px Manrope", display: "block", marginTop: 4 }}>{v}</b>
              </div>
            ))}
          </div>
          <div className="mock-row"><span>funding.approved</span><b>admin@tradingprofx</b><span className="mock-pill">audit</span></div>
          <div className="mock-row"><span>kyc.reviewed</span><b>admin@tradingprofx</b><span className="mock-pill">audit</span></div>
        </MockShell>
      ),
    },
  ];

  return (
    <div>
      <section className="h-hero">
        <div>
          <Reveal>
            <div className="eyebrow">TRADINGPROFX · MULTI-ASSET TRADING PLATFORM</div>
            <h1>
              Trade the world's markets on <span className="accent">live, honestly-labelled data</span>
            </h1>
            <p className="lead">
              A complete trading stack — terminal, pending orders, portfolio, backtesting, funding workflows and an admin
              panel — built on PostgreSQL with a real paper-trading engine.
            </p>
          </Reveal>
          <Reveal delay={0.08}>
            <div className="h-cta">
              <Link to="/register"><button className="primary-btn btn-lg">Open free demo account <ArrowRight size={15} /></button></Link>
              <Link to="/markets"><button className="outline-btn btn-lg">Explore markets</button></Link>
            </div>
          </Reveal>
          <Reveal delay={0.14}>
            <div className="h-stats">
              <div><b><CountUp value={16} decimals={0} /></b><span>Instruments</span></div>
              <div><b>{connected ? "Live" : "Offline"}</b><span>Market feed</span></div>
              <div><b><CountUp value={6} decimals={0} /></b><span>Timeframes</span></div>
              <div><b>1:100</b><span>Demo leverage</span></div>
            </div>
          </Reveal>
        </div>
        <Reveal delay={0.1} y={24}>
          <div className="orb-panel">
            <div className="live-strip">
              <span style={{ fontSize: 9, letterSpacing: 1.4, color: "#647382", textTransform: "uppercase" }}>Live market orb</span>
              <Badge tone={connected ? (status?.fallbackActive ? "blue" : "green") : "red"}>
                {connected ? (status?.fallbackActive ? "fallback feed" : "twelve data") : "offline"}
              </Badge>
            </div>
            <MarketOrb size={280} />
            <div className="quick">
              {cells.map((q) => (
                <div className="cell" key={q!.symbol}>
                  <span>{q!.symbol}</span>
                  <b>{fmtNum(q!.last, q!.symbol === "BTCUSD" ? 2 : 5)}</b>
                </div>
              ))}
              <div className="cell">
                <span>Execution</span>
                <b style={{ fontSize: 11 }}>{exec.label}</b>
              </div>
            </div>
          </div>
        </Reveal>
      </section>

      <TickerTape />

      <section className="g-section tight">
        <Stagger className="card3">
          {[
            { icon: CandlestickChart, title: "Trade with a real engine", body: "Market, limit and stop orders fill on fresh quotes with margin checks, SL/TP protection and an immutable ledger.", to: "/app/terminal", cta: "Open terminal" },
            { icon: FlaskConical, title: "Research before you risk", body: "Run SMA backtests over cached history with fees, drawdown and profit-factor metrics persisted to your account.", to: "/app/backtests", cta: "Backtest a strategy" },
            { icon: CreditCard, title: "Funding that verifies itself", body: "Deposit checkout credits only after a signature-verified provider callback; withdrawals are balance-checked and reviewed.", to: "/app/funding", cta: "See funding flows" },
          ].map((f) => (
            <StaggerItem key={f.title}>
              <div className="tile">
                <div className="t-icon"><f.icon size={18} /></div>
                <h3>{f.title}</h3>
                <p>{f.body}</p>
                <Link to={f.to} className="feature-link">{f.cta} <ArrowRight size={12} /></Link>
              </div>
            </StaggerItem>
          ))}
        </Stagger>
      </section>

      <section className="g-section">
        <div className="g-head">
          <div className="eyebrow">PLATFORM PREVIEW</div>
          <h2>See the actual product</h2>
          <p>Terminal, research, funding and operations — the same interfaces this deployment ships with.</p>
        </div>
        <Reveal>
          <Carousel slides={slides} />
        </Reveal>
      </section>

      <section className="g-section tight">
        <Reveal>
          <div className="tile" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 22, flexWrap: "wrap", background: "linear-gradient(120deg,#101820,#16241a)" }}>
            <div>
              <h3 style={{ font: "800 22px Manrope", margin: 0, letterSpacing: "-.8px" }}>Start with a $10,000 demo account</h3>
              <p style={{ margin: "8px 0 0", fontSize: 12, color: "#93a1ad" }}>No card required. One click on the sign-in page loads a fully populated sample client.</p>
            </div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <Link to="/register"><button className="primary-btn">Open account <ArrowRight size={14} /></button></Link>
              <Link to="/login"><button className="outline-btn">Try the sample client</button></Link>
            </div>
          </div>
        </Reveal>
      </section>
    </div>
  );
}

/* ---------------------------------------------------------------- markets */

export function MarketsPage() {
  const { quotes, status, connected } = useMarketData();
  const [symbol, setSymbol] = useState("EURUSD");
  const [timeframe, setTimeframe] = useState("1h");
  const [search, setSearch] = useState("");
  const filtered = quotes.filter((q) => (q.symbol + q.name).toLowerCase().includes(search.toLowerCase()));
  const selected = quotes.find((q) => q.symbol === symbol);
  const exec = execLabel(selected?.execution_source, selected?.provider);
  return (
    <div className="g-section" style={{ paddingTop: 36 }}>
      <div className="page-head">
        <div>
          <div className="eyebrow">MARKETS</div>
          <h1>Live market watch</h1>
          <p>{status?.message || "Connecting…"}</p>
        </div>
        <Badge tone={connected ? (status?.fallbackActive ? "blue" : "green") : "red"}>
          {connected ? (status?.fallbackActive ? "public fallback feed" : "twelve data") : "feed offline"}
        </Badge>
      </div>
      <div className="card2 markets-grid">
        <Reveal className="panel" y={12}>
          <div style={{ padding: "15px 15px 0" }}>
            <div className="market-search" style={{ margin: "4px 0 12px" }}>
              <Activity size={15} />
              <input placeholder="Search instruments" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr><th>Instrument</th><th className="num">Bid</th><th className="num">Ask</th><th>Source</th><th>Updated</th></tr>
              </thead>
              <tbody>
                {filtered.map((q) => (
                  <tr key={q.symbol} style={{ cursor: "pointer" }} onClick={() => setSymbol(q.symbol)}>
                    <td><b>{q.symbol}</b><div style={{ fontSize: 9, color: "#71808c", marginTop: 2 }}>{q.name}</div></td>
                    <td className="num">{fmtNum(q.bid, q.symbol === "BTCUSD" ? 2 : 5)}</td>
                    <td className="num">{fmtNum(q.ask, q.symbol === "BTCUSD" ? 2 : 5)}</td>
                    <td><span className="quote-provider">{q.provider}</span></td>
                    <td style={{ color: "#71808c" }}>{timeAgo(q.received_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filtered.length === 0 ? <EmptyState title="No quotes yet" body="Instruments appear as soon as the market feed delivers prices." /> : null}
          </div>
        </Reveal>
        <Reveal className="panel" delay={0.08} y={12}>
          <div className="panel-heading">
            <div><h2>{symbol}</h2><p>{selected?.name || "Waiting for quote"}</p></div>
            <Badge tone="blue">{exec.label}</Badge>
          </div>
          <div className="chart-toolbar">
            <div className="timeframes">
              {["1m", "5m", "15m", "1h", "4h", "1d"].map((t) => (
                <button key={t} className={timeframe === t ? "chosen" : ""} onClick={() => setTimeframe(t)}>{t}</button>
              ))}
            </div>
          </div>
          <MarketChart symbol={symbol} interval={timeframe} height={300} />
          <div className="chart-footer">
            <span>Bid <b>{fmtNum(selected?.bid, 5)}</b></span>
            <span>Ask <b>{fmtNum(selected?.ask, 5)}</b></span>
            <span>Provider <b>{selected?.provider || "—"}</b></span>
            <span>Execution <b>{exec.label}</b></span>
          </div>
          <div style={{ marginTop: 14 }}>
            <Link to={`/app/terminal?symbol=${symbol}`}><button className="primary-btn btn-sm">Trade {symbol} <ArrowRight size={13} /></button></Link>
          </div>
        </Reveal>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- tools */

const SESSIONS = [
  { name: "Crypto", hours: "24 / 7 — never closes", status: "open" },
  { name: "Forex", hours: "Sun 21:00 → Fri 21:00 UTC", status: "auto" },
  { name: "Metals", hours: "Daily 23:00 → 21:00 UTC", status: "auto" },
  { name: "US indices & stocks", hours: "14:30 → 21:00 UTC, Mon–Fri", status: "auto" },
  { name: "European indices", hours: "08:00 → 20:00 UTC, Mon–Fri", status: "auto" },
  { name: "Energy", hours: "Daily 23:00 → 21:00 UTC", status: "auto" },
];

export function ToolsPage() {
  const { quotes } = useMarketData();
  const [symbol, setSymbol] = useState("EURUSD");
  const [risk, setRisk] = useState("100");
  const [stop, setStop] = useState("25");
  const [lots, setLots] = useState("0.10");
  const [leverage, setLeverage] = useState("100");
  const [entry, setEntry] = useState("");
  const [exit, setExit] = useState("");

  const quote = quotes.find((q) => q.symbol === symbol);
  const meta = useMemo(() => {
    const isJpy = symbol.includes("JPY");
    const isCrypto = symbol.includes("USD") && ["BTCUSD", "ETHUSD", "SOLUSD"].includes(symbol);
    const isIndex = ["US500", "NAS100", "GER40"].includes(symbol);
    const isMetal = symbol.startsWith("XAU") || symbol.startsWith("XAG");
    const contract = isCrypto ? 1 : isIndex ? 1 : isMetal ? 100 : 100000;
    const pip = isJpy ? 0.01 : isCrypto ? 0.01 : isIndex ? 0.1 : isMetal ? 0.01 : 0.0001;
    const price = Number(quote?.last || 1);
    return { contract, pip, price };
  }, [symbol, quote]);

  const pipValue = meta.pip * Number(lots || 0) * meta.contract;
  const positionSize = Number(stop || 1) > 0 ? Number(risk || 0) / (Number(stop) * (meta.pip * meta.contract)) : 0;
  const margin = (Number(lots || 0) * meta.contract * meta.price) / Number(leverage || 100);
  const pnl = (Number(exit || 0) - Number(entry || 0)) * Number(lots || 0) * meta.contract;

  return (
    <div className="g-section" style={{ paddingTop: 36 }}>
      <div className="page-head">
        <div>
          <div className="eyebrow">TOOLS</div>
          <h1>Trader toolkit</h1>
          <p>Calculators that run on the live feed, plus session hours for every asset class.</p>
        </div>
      </div>

      <div style={{ display: "flex", gap: 12, alignItems: "flex-end", flexWrap: "wrap", marginBottom: 18 }}>
        <Field label="Instrument">
          <Select value={symbol} onChange={(e) => setSymbol(e.target.value)} style={{ width: 220 }}>
            {quotes.map((q) => <option key={q.symbol} value={q.symbol}>{q.symbol} — {q.name}</option>)}
          </Select>
        </Field>
        <Field label="Live price">
          <Input readOnly value={fmtNum(quote?.last, 5)} style={{ width: 140 }} />
        </Field>
        <span style={{ fontSize: 10, color: "#6d7b86", paddingBottom: 12 }}>contract size {meta.contract.toLocaleString()} · pip {meta.pip}</span>
      </div>

      <div className="calc-grid">
        <Reveal className="tile" y={12}>
          <div className="t-eyebrow">POSITION SIZE</div>
          <h3 style={{ marginTop: 6 }}>Risk-based sizing</h3>
          <div className="order-grid" style={{ marginTop: 12 }}>
            <Field label="Risk per trade (USD)"><Input value={risk} inputMode="decimal" onChange={(e) => setRisk(e.target.value)} /></Field>
            <Field label="Stop distance (pips)"><Input value={stop} inputMode="decimal" onChange={(e) => setStop(e.target.value)} /></Field>
          </div>
          <div className="notice ok" style={{ marginTop: 14, font: "700 20px Manrope" }}>{positionSize.toFixed(2)} lots</div>
          <p style={{ fontSize: 10, color: "#6d7b86", marginTop: 8 }}>Size so that a stop-out costs exactly your chosen risk.</p>
        </Reveal>

        <Reveal className="tile" y={12} delay={0.05}>
          <div className="t-eyebrow">PIP VALUE</div>
          <h3 style={{ marginTop: 6 }}>Value per pip</h3>
          <div className="order-grid" style={{ marginTop: 12 }}>
            <Field label="Volume (lots)"><Input value={lots} inputMode="decimal" onChange={(e) => setLots(e.target.value)} /></Field>
          </div>
          <div className="notice ok" style={{ marginTop: 14, font: "700 20px Manrope" }}>${pipValue.toFixed(2)}</div>
          <p style={{ fontSize: 10, color: "#6d7b86", marginTop: 8 }}>{lots || 0} lots × {meta.contract.toLocaleString()} × {meta.pip} pip size.</p>
        </Reveal>

        <Reveal className="tile" y={12} delay={0.1}>
          <div className="t-eyebrow">MARGIN</div>
          <h3 style={{ marginTop: 6 }}>Margin required</h3>
          <div className="order-grid" style={{ marginTop: 12 }}>
            <Field label="Volume (lots)"><Input value={lots} inputMode="decimal" onChange={(e) => setLots(e.target.value)} /></Field>
            <Field label="Leverage">
              <Select value={leverage} onChange={(e) => setLeverage(e.target.value)}>
                {[10, 20, 30, 50, 100, 200, 500].map((l) => <option key={l} value={l}>1:{l}</option>)}
              </Select>
            </Field>
          </div>
          <div className="notice ok" style={{ marginTop: 14, font: "700 20px Manrope" }}>${margin.toFixed(2)}</div>
          <p style={{ fontSize: 10, color: "#6d7b86", marginTop: 8 }}>Notional ÷ leverage at the current live price.</p>
        </Reveal>

        <Reveal className="tile" y={12} delay={0.15}>
          <div className="t-eyebrow">PROFIT / LOSS</div>
          <h3 style={{ marginTop: 6 }}>Project a trade</h3>
          <div className="order-grid" style={{ marginTop: 12 }}>
            <Field label="Entry price"><Input value={entry} inputMode="decimal" placeholder={fmtNum(quote?.last, 5)} onChange={(e) => setEntry(e.target.value)} /></Field>
            <Field label="Exit price"><Input value={exit} inputMode="decimal" placeholder={fmtNum(quote?.last, 5)} onChange={(e) => setExit(e.target.value)} /></Field>
          </div>
          <div className={cls("notice", pnl >= 0 ? "ok" : "err")} style={{ marginTop: 14, font: "700 20px Manrope" }}>
            {pnl >= 0 ? "+" : "-"}${Math.abs(pnl).toFixed(2)}
          </div>
          <p style={{ fontSize: 10, color: "#6d7b86", marginTop: 8 }}>Long basis; excludes spread and commission.</p>
        </Reveal>
      </div>

      <div className="g-head" style={{ marginTop: 46 }}>
        <div className="eyebrow">REFERENCE</div>
        <h2>Market hours</h2>
        <p>Typical session windows (UTC). Crypto trades around the clock; other classes follow their exchanges.</p>
      </div>
      <div className="hours-grid">
        {SESSIONS.map((s, i) => (
          <Reveal className="tile" key={s.name} delay={i * 0.04} y={10}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h3 style={{ margin: 0 }}>{s.name}</h3>
              <Badge tone={s.status === "open" ? "green" : "muted"}>{s.status === "open" ? "24/7" : "session"}</Badge>
            </div>
            <p style={{ marginTop: 10 }}><Clock size={12} style={{ verticalAlign: "-2px", marginRight: 6, color: "#b7e66b" }} />{s.hours}</p>
          </Reveal>
        ))}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- status */

export function StatusPage() {
  const { status, connected } = useMarketData();
  const [ready, setReady] = useState<{ ready: boolean; database: string } | null>(null);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  const check = async () => {
    try {
      const d = await get<{ ready: boolean; database: string }>("/ready");
      setReady(d);
      setCheckedAt(new Date().toISOString());
    } catch {
      setReady({ ready: false, database: "unreachable" });
      setCheckedAt(new Date().toISOString());
    }
  };
  useMemo(() => { void check(); }, []);
  const sources = status?.sources ? Object.entries(status.sources) : [];
  return (
    <div className="g-section" style={{ paddingTop: 36 }}>
      <div className="page-head">
        <div>
          <div className="eyebrow">SYSTEM STATUS</div>
          <h1>Platform health</h1>
          <p>Database connectivity, market-data sources and the execution environment.</p>
        </div>
        <button className="subtle-btn" onClick={check}><Activity size={13} /> Re-check</button>
      </div>
      <div className="card3">
        <div className="tile">
          <div style={{ display: "flex", justifyContent: "space-between" }}><h3 style={{ margin: 0 }}>API</h3><Badge tone="green">operational</Badge></div>
          <p style={{ marginTop: 10 }}>Fastify service with rate limiting, helmet and JWT sessions.</p>
        </div>
        <div className="tile">
          <div style={{ display: "flex", justifyContent: "space-between" }}><h3 style={{ margin: 0 }}>Database</h3><Badge tone={ready?.ready ? "green" : "red"}>{ready ? (ready.ready ? "connected" : "unreachable") : "checking…"}</Badge></div>
          <p style={{ marginTop: 10 }}>PostgreSQL 17 · Supabase pooler · {checkedAt ? `checked ${timeAgo(checkedAt)}` : ""}</p>
        </div>
        <div className="tile">
          <div style={{ display: "flex", justifyContent: "space-between" }}><h3 style={{ margin: 0 }}>Execution</h3><Badge tone="amber">paper only</Badge></div>
          <p style={{ marginTop: 10 }}>Isolated paper engine · no live broker connected · simulated balances.</p>
        </div>
      </div>
      <div className="g-head" style={{ marginTop: 42 }}>
        <div className="eyebrow">MARKET DATA</div>
        <h2>Feed sources</h2>
        <p>{status?.message || "Waiting for the first status broadcast…"}</p>
      </div>
      <div className="hours-grid">
        {sources.map(([name, s]: [string, any]) => (
          <div className="tile" key={name}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h3 style={{ margin: 0, textTransform: "capitalize" }}>{name}</h3>
              <Badge tone={s.configured ? "green" : "muted"}>{s.configured ? "configured" : "not configured"}</Badge>
            </div>
            <p style={{ marginTop: 10 }}>Last update: {s.lastUpdate ? timeAgo(s.lastUpdate) : "no data received"}</p>
          </div>
        ))}
        {sources.length === 0 ? <div className="tile"><p>Status will appear once the API reports in.</p></div> : null}
      </div>
      <div className="notice" style={{ marginTop: 18 }}>
        Overall feed state: <b>{connected ? "connected" : "disconnected"}</b>. Quotes are labelled per instrument with their
        provider and execution source; mid-only sources use a modelled demo spread for paper fills.
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- accounts */

const ACCOUNT_TYPES = [
  { key: "demo", name: "Demo Account", min: "Free", leverage: "1:100", badge: "instant", tone: "green" as const, best: "Practising strategies and testing the platform", features: ["$10,000 paper balance on registration", "Full terminal, orders and backtesting", "No funding required", "Sample data client available on the sign-in page"] },
  { key: "live", name: "Live Account", min: "$25 deposit", leverage: "1:100", badge: "funded", tone: "blue" as const, best: "Funding, payouts and compliance workflows", features: ["Deposit checkout with verified provider callback", "Withdrawal requests with balance validation", "Admin-reviewed funding and payouts", "KYC unlocks full account limits"] },
];

export function AccountsPage() {
  return (
    <div className="g-section" style={{ paddingTop: 36 }}>
      <div className="page-head">
        <div>
          <div className="eyebrow">ACCOUNTS</div>
          <h1>Choose your account</h1>
          <p>Start on the demo account in seconds; open a live account when you are ready for funding workflows.</p>
        </div>
        <Link to="/register"><button className="primary-btn">Open account</button></Link>
      </div>
      <div className="card2">
        {ACCOUNT_TYPES.map((a, i) => (
          <Reveal className="tile" key={a.key} delay={i * 0.06} y={14}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h3 style={{ margin: 0 }}>{a.name}</h3>
              <Badge tone={a.tone}>{a.badge}</Badge>
            </div>
            <p style={{ marginTop: 8 }}>Best for: {a.best}</p>
            <div className="kv total" style={{ marginTop: 10 }}><span>Minimum</span><b>{a.min}</b></div>
            <div className="kv"><span>Leverage</span><b>{a.leverage}</b></div>
            <div className="kv"><span>Execution</span><b>Paper engine on live quotes</b></div>
            <div style={{ marginTop: 14, display: "grid", gap: 9 }}>
              {a.features.map((f) => (
                <div key={f} style={{ display: "flex", gap: 9, alignItems: "center", fontSize: 11.5, color: "#a9b6c1" }}>
                  <CheckCircle2 size={14} style={{ color: "#b7e66b", flexShrink: 0 }} /> {f}
                </div>
              ))}
            </div>
            <div style={{ marginTop: 18 }}>
              <Link to="/register"><button className={a.key === "demo" ? "primary-btn btn-sm" : "outline-btn btn-sm"}>Get started</button></Link>
            </div>
          </Reveal>
        ))}
      </div>
      <div className="notice warn" style={{ marginTop: 18 }}>
        This deployment does not connect to a live broker. All execution is paper-only against live market data, and funding
        workflows use a demo payment provider with a verified callback path.
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- platforms */

export function PlatformsPage() {
  const cards = [
    { icon: CandlestickChart, title: "Trading Terminal", to: "/app/terminal", body: "Candlestick charts with volume, six timeframes, a live watchlist, market/limit/stop order ticket, pending order management and position tools with stop-loss and take-profit modification." },
    { icon: FlaskConical, title: "Backtesting Lab", to: "/app/backtests", body: "Run SMA-crossover research over cached historical candles for any instrument and timeframe, with fees, win rate, drawdown and profit factor persisted to your account." },
    { icon: LayoutDashboard, title: "Client Portal", to: "/app", body: "Ledger-derived balances, equity and margin metrics, funding and payout requests, KYC document upload, notifications and threaded support tickets." },
    { icon: ShieldCheck, title: "Admin Panel", to: "/admin", body: "Staff-only workspace for user management, funding and KYC review queues, support triage, instrument enablement, email outbox and a complete audit trail." },
    { icon: LineChart, title: "Market Data Layer", to: "/status", body: "Twelve Data primary with a keyless public fallback, provider health reporting, candle aggregation and per-quote source labelling." },
    { icon: Wallet, title: "Funding & Compliance", to: "/app/funding", body: "Live-account deposits with HMAC-verified provider callbacks, withdrawal review with balance holds, KYC uploads and reviewer notes." },
  ];
  return (
    <div className="g-section" style={{ paddingTop: 36 }}>
      <div className="g-head" style={{ marginBottom: 30 }}>
        <div className="eyebrow">PLATFORMS</div>
        <h2>Everything you need, in the browser</h2>
        <p>No downloads. The terminal, portal and admin workspace all run against the same API and database.</p>
      </div>
      <Stagger className="card3">
        {cards.map((c) => (
          <StaggerItem key={c.title}>
            <div className="tile">
              <div className="t-icon"><c.icon size={18} /></div>
              <h3>{c.title}</h3>
              <p>{c.body}</p>
              <Link to={c.to} className="feature-link">Open <ArrowRight size={12} /></Link>
            </div>
          </StaggerItem>
        ))}
      </Stagger>
    </div>
  );
}

/* ---------------------------------------------------------------- education */

const LESSONS = [
  { title: "How the paper engine works", body: "Orders are validated against a fresh quote (less than 60 seconds old), margin is checked against your ledger-derived balance, and fills are recorded as orders plus positions in PostgreSQL. Closing a position posts a realized P&L ledger entry — your balance, equity and margin always reconcile with the ledger." },
  { title: "Market vs limit vs stop orders", body: "A market order fills immediately at the current ask (buys) or bid (sells). A limit order waits for a better price and fills at your requested level. A stop order waits for a worse price and triggers a fill at the market. Pending orders can be cancelled any time before they fill." },
  { title: "Risk management basics", body: "Position size determines survival. Decide the maximum you are willing to lose per trade (commonly 1–2% of equity), place the stop-loss where the trade idea is invalidated, and size the position from that distance. The engine enforces margin; discipline is yours." },
  { title: "Reading the chart", body: "Candlesticks show the open, high, low and close of each interval. Long bodies mean conviction; wicks show rejected prices; volume confirms moves. Use the timeframe buttons to zoom between the trend (4h, 1d) and the entry (15m, 1h)." },
  { title: "Backtesting with SMA crossovers", body: "The research lab buys when a fast moving average crosses above a slow one and exits on the reverse cross, applying fees per trade. Metrics include win rate, net return, max drawdown and profit factor. Treat results as a hypothesis — no slippage is modelled." },
  { title: "Funding and verification", body: "Deposits on live accounts credit only after a signature-verified provider callback. Withdrawals validate available balance (including pending requests) and are reviewed by the admin team. KYC submissions unlock full account limits." },
];

export function EducationPage() {
  return (
    <div className="g-section" style={{ paddingTop: 36 }}>
      <div className="g-head" style={{ marginBottom: 30 }}>
        <div className="eyebrow">EDUCATION</div>
        <h2>Learning centre</h2>
        <p>Short, practical guides to the mechanics behind this platform.</p>
      </div>
      <Stagger className="card3">
        {LESSONS.map((l) => (
          <StaggerItem key={l.title}>
            <div className="tile">
              <div className="t-icon"><BookOpen size={17} /></div>
              <h3>{l.title}</h3>
              <p>{l.body}</p>
            </div>
          </StaggerItem>
        ))}
      </Stagger>
    </div>
  );
}

/* ---------------------------------------------------------------- about / legal / contact */

export function AboutPage() {
  return (
    <div className="g-section" style={{ paddingTop: 36 }}>
      <div className="split">
        <div>
          <div className="eyebrow">ABOUT</div>
          <h2 style={{ font: "800 30px Manrope", letterSpacing: "-1.2px", margin: "10px 0 14px" }}>A verified TradingPRO-inspired reconstruction</h2>
          <p style={{ fontSize: 13, color: "#93a1ad", lineHeight: 1.85, margin: 0 }}>
            TradingProFX pairs a React client portal with a Fastify API, PostgreSQL persistence, an isolated paper-trading
            engine, a historical backtesting lab and a multi-source market-data adapter. The build, schema migrations,
            order lifecycle, funding flows and backtests are covered by an automated end-to-end suite.
          </p>
          <div style={{ display: "grid", gap: 10, marginTop: 20 }}>
            {[
              { icon: Server, text: "Fastify API · PostgreSQL · WebSocket quote stream" },
              { icon: Lock, text: "bcrypt hashing · signed JWT sessions · rate limiting · audit log" },
              { icon: TrendingUp, text: "Decimal.js financial math · immutable ledger postings" },
              { icon: Mail, text: "Email notifications with SMTP delivery and a visible outbox" },
            ].map((r) => (
              <div key={r.text} style={{ display: "flex", gap: 9, alignItems: "center", fontSize: 12, color: "#a9b6c1" }}>
                <r.icon size={15} style={{ color: "#b7e66b" }} /> {r.text}
              </div>
            ))}
          </div>
        </div>
        <div className="tile">
          <h3 style={{ marginTop: 0 }}>What this deployment is not</h3>
          <p>
            It is not a live brokerage. There is no real-money execution, no card or bank processing, and no investment advice.
            All trading is paper-only against live market data, and every price is labelled with its provider so you always know
            what you are looking at. Use it to evaluate workflows, not as financial infrastructure.
          </p>
          <Link to="/legal" className="feature-link">Read the legal documents <ArrowRight size={12} /></Link>
        </div>
      </div>
    </div>
  );
}

export function LegalPage() {
  return (
    <div className="g-section" style={{ paddingTop: 36 }}>
      <div className="g-head" style={{ marginBottom: 26 }}>
        <div className="eyebrow">LEGAL</div>
        <h2>Terms, risk disclosure and privacy</h2>
        <p>Plain-language documents for this demonstration environment.</p>
      </div>
      <div className="card3">
        {[
          { title: "Risk disclosure", body: "Trading leveraged instruments carries a high level of risk and can result in the loss of all capital. This platform executes paper trades only: no real money can be won or lost here. Nothing on this site is investment advice." },
          { title: "Terms of use", body: "This is a demonstration environment provided as-is for evaluation. Do not enter real personal data beyond what the workflows require. Accounts may be reset or removed at any time. Market data is provided by third parties without warranty of accuracy or availability." },
          { title: "Privacy", body: "Account data you submit (email, display name, KYC references) is stored in the platform database to operate the demo workflows. Passwords are stored as bcrypt hashes. No data is shared with third parties." },
        ].map((d) => (
          <div className="tile" key={d.title}>
            <h3 style={{ marginTop: 0 }}>{d.title}</h3>
            <p>{d.body}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ContactPage() {
  const { user } = useAuth();
  const [form, setForm] = useState({ subject: "", category: "general", message: "" });
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      await post("/v1/support/tickets", form);
      setSent(true);
      toast("success", "Ticket created", "Track the conversation under Help & support.");
    } catch (e) {
      toast("error", "Could not create ticket", e instanceof Error ? e.message : undefined);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="g-section" style={{ paddingTop: 36 }}>
      <div className="split">
        <div>
          <div className="eyebrow">CONTACT</div>
          <h2 style={{ font: "800 28px Manrope", letterSpacing: "-1px", margin: "10px 0 14px" }}>Talk to support</h2>
          <p style={{ fontSize: 13, color: "#93a1ad", lineHeight: 1.8 }}>
            The fastest route is a support ticket — it is threaded, notified by email and tracked in your portal.
          </p>
          <div style={{ display: "grid", gap: 12, marginTop: 20 }}>
            <div style={{ display: "flex", gap: 10, alignItems: "center", fontSize: 12, color: "#a9b6c1" }}><LifeBuoy size={15} style={{ color: "#b7e66b" }} /> Support tickets — 24/7 queue</div>
            <div style={{ display: "flex", gap: 10, alignItems: "center", fontSize: 12, color: "#a9b6c1" }}><Mail size={15} style={{ color: "#b7e66b" }} /> support@tradingprofx.local</div>
            <div style={{ display: "flex", gap: 10, alignItems: "center", fontSize: 12, color: "#a9b6c1" }}><FileCheck2 size={15} style={{ color: "#b7e66b" }} /> KYC documents reviewed in the portal</div>
          </div>
          {!user ? <div className="notice" style={{ marginTop: 18 }}>Sign in to open a ticket — <Link to="/login" className="link-btn">go to sign in</Link>.</div> : null}
        </div>
        <Reveal className="panel" y={14}>
          <div className="panel-heading"><div><h2>Open a ticket</h2><p>We reply in your portal and by email</p></div></div>
          {sent ? (
            <div className="notice ok" style={{ marginTop: 14 }}>Thanks — your ticket was created. Track it under Help &amp; support in your portal.</div>
          ) : (
            <div className="form-stack" style={{ marginTop: 14 }}>
              <Field label="Subject"><Input value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} placeholder="Brief summary" /></Field>
              <Field label="Category">
                <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                  {["general", "account", "payments", "technical", "verification"].map((c) => <option key={c} value={c}>{c}</option>)}
                </Select>
              </Field>
              <Field label="Message"><Textarea rows={5} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} placeholder="Describe your question…" /></Field>
              <button className="primary-btn btn-block" disabled={busy || !user || form.subject.length < 4 || form.message.length < 5} onClick={submit}>
                {busy ? "Sending…" : "Submit ticket"}
              </button>
            </div>
          )}
        </Reveal>
      </div>
    </div>
  );
}

export function ChartIcon() {
  return <Gauge size={16} />;
}
